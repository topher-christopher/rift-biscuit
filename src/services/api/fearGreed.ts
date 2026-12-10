// Alternative.me Crypto Fear & Greed Index — keyless. One call returns today plus ~a month of
// daily history (used for the mood bar's explainer and the monthly Bake Report).
import { fetchJson } from '../../lib/rateLimiter';
import type { FearGreed, FearGreedPoint } from '../../types';

interface FngResponse {
  data?: Array<{ value: string; value_classification: string; timestamp: string }>;
}

export async function getFearGreed(days = 45): Promise<{ current: FearGreed; history: FearGreedPoint[] } | null> {
  const data = await fetchJson<FngResponse>(`https://api.alternative.me/fng/?limit=${days}`);
  const rows = data.data ?? [];
  const row = rows[0];
  if (!row) return null;
  const history = rows
    .map((r) => ({ t: Number(r.timestamp) * 1000, value: Number(r.value) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.value))
    .sort((a, b) => a.t - b.t);
  return {
    current: { value: Number(row.value), label: row.value_classification, updatedAt: Number(row.timestamp) * 1000 },
    history,
  };
}
