// Twelve Data free "Basic" plan (8 credits/min, 800/day): daily closes for US stocks.
// Optional — fills the gap left by Finnhub moving /stock/candle behind a paywall.
import { config } from '../../config/env';
import { createLimiter, fetchJson } from '../../lib/rateLimiter';
import { startOfDay } from '../../lib/stats';
import type { PricePoint } from '../../types';

const limit = createLimiter(7);

interface TimeSeriesResponse {
  status?: string;
  message?: string;
  values?: Array<{ datetime: string; close: string }>;
}

export async function getStockDailyCloses(symbol: string, points = 260): Promise<PricePoint[]> {
  const q = new URLSearchParams({
    symbol,
    interval: '1day',
    outputsize: String(points),
    apikey: config.twelveDataKey ?? '',
  });
  const data = await limit(() =>
    fetchJson<TimeSeriesResponse>(`https://api.twelvedata.com/time_series?${q.toString()}`),
  );
  if (data.status === 'error' || !data.values) throw new Error(data.message ?? 'Twelve Data error');
  return data.values
    .map((v) => ({ t: startOfDay(Date.parse(`${v.datetime}T12:00:00`)), close: Number(v.close) }))
    .filter((p) => Number.isFinite(p.close) && Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t);
}
