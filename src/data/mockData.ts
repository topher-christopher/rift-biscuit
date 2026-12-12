// Deterministic demo data so the app renders instantly with zero API keys.
// Prices are ILLUSTRATIVE ONLY (the UI labels them "Demo data"). Histories are generated
// from a seeded random walk shaped to a start price, a 52-week peak and today's price, so
// every badge type, a catalyst move, a pre-earnings card and a post-earnings overreaction
// all show up in the demo.
import { isoDate } from '../lib/format';
import { changeOver, DAY_MS, startOfDay } from '../lib/stats';
import type { AssetKind, AssetSnapshot, EarningsEvent, FearGreed, FearGreedPoint, Fundamentals, NewsItem, PricePoint } from '../types';

interface MockSpec {
  price: number;
  /** price one year ago ÷ price today */
  startRatio: number;
  /** 52-week high ÷ price today */
  peakRatio: number;
  /** 0..1 — where in the year the peak happened */
  peakAt: number;
  /** daily volatility of the noise */
  vol: number;
  d1?: number; // forced 1-day move, percent
  d7?: number; // forced 7-day move, percent
  fundamentals?: Fundamentals;
  earnings?: Array<{ offsetDays: number; hour?: string; epsEstimate: number; epsActual?: number; revenueEstimate?: number; revenueActual?: number }>;
  news?: Array<{ headline: string; source: string; hoursAgo: number }>;
}

