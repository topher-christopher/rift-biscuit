// Market data orchestrator — stale-while-revalidate over mock → local → Supabase → live.
// The UI never waits on the network: it renders whatever is newest right now, and snapshots
// stream in as each layer answers.
import { config, EARNINGS_TTL_MS, hasSupabase, QUOTE_TTL_MS, SLOW_TTL_MS } from '../config/env';
import { MOCK_FEAR_GREED, mockFearGreedHistory, mockSnapshot } from '../data/mockData';
import { isoDate } from '../lib/format';
import { isFresh, readLocal, writeLocal } from '../lib/storage';
import { Store } from '../lib/store';
import { changeOver, DAY_MS, lastDays, startOfDay } from '../lib/stats';
import type { AssetMeta, AssetSnapshot, DataSource, EarningsEvent, Evaluation, FearGreed, FearGreedPoint, PricePoint } from '../types';
import { getDailyCloses, getMarkets } from './api/coingecko';
import { getFearGreed } from './api/fearGreed';
import { getCompanyNews, getEarningsCalendar, getMetrics, getQuote, type MetricBundle } from './api/finnhub';
import { getStockDailyCloses } from './api/twelveData';
import { readLocalSnapshot, readRemoteSnapshots, writeLocalSnapshot, writeRemoteSnapshots } from './cache';

export interface MarketState {
  snapshots: Record<string, AssetSnapshot>;
  fearGreed: FearGreed | null;
  /** ~45 days of daily Fear & Greed readings, oldest first */
  fearGreedHistory: FearGreedPoint[];
  fearGreedSource: DataSource;
  refreshing: boolean;
  lastCheckedAt: number | null;
  /** Non-fatal issues worth a quiet mention (e.g. a rate limit) */
  issues: string[];
}

export const marketStore = new Store<MarketState>({
  snapshots: {},
  fearGreed: null,
  fearGreedHistory: [],
  fearGreedSource: 'mock',
  refreshing: false,
  lastCheckedAt: null,
  issues: [],
});

let evaluator: ((s: AssetSnapshot) => Evaluation | null) | undefined;
/** Lets the UI layer supply scoring so the shared cache stores computed scores + summaries too. */
export function registerEvaluator(fn: (s: AssetSnapshot) => Evaluation | null): void {
  evaluator = fn;
}

function upsert(snaps: AssetSnapshot[]): void {
  if (!snaps.length) return;
  marketStore.setState((s) => {
    const next = { ...s.snapshots };
    for (const snap of snaps) next[snap.symbol] = snap;
    return { snapshots: next };
  });
}

function note(issue: string): void {
  console.warn('[market]', issue);
  marketStore.setState((s) => ({ issues: [...s.issues.slice(-4), issue] }));
}

/** Layer 0 + 1: synchronous paint from local cache, else deterministic mock data. */
export function hydrate(metas: AssetMeta[]): void {
  const { snapshots, fearGreed } = marketStore.getState();
  const add: AssetSnapshot[] = [];
  for (const m of metas) {
    if (snapshots[m.symbol]) continue;
    const local = readLocalSnapshot(m.symbol);
    add.push(local ? { ...local, source: local.source === 'mock' ? 'mock' : 'cache' } : mockSnapshot(m.symbol, m.kind));
  }
  upsert(add);
  if (!fearGreed) {
    const local = readLocal<FngCache>('fng:v2');
    marketStore.setState({
      fearGreed: local?.value.current ?? MOCK_FEAR_GREED,
      fearGreedHistory: local?.value.history ?? mockFearGreedHistory(),
      fearGreedSource: local ? 'cache' : 'mock',
    });
  }
}

const isReal = (s?: AssetSnapshot): s is AssetSnapshot => Boolean(s && s.source !== 'mock');

function withLatest(history: PricePoint[], price: number, now: number): PricePoint[] {
  const today = startOfDay(now);
  const h = history.filter((p) => p.t <= today);
  if (h.length && h[h.length - 1].t === today) return [...h.slice(0, -1), { t: today, close: price }];
  return [...h, { t: today, close: price }];
}

