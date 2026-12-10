// Finnhub free tier: /quote, /stock/metric, /calendar/earnings, /company-news.
// NOTE: /stock/candle is premium-only on Finnhub now, so daily history comes from Twelve Data
// (optional) or is approximated from Finnhub's return metrics. See CLAUDE.md → Data layer.
import { config } from '../../config/env';
import { createLimiter, fetchJson } from '../../lib/rateLimiter';
import { median } from '../../lib/stats';
import type { EarningsEvent, Fundamentals, NewsItem } from '../../types';

const BASE = 'https://finnhub.io/api/v1';
const limit = createLimiter(50); // free tier is 60/min — keep headroom

function url(path: string, params: Record<string, string>): string {
  const q = new URLSearchParams({ ...params, token: config.finnhubKey ?? '' });
  return `${BASE}${path}?${q.toString()}`;
}

export interface FinnhubQuote {
  c: number; // current
  d: number | null; // change
  dp: number | null; // percent change
  h: number;
  l: number;
  o: number;
  pc: number; // previous close
  t: number;
}

export function getQuote(symbol: string): Promise<FinnhubQuote> {
  return limit(() => fetchJson<FinnhubQuote>(url('/quote', { symbol })));
}

interface SeriesPoint {
  period: string;
  v: number;
}
interface MetricResponse {
  metric?: Record<string, number | string | null>;
  series?: {
    annual?: Record<string, SeriesPoint[]>;
    quarterly?: Record<string, SeriesPoint[]>;
  };
}

export interface MetricBundle {
  fundamentals: Fundamentals;
  high52w: number | null;
  low52w: number | null;
  /** Price-return anchors (percent) used to approximate history when candles aren't available */
  returns: { d5: number | null; w13: number | null; w26: number | null; w52: number | null; ytd: number | null };
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Annual series, newest first, in PERCENT. Finnhub's series values are usually fractions
 * (0.41 = 41%) while its TTM metrics are percents (41.3) — compare against the TTM value to
 * decide, so we never mistake an ROE of 1.5 (150%) for 1.5%.
 */
export function percentSeries(points: SeriesPoint[] | undefined, ttm: number | null, years = 10): number[] {
  const vals = (points ?? [])
    .filter((p) => typeof p.v === 'number' && Number.isFinite(p.v))
    .sort((a, b) => (a.period < b.period ? 1 : -1))
    .slice(0, years)
    .map((p) => p.v);
  if (!vals.length) return [];
  const latest = vals[0];
  const looksFraction =
    ttm != null ? Math.abs(latest * 100 - ttm) < Math.abs(latest - ttm) : vals.every((v) => Math.abs(v) <= 2);
  return vals.map((v) => Math.round((looksFraction ? v * 100 : v) * 10) / 10);
}

export async function getMetrics(symbol: string): Promise<MetricBundle> {
  const data = await limit(() =>
    fetchJson<MetricResponse>(url('/stock/metric', { symbol, metric: 'all' })),
  );
  const m = data.metric ?? {};
  const pe =
    num(m.peTTM) ?? num(m.peBasicExclExtraTTM) ?? num(m.peExclExtraTTM) ?? num(m.peNormalizedAnnual);

  const annualPe = (data.series?.annual?.pe ?? [])
    .slice(0, 5)
    .map((p) => p.v)
    .filter((v) => v > 0 && v < 400);
  const peMedian5y = annualPe.length >= 3 ? median(annualPe) : null;

  const annual = data.series?.annual ?? {};
  const roe = num(m.roeTTM);
  const grossMargin = num(m.grossMarginTTM);
  const operatingMargin = num(m.operatingMarginTTM);
  const pfcf = num(m.pfcfShareTTM) ?? num(m.pfcfShareAnnual);

  return {
    fundamentals: {
      pe: pe != null && pe > 0 ? pe : null,
      peMedian5y,
      grossMargin,
      operatingMargin,
      netMargin: num(m.netProfitMarginTTM),
      roe,
      roe5y: num(m.roe5Y),
      revenueGrowth: num(m.revenueGrowthTTMYoy),
      revenueGrowth5y: num(m.revenueGrowth5Y),
      epsGrowth5y: num(m.epsGrowth5Y),
      debtToEquity: num(m['totalDebt/totalEquityQuarterly']) ?? num(m['totalDebt/totalEquityAnnual']),
      fcfYield: pfcf ? Math.round((100 / pfcf) * 10) / 10 : null,
      dividendYield: num(m.currentDividendYieldTTM) ?? num(m.dividendYieldIndicatedAnnual),
      roeHistory: percentSeries(annual.roe, roe),
      grossMarginHistory: percentSeries(annual.grossMargin, grossMargin),
      operatingMarginHistory: percentSeries(annual.operatingMargin, operatingMargin),
    },
    high52w: num(m['52WeekHigh']),
    low52w: num(m['52WeekLow']),
    returns: {
      d5: num(m['5DayPriceReturnDaily']),
      w13: num(m['13WeekPriceReturnDaily']),
      w26: num(m['26WeekPriceReturnDaily']),
      w52: num(m['52WeekPriceReturnDaily']),
      ytd: num(m.yearToDatePriceReturnDaily),
    },
  };
}

interface EarningsResponse {
  earningsCalendar?: Array<EarningsEvent & { symbol: string }>;
}

/** One call for the whole market in a date window; we filter to our symbols. */
export async function getEarningsCalendar(from: string, to: string): Promise<Array<EarningsEvent & { symbol: string }>> {
  const data = await limit(() =>
    fetchJson<EarningsResponse>(url('/calendar/earnings', { from, to }), undefined, 20_000),
  );
  return data.earningsCalendar ?? [];
}

interface RawNews {
  headline: string;
  source: string;
  url: string;
  datetime: number; // unix seconds
}

export async function getCompanyNews(symbol: string, from: string, to: string): Promise<NewsItem[]> {
  const data = await limit(() => fetchJson<RawNews[]>(url('/company-news', { symbol, from, to })));
  return (data ?? [])
    .filter((n) => n.headline)
    .slice(0, 8)
    .map((n) => ({ headline: n.headline, source: n.source, url: n.url, datetime: n.datetime * 1000 }));
}