const SPECS: Record<string, MockSpec> = {
  // The market's pulse (market-weather drawer): a mild pullback from a summer high.
  SPY: { price: 590, startRatio: 0.9, peakRatio: 1.065, peakAt: 0.8, vol: 0.008 },
  AAPL: { price: 238, startRatio: 0.9, peakRatio: 1.06, peakAt: 0.8, vol: 0.012,
    fundamentals: { pe: 35, peMedian5y: 28, grossMargin: 46.5, operatingMargin: 31.5, netMargin: 24.3, roe: 150, revenueGrowth: 5.9, debtToEquity: 1.5 } },
  MSFT: { price: 470, startRatio: 0.95, peakRatio: 1.12, peakAt: 0.55, vol: 0.011,
    fundamentals: { pe: 33, peMedian5y: 32, grossMargin: 69, operatingMargin: 45, netMargin: 36, roe: 33, revenueGrowth: 15, debtToEquity: 0.3 } },
  GOOGL: { price: 248, startRatio: 0.85, peakRatio: 1.16, peakAt: 0.85, vol: 0.014, d1: -1.5, d7: -11.2,
    fundamentals: { pe: 21, peMedian5y: 24, grossMargin: 58.9, operatingMargin: 32.4, netMargin: 30.1, roe: 32, revenueGrowth: 13.5, debtToEquity: 0.1 },
    earnings: [{ offsetDays: -3, hour: 'amc', epsEstimate: 2.3, epsActual: 2.45, revenueEstimate: 99.5e9, revenueActual: 101.2e9 }],
    news: [{ headline: 'Alphabet slides after earnings as cloud spending guidance rises again', source: 'Demo Wire', hoursAgo: 60 }] },
  AMZN: { price: 215, startRatio: 0.92, peakRatio: 1.14, peakAt: 0.6, vol: 0.015,
    fundamentals: { pe: 34, peMedian5y: 38, grossMargin: 49, operatingMargin: 11.2, netMargin: 10.1, roe: 24, revenueGrowth: 10.9, debtToEquity: 0.5 } },
  NVDA: { price: 152, startRatio: 0.95, peakRatio: 1.32, peakAt: 0.62, vol: 0.022,
    fundamentals: { pe: 38, peMedian5y: 55, grossMargin: 72, operatingMargin: 60, netMargin: 53, roe: 105, revenueGrowth: 62, debtToEquity: 0.1 } },
  META: { price: 560, startRatio: 0.9, peakRatio: 1.25, peakAt: 0.6, vol: 0.018,
    fundamentals: { pe: 22, peMedian5y: 27, grossMargin: 81.7, operatingMargin: 41.5, netMargin: 37.9, roe: 36, revenueGrowth: 21, debtToEquity: 0.3 } },
  'BRK.B': { price: 470, startRatio: 1.0, peakRatio: 1.1, peakAt: 0.35, vol: 0.008,
    fundamentals: { pe: 22, peMedian5y: 21, grossMargin: 23, operatingMargin: 15, netMargin: 18, roe: 13, revenueGrowth: 3, debtToEquity: 0.2 } },
  V: { price: 345, startRatio: 0.88, peakRatio: 1.04, peakAt: 0.75, vol: 0.009,
    fundamentals: { pe: 34, peMedian5y: 30, grossMargin: 80.4, operatingMargin: 67, netMargin: 54.6, roe: 51, revenueGrowth: 11, debtToEquity: 0.6 } },
  MA: { price: 575, startRatio: 0.9, peakRatio: 1.05, peakAt: 0.7, vol: 0.009,
    fundamentals: { pe: 39, peMedian5y: 35, grossMargin: 76, operatingMargin: 58, netMargin: 45, roe: 180, revenueGrowth: 13, debtToEquity: 2.4 } },
  KO: { price: 69, startRatio: 0.97, peakRatio: 1.07, peakAt: 0.4, vol: 0.007,
    fundamentals: { pe: 23, peMedian5y: 24, grossMargin: 61, operatingMargin: 30, netMargin: 26, roe: 41, revenueGrowth: 4.5, debtToEquity: 1.6 } },
  COST: { price: 1010, startRatio: 0.92, peakRatio: 1.06, peakAt: 0.5, vol: 0.01,
    fundamentals: { pe: 55, peMedian5y: 42, grossMargin: 12.8, operatingMargin: 3.8, netMargin: 2.9, roe: 31, revenueGrowth: 7.5, debtToEquity: 0.3 },
    earnings: [{ offsetDays: 2, hour: 'amc', epsEstimate: 4.25, revenueEstimate: 67.2e9 }] },
  JNJ: { price: 152, startRatio: 1.02, peakRatio: 1.12, peakAt: 0.45, vol: 0.009,
    fundamentals: { pe: 15, peMedian5y: 17, grossMargin: 69, operatingMargin: 26, netMargin: 19, roe: 21, revenueGrowth: 4.8, debtToEquity: 0.6 } },
  ASML: { price: 690, startRatio: 1.05, peakRatio: 1.35, peakAt: 0.4, vol: 0.018,
    fundamentals: { pe: 26, peMedian5y: 38, grossMargin: 52, operatingMargin: 34, netMargin: 28, roe: 48, revenueGrowth: 14, debtToEquity: 0.3 } },
  NFLX: { price: 112, startRatio: 0.82, peakRatio: 1.08, peakAt: 0.7, vol: 0.016,
    fundamentals: { pe: 45, peMedian5y: 40, grossMargin: 47, operatingMargin: 29, netMargin: 23, roe: 38, revenueGrowth: 16, debtToEquity: 0.7 } },
  AXP: { price: 300, startRatio: 0.8, peakRatio: 1.08, peakAt: 0.8, vol: 0.013,
    fundamentals: { pe: 21, peMedian5y: 18, operatingMargin: 20, netMargin: 15, roe: 32, revenueGrowth: 9, debtToEquity: 1.8, epsGrowth5y: 12, dividendYield: 1 } },
  MCO: { price: 470, startRatio: 0.9, peakRatio: 1.1, peakAt: 0.7, vol: 0.012,
    fundamentals: { pe: 40, peMedian5y: 36, grossMargin: 72, operatingMargin: 42, netMargin: 30, roe: 55, revenueGrowth: 10, debtToEquity: 1.9, epsGrowth5y: 9, dividendYield: 0.8 } },
  SPGI: { price: 480, startRatio: 0.95, peakRatio: 1.12, peakAt: 0.6, vol: 0.011,
    fundamentals: { pe: 36, peMedian5y: 38, grossMargin: 69, operatingMargin: 46, netMargin: 28, roe: 13, revenueGrowth: 9, debtToEquity: 0.35, epsGrowth5y: 9, dividendYield: 0.8 } },
  PG: { price: 158, startRatio: 0.98, peakRatio: 1.12, peakAt: 0.4, vol: 0.008,
    fundamentals: { pe: 24, peMedian5y: 25, grossMargin: 51, operatingMargin: 24, netMargin: 18, roe: 31, revenueGrowth: 2.5, debtToEquity: 0.65, epsGrowth5y: 6, dividendYield: 2.5 } },
  PEP: { price: 138, startRatio: 1.18, peakRatio: 1.3, peakAt: 0.2, vol: 0.009,
    fundamentals: { pe: 19, peMedian5y: 25, grossMargin: 54, operatingMargin: 14, netMargin: 10, roe: 50, revenueGrowth: 1.5, debtToEquity: 2.4, epsGrowth5y: 5, dividendYield: 3.8 } },
  HD: { price: 380, startRatio: 0.95, peakRatio: 1.12, peakAt: 0.55, vol: 0.012,
    fundamentals: { pe: 26, peMedian5y: 23, grossMargin: 33, operatingMargin: 13.5, netMargin: 9.5, roe: 180, revenueGrowth: 4, debtToEquity: 9, epsGrowth5y: 7, dividendYield: 2.4 } },
  MCD: { price: 295, startRatio: 0.97, peakRatio: 1.08, peakAt: 0.5, vol: 0.009,
    fundamentals: { pe: 25, peMedian5y: 26, grossMargin: 57, operatingMargin: 45, netMargin: 32, revenueGrowth: 3, epsGrowth5y: 8, dividendYield: 2.3 } },
  UNH: { price: 330, startRatio: 1.6, peakRatio: 1.85, peakAt: 0.15, vol: 0.02,
    fundamentals: { pe: 14, peMedian5y: 22, grossMargin: 22, operatingMargin: 6.5, netMargin: 4, roe: 18, revenueGrowth: 8, debtToEquity: 0.75, epsGrowth5y: 6, dividendYield: 2.6 } },
  CVX: { price: 152, startRatio: 1.0, peakRatio: 1.12, peakAt: 0.45, vol: 0.012,
    fundamentals: { pe: 16, peMedian5y: 14, grossMargin: 35, operatingMargin: 13, netMargin: 9, roe: 11, revenueGrowth: -3, debtToEquity: 0.2, epsGrowth5y: 3, dividendYield: 4.4,
      // oil-price cycle: margins swing hard (newest first)
      operatingMarginHistory: [13, 16, 21, 24, 9, -6, 7, 11, 4, 2], roeHistory: [11, 13, 18, 22, 15, -4, 7, 9, 2, 1] } },
  ADBE: { price: 360, startRatio: 1.3, peakRatio: 1.5, peakAt: 0.25, vol: 0.017,
    fundamentals: { pe: 21, peMedian5y: 38, grossMargin: 89, operatingMargin: 36, netMargin: 28, roe: 45, revenueGrowth: 10.5, debtToEquity: 0.5, epsGrowth5y: 15, dividendYield: 0 } },
  TSM: { price: 290, startRatio: 0.75, peakRatio: 1.04, peakAt: 0.85, vol: 0.018,
    fundamentals: { pe: 26, peMedian5y: 22, grossMargin: 58, operatingMargin: 47, netMargin: 41, roe: 32, revenueGrowth: 30, debtToEquity: 0.25, epsGrowth5y: 20, dividendYield: 1.2 } },
  LLY: { price: 780, startRatio: 0.92, peakRatio: 1.2, peakAt: 0.6, vol: 0.016,
    fundamentals: { pe: 50, peMedian5y: 55, grossMargin: 82, operatingMargin: 40, netMargin: 30, roe: 75, revenueGrowth: 35, debtToEquity: 2.0, epsGrowth5y: 25, dividendYield: 0.7 } },
  BTC: { price: 92000, startRatio: 1.03, peakRatio: 1.37, peakAt: 0.55, vol: 0.022 },
  ETH: { price: 3050, startRatio: 1.14, peakRatio: 1.62, peakAt: 0.6, vol: 0.03, d1: -6.1, d7: -9,
    news: [{ headline: 'Ether slips as large holders rotate into stablecoins ahead of the Fed decision', source: 'Demo Wire', hoursAgo: 5 }] },
  SOL: { price: 142, startRatio: 1.1, peakRatio: 1.45, peakAt: 0.6, vol: 0.035 },
  AVAX: { price: 42, startRatio: 0.48, peakRatio: 1.02, peakAt: 0.97, vol: 0.035, d1: 2.4, d7: 18.5,
    news: [{ headline: 'Avalanche rallies after a tokenization partnership announcement', source: 'Demo Wire', hoursAgo: 30 }] },
};