/**
 * Without daily candles (Finnhub free), rebuild a coarse curve from Finnhub's own return
 * anchors (5D / 13W / 26W / 52W). Flagged `historyApprox` so the engine ignores it for SMA math.
 */
export function approximateHistory(price: number, r: MetricBundle['returns'], now: number): PricePoint[] {
  const anchors: Array<[number, number]> = [[0, price]];
  const add = (daysAgo: number, ret: number | null) => {
    if (ret != null && ret > -99) anchors.push([daysAgo, price / (1 + ret / 100)]);
  };
  add(7, r.d5);
  add(91, r.w13);
  add(182, r.w26);
  add(365, r.w52);
  anchors.sort((a, b) => b[0] - a[0]); // oldest first
  if (anchors.length < 2) return [];
  const today = startOfDay(now);
  const out: PricePoint[] = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [d0, p0] = anchors[i];
    const [d1, p1] = anchors[i + 1];
    for (let d = d0; d > d1; d--) {
      const t = today - d * DAY_MS;
      const dow = new Date(t).getDay();
      if (dow === 0 || dow === 6) continue;
      const f = (d0 - d) / (d0 - d1);
      out.push({ t, close: Math.exp(Math.log(p0) + (Math.log(p1) - Math.log(p0)) * f) });
    }
  }
  out.push({ t: today, close: price });
  return out;
}

interface FngCache {
  current: FearGreed;
  history: FearGreedPoint[];
}

async function refreshFearGreed(force: boolean): Promise<void> {
  const local = readLocal<FngCache>('fng:v2');
  if (!force && local && isFresh(local.savedAt, QUOTE_TTL_MS)) {
    marketStore.setState({ fearGreed: local.value.current, fearGreedHistory: local.value.history, fearGreedSource: 'cache' });
    return;
  }
  try {
    const fng = await getFearGreed();
    if (fng) {
      writeLocal<FngCache>('fng:v2', fng);
      marketStore.setState({ fearGreed: fng.current, fearGreedHistory: fng.history, fearGreedSource: 'live' });
    }
  } catch (e) {
    note(`Fear & Greed unavailable (${(e as Error).message})`);
  }
}

async function liveCrypto(metas: AssetMeta[], now: number): Promise<AssetSnapshot[]> {
  const withIds = metas.filter((m) => m.coingeckoId);
  if (!withIds.length) return [];
  const markets = await getMarkets(withIds.map((m) => m.coingeckoId!));
  const jobs = withIds.map(async (m) => {
    const mk = markets.find((x) => x.id === m.coingeckoId);
    if (!mk || !Number.isFinite(mk.current_price)) return null;
    const prev = marketStore.getState().snapshots[m.symbol];
    let history = isReal(prev) && isFresh(prev.historyFetchedAt, SLOW_TTL_MS) ? prev.history : null;
    let historyFetchedAt = prev?.historyFetchedAt;
    if (!history) {
      try {
        history = await getDailyCloses(m.coingeckoId!, 365);
        historyFetchedAt = now;
      } catch (e) {
        note(`${m.symbol} history unavailable (${(e as Error).message})`);
        history = isReal(prev) ? prev.history : [];
      }
    }
    history = withLatest(history, mk.current_price, now);
    const year = lastDays(history, 365, now).map((p) => p.close);
    const snap: AssetSnapshot = {
      symbol: m.symbol,
      kind: 'crypto',
      price: mk.current_price,
      change1dPct: mk.price_change_percentage_24h_in_currency ?? mk.price_change_percentage_24h ?? changeOver(history, 1),
      change7dPct: mk.price_change_percentage_7d_in_currency ?? changeOver(history, 7),
      high52w: year.length ? Math.max(...year) : null,
      low52w: year.length ? Math.min(...year) : null,
      history,
      historyFetchedAt,
      fetchedAt: now,
      source: 'live',
    };
    upsert([snap]);
    writeLocalSnapshot(snap);
    return snap;
  });
  return (await Promise.all(jobs)).filter((s): s is AssetSnapshot => s !== null);
}

