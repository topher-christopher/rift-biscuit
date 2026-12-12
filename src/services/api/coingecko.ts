// CoinGecko Demo API: /coins/markets + /coins/{id}/market_chart.
// Works keyless (public limits) and better with a free Demo key. The key goes in the query
// string (x_cg_demo_api_key) to avoid a CORS preflight from the browser.
import { config } from '../../config/env';
import { createLimiter, fetchJson } from '../../lib/rateLimiter';
import { startOfDay } from '../../lib/stats';
import type { PricePoint } from '../../types';

const BASE = 'https://api.coingecko.com/api/v3';
const limit = createLimiter(config.coingeckoKey ? 25 : 8);

function url(path: string, params: Record<string, string>): string {
  const q = new URLSearchParams(params);
  if (config.coingeckoKey) q.set('x_cg_demo_api_key', config.coingeckoKey);
  return `${BASE}${path}?${q.toString()}`;
}

export interface CoinMarket {
  id: string;
  symbol: string;
  current_price: number;
  price_change_percentage_24h: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  ath: number | null;
}

export function getMarkets(ids: string[]): Promise<CoinMarket[]> {
  return limit(() =>
    fetchJson<CoinMarket[]>(
      url('/coins/markets', {
        vs_currency: 'usd',
        ids: ids.join(','),
        price_change_percentage: '24h,7d',
      }),
    ),
  );
}

interface SearchResult {
  coins?: Array<{ id: string; symbol: string; name: string; market_cap_rank: number | null }>;
}

/** Find a coin's CoinGecko id from its ticker: exact symbol match, largest market cap first. */
export async function searchCoinId(symbol: string): Promise<{ id: string; name: string } | null> {
  const data = await limit(() => fetchJson<SearchResult>(url('/search', { query: symbol })));
  const hits = (data.coins ?? [])
    .filter((c) => c.symbol?.toUpperCase() === symbol.toUpperCase())
    .sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9));
  return hits[0] ? { id: hits[0].id, name: hits[0].name } : null;
}

interface MarketChart {
  prices: [number, number][];
}

/** Daily closes for the last `days` (Demo plan allows up to 365). */
export async function getDailyCloses(id: string, days = 365): Promise<PricePoint[]> {
  const data = await limit(() =>
    fetchJson<MarketChart>(
      url(`/coins/${encodeURIComponent(id)}/market_chart`, {
        vs_currency: 'usd',
        days: String(days),
        interval: 'daily',
      }),
    ),
  );
  // Collapse to one point per calendar day (the last price seen that day).
  const byDay = new Map<number, number>();
  for (const [t, price] of data.prices ?? []) {
    if (Number.isFinite(price)) byDay.set(startOfDay(t), price);
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([t, close]) => ({ t, close }));
}
