import type { BuyZoneStats, PricePoint } from '../types';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function sma(values: number[], window: number): number | null {
  if (values.length < window || window <= 0) return null;
  let sum = 0;
  for (let i = values.length - window; i < values.length; i++) sum += values[i];
  return sum / window;
}

export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Trailing closes for the last `days` calendar days. */
export function lastDays(history: PricePoint[], days: number, now = Date.now()): PricePoint[] {
  const cutoff = now - days * DAY_MS;
  return history.filter((p) => p.t >= cutoff);
}

/**
 * "Historical buy-zone win rate": across the available history, on days the asset sat at
 * least `zoneDrop` below its trailing high, how often was it higher `horizonDays` later?
 * A small-sample sanity check, not a forecast.
 */
export function buyZoneWinRate(
  history: PricePoint[],
  zoneDrop: number,
  horizonDays = 60,
): BuyZoneStats | null {
  if (history.length < 90) return null;
  let runningMax = -Infinity;
  let wins = 0;
  let samples = 0;
  let j = 0;
  for (let i = 0; i < history.length; i++) {
    const p = history[i];
    runningMax = Math.max(runningMax, p.close);
    if (p.close > runningMax * (1 - zoneDrop)) continue;
    const target = p.t + horizonDays * DAY_MS;
    if (j < i) j = i;
    while (j < history.length && history[j].t < target) j++;
    if (j >= history.length) break;
    samples++;
    if (history[j].close > p.close) wins++;
  }
  if (samples < 5) return null;
  return { rate: wins / samples, samples, horizonDays, zoneDropPct: zoneDrop * 100 };
}

/** Percentage change between the latest close and the close `days` ago. */
export function changeOver(history: PricePoint[], days: number): number | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1];
  const target = last.t - days * DAY_MS;
  let ref: PricePoint | undefined;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].t <= target) {
      ref = history[i];
      break;
    }
  }
  if (!ref || ref.close <= 0) return null;
  return (last.close / ref.close - 1) * 100;
}

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