async function earningsWindow(now: number): Promise<Array<EarningsEvent & { symbol: string }>> {
  const cached = readLocal<Array<EarningsEvent & { symbol: string }>>('earnings');
  if (cached && isFresh(cached.savedAt, EARNINGS_TTL_MS)) return cached.value;
  try {
    const from = isoDate(new Date(now - 10 * DAY_MS));
    const to = isoDate(new Date(now + 30 * DAY_MS));
    const all = await getEarningsCalendar(from, to);
    const slim = all.map(({ symbol, date, hour, epsEstimate, epsActual, revenueEstimate, revenueActual, quarter, year }) => ({
      symbol, date, hour, epsEstimate, epsActual, revenueEstimate, revenueActual, quarter, year,
    }));
    writeLocal('earnings', slim);
    return slim;
  } catch (e) {
    note(`Earnings calendar unavailable (${(e as Error).message})`);
    return cached?.value ?? [];
  }
}

async function liveStock(m: AssetMeta, earnings: Array<EarningsEvent & { symbol: string }>, now: number): Promise<AssetSnapshot | null> {
  const quote = await getQuote(m.symbol);
  if (!quote || !quote.c) {
    note(`${m.symbol}: no quote (check the ticker)`);
    return null;
  }
  const prev = marketStore.getState().snapshots[m.symbol];
  const real = isReal(prev);

  // Entries cached before multi-year series were added count as stale.
  const hasSeries = prev?.fundamentals?.roeHistory !== undefined;
  let fundamentals = real && hasSeries && isFresh(prev.fundamentalsFetchedAt, SLOW_TTL_MS) ? prev.fundamentals : undefined;
  let fundamentalsFetchedAt = prev?.fundamentalsFetchedAt;
  let high52w = real ? prev.high52w : null;
  let low52w = real ? prev.low52w : null;
  let returns: MetricBundle['returns'] | null = null;
  if (!fundamentals) {
    try {
      const mb = await getMetrics(m.symbol);
      fundamentals = mb.fundamentals;
      high52w = mb.high52w;
      low52w = mb.low52w;
      returns = mb.returns;
      fundamentalsFetchedAt = now;
    } catch (e) {
      note(`${m.symbol} fundamentals unavailable (${(e as Error).message})`);
    }
  }

  let history = real && isFresh(prev.historyFetchedAt, SLOW_TTL_MS) ? prev.history : null;
  let historyApprox = real ? prev.historyApprox : undefined;
  let historyFetchedAt = prev?.historyFetchedAt;
  if (!history && config.twelveDataKey) {
    try {
      history = await getStockDailyCloses(m.symbol, 260);
      historyApprox = false;
      historyFetchedAt = now;
    } catch (e) {
      note(`${m.symbol} daily history unavailable (${(e as Error).message})`);
    }
  }
  if (!history && returns) {
    history = approximateHistory(quote.c, returns, now);
    historyApprox = true;
    historyFetchedAt = now;
  }
  if (!history) history = real ? prev.history : [];
  history = withLatest(history, quote.c, now);

  const change7dPct = historyApprox ? returns?.d5 ?? (real ? prev.change7dPct : null) : changeOver(history, 7);
  const isMover = Math.abs(quote.dp ?? 0) >= 4 || Math.abs(change7dPct ?? 0) >= 10;
  let news = real ? prev.news : undefined;
  let newsFetchedAt = real ? prev.newsFetchedAt : undefined;
  if (isMover && !isFresh(newsFetchedAt, QUOTE_TTL_MS)) {
    try {
      news = await getCompanyNews(m.symbol, isoDate(new Date(now - 7 * DAY_MS)), isoDate(new Date(now)));
      newsFetchedAt = now;
    } catch (e) {
      note(`${m.symbol} news unavailable (${(e as Error).message})`);
    }
  }

  const snap: AssetSnapshot = {
    symbol: m.symbol,
    kind: 'stock',
    price: quote.c,
    change1dPct: quote.dp ?? null,
    change7dPct: change7dPct ?? null,
    high52w: high52w != null ? Math.max(high52w, quote.c) : null,
    low52w: low52w != null ? Math.min(low52w, quote.c) : null,
    history,
    historyApprox,
    historyFetchedAt,
    fundamentals,
    fundamentalsFetchedAt,
    earnings: earnings.filter((e) => e.symbol === m.symbol).map(({ symbol: _s, ...e }) => e),
    news,
    newsFetchedAt,
    fetchedAt: now,
    source: 'live',
  };
  upsert([snap]);
  writeLocalSnapshot(snap);
  return snap;
}

