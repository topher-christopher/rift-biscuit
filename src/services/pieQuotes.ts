// Live prices for Pies positions that aren't on the quality list (RENDER, MANA, SCHG, VT, INTU…).
// Crypto: CoinGecko (keyless works; unknown tickers are looked up by symbol once and remembered).
// Stocks / ETFs: Finnhub /quote when a key is set. Anything without a quote falls back to the
// manual price you typed, then to your average cost — so every ticker works offline.
// Same calm rules as the rest of the app: no polling, 20-minute freshness, manual refresh.
import { config, QUOTE_TTL_MS } from '../config/env';
import { coingeckoIdFor } from '../data/portfolioSeed';
import { isFresh, readLocal, writeLocal } from '../lib/storage';
import { Store } from '../lib/store';
import type { Position } from '../types/portfolio';
import { getMarkets, searchCoinId } from './api/coingecko';
import { getQuote } from './api/finnhub';

interface CachedQuote {
  price: number;
  at: number;
}

export interface PieQuoteState {
  /** Keyed by `${pie === 'crypto' ? 'c' : 's'}:${symbol}` so a coin and a stock can share a ticker */
  quotes: Record<string, CachedQuote>;
  /** Resolved CoinGecko ids, by ticker (null = looked up, not found) */
  ids: Record<string, string | null>;
  refreshing: boolean;
  lastCheckedAt: number | null;
  issues: string[];
}

const KEY = 'pies:quotes';
const saved = readLocal<Pick<PieQuoteState, 'quotes' | 'ids'>>(KEY)?.value;

export const pieQuoteStore = new Store<PieQuoteState>({
  quotes: saved?.quotes ?? {},
  ids: saved?.ids ?? {},
  refreshing: false,
  lastCheckedAt: null,
  issues: [],
});

export const quoteKey = (p: Pick<Position, 'pie' | 'symbol'>) => `${p.pie === 'crypto' ? 'c' : 's'}:${p.symbol}`;

function persist(): void {
  const { quotes, ids } = pieQuoteStore.getState();
  writeLocal(KEY, { quotes, ids });
}

function put(key: string, price: number, now: number): void {
  pieQuoteStore.setState((s) => ({ quotes: { ...s.quotes, [key]: { price, at: now } } }));
}

let inflight: Promise<void> | null = null;

/**
 * Refresh quotes for positions the main market feed doesn't cover.
 * `covered` = tickers that already have a live/cached snapshot from the quality-list feed.
 */
export function refreshPieQuotes(positions: Position[], covered: Set<string>, { force = false } = {}): Promise<void> {
  if (inflight) return inflight;
  if (!config.liveData) return Promise.resolve();
  inflight = (async () => {
    const now = Date.now();
    const { quotes } = pieQuoteStore.getState();
    const stale = positions.filter((p) => {
      if (p.sample || covered.has(quoteKey(p))) return false;
      const q = quotes[quoteKey(p)];
      return force || !q || !isFresh(q.at, QUOTE_TTL_MS, now);
    });
    if (!stale.length) return;
    pieQuoteStore.setState({ refreshing: true, issues: [] });
    const issues: string[] = [];
    try {
      await Promise.allSettled([refreshCrypto(stale.filter((p) => p.pie === 'crypto'), now, issues), refreshStocks(stale.filter((p) => p.pie !== 'crypto'), now, issues)]);
    } finally {
      persist();
      pieQuoteStore.setState({ refreshing: false, lastCheckedAt: Date.now(), issues });
      inflight = null;
    }
  })();
  return inflight;
}

async function resolveId(p: Position, issues: string[]): Promise<string | null> {
  if (p.coingeckoId) return p.coingeckoId;
  const known = coingeckoIdFor(p.symbol);
  if (known) return known;
  const { ids } = pieQuoteStore.getState();
  if (p.symbol in ids) return ids[p.symbol];
  try {
    const hit = await searchCoinId(p.symbol);
    pieQuoteStore.setState((s) => ({ ids: { ...s.ids, [p.symbol]: hit?.id ?? null } }));
    if (!hit) issues.push(`${p.symbol}: not found on CoinGecko — add its CoinGecko id or a manual price`);
    return hit?.id ?? null;
  } catch (e) {
    issues.push(`${p.symbol}: lookup failed (${(e as Error).message})`);
    return null;
  }
}

async function refreshCrypto(list: Position[], now: number, issues: string[]): Promise<void> {
  if (!list.length) return;
  const withIds: Array<{ p: Position; id: string }> = [];
  for (const p of list) {
    const id = await resolveId(p, issues);
    if (id) withIds.push({ p, id });
  }
  if (!withIds.length) return;
  try {
    const markets = await getMarkets([...new Set(withIds.map((x) => x.id))]);
    for (const { p, id } of withIds) {
      const m = markets.find((x) => x.id === id);
      if (m && Number.isFinite(m.current_price) && m.current_price > 0) put(quoteKey(p), m.current_price, now);
      else issues.push(`${p.symbol}: no price from CoinGecko`);
    }
  } catch (e) {
    issues.push(`Crypto prices unavailable (${(e as Error).message})`);
  }
}

async function refreshStocks(list: Position[], now: number, issues: string[]): Promise<void> {
  if (!list.length || !config.finnhubKey) return;
  const unique = [...new Map(list.map((p) => [p.symbol, p])).values()];
  await Promise.allSettled(
    unique.map(async (p) => {
      try {
        const q = await getQuote(p.symbol);
        if (q?.c && q.c > 0) put(quoteKey(p), q.c, now);
        else issues.push(`${p.symbol}: no live quote (mutual funds often aren’t covered) — set a manual price`);
      } catch (e) {
        issues.push(`${p.symbol}: ${(e as Error).message}`);
      }
    }),
  );
}