export const MOCK_FEAR_GREED: FearGreed = { value: 22, label: 'Extreme Fear', updatedAt: Date.now() };

/** A month and a half of demo mood readings drifting from neutral into fear (ends at MOCK_FEAR_GREED). */
export function mockFearGreedHistory(now = Date.now(), days = 45): FearGreedPoint[] {
  const rand = mulberry32(hashSeed('fng'));
  const today = startOfDay(now);
  const out: FearGreedPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const f = 1 - i / (days - 1);
    const trend = 52 + (MOCK_FEAR_GREED.value - 52) * f;
    const noise = i === 0 ? 0 : (rand() - 0.5) * 12;
    out.push({ t: today - i * DAY_MS, value: Math.round(Math.min(95, Math.max(5, trend + noise))) });
  }
  return out;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Fill in the multi-year history and extra ratios the Buffett checks read, deterministically. */
function enrich(symbol: string, f?: Fundamentals): Fundamentals | undefined {
  if (!f) return f;
  const rand = mulberry32(hashSeed(`${symbol}:fundamentals`));
  const years = 10;
  // newest first; `drift` > 0 means the value has been rising over time
  const around = (v: number, spread: number, drift = 0) =>
    Array.from({ length: years }, (_, i) => round1(v * (1 - (drift * i) / years) * (1 + (rand() - 0.5) * spread)));
  return {
    ...f,
    roe5y: f.roe5y ?? f.roe ?? null,
    revenueGrowth5y: f.revenueGrowth5y ?? f.revenueGrowth ?? null,
    epsGrowth5y: f.epsGrowth5y ?? (f.revenueGrowth != null ? round1(f.revenueGrowth * 1.2) : null),
    fcfYield: f.fcfYield ?? (f.pe ? round1((100 / f.pe) * 0.85) : null),
    dividendYield: f.dividendYield ?? 0,
    roeHistory: f.roeHistory ?? (f.roe != null ? around(f.roe, 0.3) : []),
    grossMarginHistory: f.grossMarginHistory ?? (f.grossMargin != null ? around(f.grossMargin, 0.06) : []),
    operatingMarginHistory: f.operatingMarginHistory ?? (f.operatingMargin != null ? around(f.operatingMargin, 0.1, 0.15) : []),
  };
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-9);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Log-space Brownian bridge between two anchor values. */
function bridge(from: number, to: number, steps: number, vol: number, rand: () => number): number[] {
  const walk: number[] = [0];
  for (let i = 1; i <= steps; i++) walk.push(walk[i - 1] + gaussian(rand) * vol);
  const a = Math.log(from);
  const b = Math.log(to);
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    out.push(Math.exp(a + (b - a) * f + walk[i] - f * walk[steps]));
  }
  return out;
}

