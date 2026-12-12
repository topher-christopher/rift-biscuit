// The monthly Bake Report: a calm recap of the month — market mood, what's on the tray, and when
// you secured biscuits (counts only — never amounts). Pure, so it's easy to test and to render.
import { DAY_MS } from '../lib/stats';
import { BADGE_ORDER, type AddLog, type Badge, type Evaluation, type FearGreedPoint } from '../types';
import { byDiscountDepth } from './valuationEngine';

/** A daily reading counts for up to 36h (covers late publishing). */
const MOOD_STALE_MS = 1.5 * DAY_MS;

export interface BakeReport {
  monthLabel: string;
  /** True while the month is still in progress */
  soFar: boolean;
  mood: { average: number; label: string; days: number; points: FearGreedPoint[] } | null;
  tierCounts: Record<Badge, number>;
  best: Array<{ symbol: string; badge: Badge; discountPct: number | null }>;
  /** Golden Biscuits on the tray right now */
  golden: string[];
  secured: {
    total: number;
    bySymbol: Array<{ symbol: string; count: number }>;
    /** Secures on days the mood read fearful (≤ 45), when we have that day's reading */
    onFearfulDays: number;
    withMood: number;
  };
}

export function moodLabel(v: number): string {
  if (v <= 25) return 'Extreme Fear';
  if (v <= 45) return 'Fear';
  if (v <= 55) return 'Neutral';
  if (v < 75) return 'Greed';
  return 'Extreme Greed';
}

export function bakeReport({
  addLogs,
  fearGreedHistory,
  evaluations,
  traySymbols,
  now = Date.now(),
}: {
  addLogs: AddLog[];
  fearGreedHistory: FearGreedPoint[];
  evaluations: Evaluation[];
  /** Curated Warming Tray names (the tier mix is computed over these) */
  traySymbols: Set<string>;
  now?: number;
}): BakeReport {
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const nextMonth = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  const monthLabel = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const points = fearGreedHistory.filter((p) => p.t >= monthStart && p.t < nextMonth);
  const mood = points.length
    ? (() => {
        const average = Math.round(points.reduce((s, p) => s + p.value, 0) / points.length);
        return { average, label: moodLabel(average), days: points.length, points };
      })()
    : null;
  // The index publishes one reading a day (stamped 00:00 UTC). Match each secure to the reading
  // in force at that moment rather than by calendar day, which would shift by a day in US time zones.
  const sorted = [...fearGreedHistory].sort((a, b) => a.t - b.t);
  const moodAt = (t: number): number | null => {
    let hit: FearGreedPoint | null = null;
    for (const p of sorted) {
      if (p.t > t) break;
      hit = p;
    }
    return hit && t - hit.t <= MOOD_STALE_MS ? hit.value : null;
  };

  const tray = evaluations.filter((e) => traySymbols.has(e.symbol)).sort(byDiscountDepth);
  const tierCounts = Object.fromEntries(BADGE_ORDER.map((b) => [b, 0])) as Record<Badge, number>;
  for (const e of tray) tierCounts[e.badge] += 1;

  const logs = addLogs.filter((l) => {
    const t = Date.parse(l.at);
    return t >= monthStart && t < nextMonth;
  });
  const counts = new Map<string, number>();
  let onFearfulDays = 0;
  let withMood = 0;
  for (const l of logs) {
    counts.set(l.symbol, (counts.get(l.symbol) ?? 0) + 1);
    const m = moodAt(Date.parse(l.at));
    if (m != null) {
      withMood += 1;
      if (m <= 45) onFearfulDays += 1;
    }
  }

  return {
    monthLabel,
    soFar: now < nextMonth - 86_400_000,
    mood,
    tierCounts,
    best: tray
      .filter((e) => e.badge !== 'STILL_BAKING')
      .slice(0, 3)
      .map((e) => ({ symbol: e.symbol, badge: e.badge, discountPct: e.discountPct })),
    golden: tray.filter((e) => e.badge === 'GOLDEN_BISCUIT').map((e) => e.symbol),
    secured: {
      total: logs.length,
      bySymbol: [...counts.entries()].map(([symbol, count]) => ({ symbol, count })).sort((a, b) => b.count - a.count),
      onFearfulDays,
      withMood,
    },
  };
}

/** One calm, deterministic line about the month's adds. */
export function patienceLine(r: BakeReport): string {
  const s = r.secured;
  if (s.total === 0) return 'No biscuits secured this month — patience is a position too.';
  if (s.withMood === s.total && s.onFearfulDays === s.total) {
    return `Every biscuit this month was secured on a fearful day — that’s the playbook.`;
  }
  if (s.withMood > 0 && s.onFearfulDays > 0) {
    return `${s.onFearfulDays} of ${s.total} secured on fearful days — buying when others hesitate.`;
  }
  return `${s.total} biscuit${s.total === 1 ? '' : 's'} secured — steady adds beat perfect timing.`;
}
