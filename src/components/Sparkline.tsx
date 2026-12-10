import { lastDays } from '../lib/stats';
import type { PricePoint } from '../types';

interface Props {
  history: PricePoint[];
  ideal: number | null;
  days?: number;
  height?: number;
  approx?: boolean;
  label: string;
}

const W = 200;

/** Minimalist 6-month line with a dashed Golden-line (ideal entry) threshold. Decorative inside a tappable card. */
export function Sparkline({ history, ideal, days = 182, height = 40, approx = false, label }: Props) {
  const pts = lastDays(history, days);
  if (pts.length < 2) {
    return <div className="h-10 rounded-lg bg-ink-800/60" aria-label={`${label}: no chart data`} />;
  }
  const closes = pts.map((p) => p.close);
  let lo = Math.min(...closes);
  let hi = Math.max(...closes);
  if (ideal != null && Number.isFinite(ideal)) {
    lo = Math.min(lo, ideal);
    hi = Math.max(hi, ideal);
  }
  const pad = (hi - lo) * 0.08 || hi * 0.02 || 1;
  lo -= pad;
  hi += pad;
  const H = height;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="block w-full"
      style={{ height }}
      role="img"
      aria-label={`${label}: 6-month price line${ideal ? ` with the golden line at ${ideal.toFixed(2)}` : ''}${approx ? ' (approximate)' : ''}`}
    >
      {ideal != null && (
        <line
          x1={0}
          x2={W}
          y1={y(ideal)}
          y2={y(ideal)}
          stroke="#7fc49f"
          strokeOpacity={0.8}
          strokeWidth={1.25}
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <path
        d={d}
        fill="none"
        stroke={approx ? '#86918c' : '#c3cbc7'}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={approx ? '2 3' : undefined}
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={x(pts.length - 1)} cy={y(last.close)} r={2.5} fill="#eef1ef" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