function tradingDays(kind: AssetKind, now: number): number[] {
  const days: number[] = [];
  const today = startOfDay(now);
  for (let i = 365; i >= 0; i--) {
    const t = today - i * DAY_MS;
    const dow = new Date(t).getDay();
    if (kind === 'stock' && (dow === 0 || dow === 6)) continue;
    days.push(t);
  }
  return days;
}

function buildHistory(symbol: string, kind: AssetKind, spec: MockSpec, now: number): PricePoint[] {
  const rand = mulberry32(hashSeed(symbol));
  const days = tradingDays(kind, now);
  const n = days.length;
  const tail = kind === 'crypto' ? 7 : 5;
  const d1 = spec.d1 ?? (spec.d7 != null ? spec.d7 / tail : null);
  const anchorEnd = spec.d7 != null ? spec.price / (1 + spec.d7 / 100) : spec.price;
  const mainLen = spec.d7 != null ? n - 1 - tail : n - 1;
  const peakIdx = Math.max(2, Math.min(mainLen - 2, Math.round(spec.peakAt * mainLen)));

  const seg1 = bridge(spec.price * spec.startRatio, spec.price * spec.peakRatio, peakIdx, spec.vol, rand);
  const seg2 = bridge(spec.price * spec.peakRatio, anchorEnd, mainLen - peakIdx, spec.vol, rand);
  const closes = [...seg1, ...seg2.slice(1)];

  if (spec.d7 != null) {
    const preLast = spec.price / (1 + (d1 ?? 0) / 100);
    for (let k = 1; k < tail; k++) {
      const f = k / (tail - 1);
      const jitter = 1 + gaussian(rand) * spec.vol * 0.3 * (1 - f);
      closes.push((anchorEnd + (preLast - anchorEnd) * f) * jitter);
    }
    closes.push(spec.price);
  } else if (spec.d1 != null) {
    closes[closes.length - 2] = spec.price / (1 + spec.d1 / 100);
  }
  closes[closes.length - 1] = spec.price;
  // Keep the shaped 52-week peak exact so the demo badges are stable.
  closes[peakIdx] = spec.price * spec.peakRatio;

  return days.slice(0, closes.length).map((t, i) => ({ t, close: closes[i] }));
}