async function liveStocks(metas: AssetMeta[], now: number): Promise<AssetSnapshot[]> {
  if (!metas.length || !config.finnhubKey) return [];
  const earnings = await earningsWindow(now);
  const settled = await Promise.allSettled(metas.map((m) => liveStock(m, earnings, now)));
  const out: AssetSnapshot[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled' && r.value) out.push(r.value);
    else if (r.status === 'rejected') note(`${metas[i].symbol}: ${(r.reason as Error).message}`);
  });
  return out;
}

let inflight: Promise<void> | null = null;

/** Revalidate everything that's older than the 20-minute TTL (or everything, with force). */
export function refreshMarket(metas: AssetMeta[], { force = false } = {}): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    hydrate(metas);
    marketStore.setState({ refreshing: true, issues: [] });
    const now = Date.now();
    try {
      const fng = config.liveData ? refreshFearGreed(force) : Promise.resolve();
      const snaps = marketStore.getState().snapshots;
      let stale = metas.filter((m) => {
        const s = snaps[m.symbol];
        return force || !s || s.source === 'mock' || !isFresh(s.fetchedAt, QUOTE_TTL_MS);
      });

      // Layer 2: the shared Supabase market cache (another phone may have refreshed recently).
      if (hasSupabase && stale.length && !force) {
        try {
          const remote = await readRemoteSnapshots(stale.map((m) => m.symbol));
          const fresh = remote
            .filter((s) => isFresh(s.fetchedAt, QUOTE_TTL_MS))
            .map((s) => ({ ...s, source: 'cache' as const }));
          fresh.forEach(writeLocalSnapshot);
          upsert(fresh);
          const got = new Set(fresh.map((s) => s.symbol));
          stale = stale.filter((m) => !got.has(m.symbol));
        } catch (e) {
          note((e as Error).message);
        }
      }

      // Layer 3: live APIs, only for what's still stale.
      if (config.liveData && stale.length) {
        const [crypto, stocks] = await Promise.allSettled([
          liveCrypto(stale.filter((m) => m.kind === 'crypto'), now),
          liveStocks(stale.filter((m) => m.kind === 'stock'), now),
        ]);
        const fresh: AssetSnapshot[] = [];
        if (crypto.status === 'fulfilled') fresh.push(...crypto.value);
        else note(`Crypto prices unavailable (${(crypto.reason as Error).message})`);
        if (stocks.status === 'fulfilled') fresh.push(...stocks.value);
        else note(`Stock prices unavailable (${(stocks.reason as Error).message})`);
        writeRemoteSnapshots(fresh, evaluator).catch((e) => note((e as Error).message));
      }
      await fng;
    } finally {
      marketStore.setState({ refreshing: false, lastCheckedAt: Date.now() });
      inflight = null;
    }
  })();
  return inflight;
}

/** Lazy news fetch when a detail sheet opens (keeps the background refresh light). */
export async function ensureNews(meta: AssetMeta): Promise<void> {
  if (meta.kind !== 'stock' || !config.finnhubKey || !config.liveData) return;
  const prev = marketStore.getState().snapshots[meta.symbol];
  if (!isReal(prev) || isFresh(prev.newsFetchedAt, QUOTE_TTL_MS)) return;
  try {
    const now = Date.now();
    const news = await getCompanyNews(meta.symbol, isoDate(new Date(now - 7 * DAY_MS)), isoDate(new Date(now)));
    const snap = { ...prev, news, newsFetchedAt: now };
    upsert([snap]);
    writeLocalSnapshot(snap);
  } catch (e) {
    note(`${meta.symbol} news unavailable (${(e as Error).message})`);
  }
}