/**
 * Rough demo prices for tickers that aren't on the quality list (Pies holdings and watchlist), so
 * demo mode shows plausible weights. ILLUSTRATIVE ONLY — a Finnhub key replaces them with live
 * quotes. These get a price, not a valuation: no fundamentals, so no tier is trusted from them.
 */
export const DEMO_PRICE_HINTS: Record<string, number> = {
  SPY: 590,
  BA: 210,
  DECK: 105,
  DRI: 190,
  EAT: 130,
  IOVA: 3.2,
  NOW: 180,
  RCL: 260,
  UBER: 85,
  INTU: 650,
  MRVL: 85,
  SCHG: 31.5,
  VT: 136,
  SWPPX: 16.9,
  SCHO: 24.7,
};

/** Demo data good enough to judge an entry (curated fundamentals + shaped history). */
export const isCuratedDemo = (symbol: string) => symbol in SPECS;
/** Demo data good enough to show a price (curated, or a price hint). */
export const hasDemoPrice = (symbol: string) => symbol in SPECS || symbol in DEMO_PRICE_HINTS;

export function mockSnapshot(symbol: string, kind: AssetKind, now = Date.now()): AssetSnapshot {
  const spec: MockSpec =
    SPECS[symbol] ?? { price: DEMO_PRICE_HINTS[symbol] ?? 100, startRatio: 0.9, peakRatio: 1.15, peakAt: 0.5, vol: 0.015 };
  const history = buildHistory(symbol, kind, spec, now);
  const closes = history.map((p) => p.close);
  const today = startOfDay(now);
  const earnings: EarningsEvent[] | undefined = spec.earnings?.map((e) => ({
    date: isoDate(new Date(today + e.offsetDays * DAY_MS)),
    hour: e.hour,
    epsEstimate: e.epsEstimate,
    epsActual: e.epsActual ?? null,
    revenueEstimate: e.revenueEstimate ?? null,
    revenueActual: e.revenueActual ?? null,
  }));
  const news: NewsItem[] | undefined = spec.news?.map((n) => ({
    headline: n.headline,
    source: n.source,
    url: '',
    datetime: now - n.hoursAgo * 3600_000,
  }));
  return {
    symbol,
    kind,
    price: spec.price,
    change1dPct: changeOver(history, 1),
    change7dPct: changeOver(history, 7),
    high52w: Math.max(...closes),
    low52w: Math.min(...closes),
    history,
    historyFetchedAt: now,
    fundamentals: enrich(symbol, spec.fundamentals),
    fundamentalsFetchedAt: now,
    earnings,
    news,
    newsFetchedAt: now,
    fetchedAt: 0, // always stale → revalidates against cache / live on first load
    source: 'mock',
  };
}
