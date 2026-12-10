import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { formatPrice, shortDate } from '../lib/format';
import { lastDays } from '../lib/stats';
import type { PricePoint } from '../types';

interface Props {
  history: PricePoint[];
  ideal: number | null;
  idealLabel: string;
  /** Optional dotted Blue Ribbon line (hidden when it equals the ideal line, e.g. a Dream Entry) */
  ribbon?: number | null;
  approx?: boolean;
}

const W = 340;
const H = 150;
const RANGES = [
  { key: '6M', days: 182 },
  { key: '1Y', days: 365 },
] as const;

/** Detail-sheet chart: single series, dashed Golden line + dotted Blue Ribbon line, touch/hover crosshair. */
export function PriceChart({ history, ideal, idealLabel, ribbon = null, approx = false }: Props) {
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('6M');
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const days = RANGES.find((r) => r.key === range)!.days;
  const pts = useMemo(() => lastDays(history, days), [history, days]);

  if (pts.length < 2) {
    return <p className="text-sm text-paper-400">Not enough price history to draw a chart yet.</p>;
  }

  const closes = pts.map((p) => p.close);
  let lo = Math.min(...closes);
  let hi = Math.max(...closes);
  const showRibbon = ribbon != null && Number.isFinite(ribbon) && ribbon !== ideal;
  if (ideal != null) {
    lo = Math.min(lo, ideal);
    hi = Math.max(hi, ideal);
  }
  if (showRibbon) lo = Math.min(lo, ribbon!);
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad;
  hi += pad;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join(' ');
  const area = `${d} L${W},${H} L0,${H} Z`;

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const f = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setHover(Math.round(f * (pts.length - 1)));
  }

  const hp = hover != null ? pts[hover] : null;
  const hx = hover != null ? (x(hover) / W) * 100 : 0;
  const idealY = ideal != null ? (y(ideal) / H) * 100 : null;
  const ribbonY = showRibbon ? (y(ribbon!) / H) * 100 : null;
  const first = pts[0].close;
  const last = pts[pts.length - 1].close;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[13px] text-paper-300">
          {hp ? (
            <span>
              <span className="text-paper-50">{formatPrice(hp.close)}</span> · {shortDate(hp.t)}
            </span>
          ) : (
            <span>
              {range} change{' '}
              <span className="text-paper-100">
                {last >= first ? '+' : '−'}
                {Math.abs((last / first - 1) * 100).toFixed(1)}%
              </span>
              {approx && <span className="text-paper-500"> · approx. curve</span>}
            </span>
          )}
        </div>
        <div className="flex gap-1" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              aria-pressed={range === r.key}
              className={`min-h-[32px] rounded-full px-3 text-[12px] font-semibold ${
                range === r.key ? 'bg-ink-700 text-paper-50' : 'text-paper-400'
              }`}
            >
              {r.key}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={ref}
        className="relative touch-none select-none"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setHover(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-[150px] w-full"
          role="img"
          aria-label={`Price over ${range}${ideal ? `, ${idealLabel.toLowerCase()} line ${formatPrice(ideal)}` : ''}${showRibbon ? `, blue ribbon line ${formatPrice(ribbon)}` : ''}`}
        >
          <path d={area} fill="#c3cbc7" fillOpacity={0.05} />
          {ideal != null && (
            <line
              x1={0}
              x2={W}
              y1={y(ideal)}
              y2={y(ideal)}
              stroke="#7fc49f"
              strokeWidth={1.25}
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {showRibbon && (
            <line
              x1={0}
              x2={W}
              y1={y(ribbon!)}
              y2={y(ribbon!)}
              stroke="#8aaef5"
              strokeOpacity={0.7}
              strokeWidth={1.25}
              strokeDasharray="1.5 4"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={d}
            fill="none"
            stroke="#dfe4e1"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeDasharray={approx ? '3 4' : undefined}
            vectorEffect="non-scaling-stroke"
          />
          {hp && (
            <line x1={x(hover!)} x2={x(hover!)} y1={0} y2={H} stroke="#6c7672" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {hp && (
          <span
            className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-850 bg-paper-50"
            style={{ left: `${hx}%`, top: `${(y(hp.close) / H) * 100}%` }}
          />
        )}
        {idealY != null && (
          <span
            className="pointer-events-none absolute right-0 -translate-y-[120%] rounded bg-ink-850/90 px-1 text-[11px] font-medium text-sage-300"
            style={{ top: `${idealY}%` }}
          >
            {idealLabel} {formatPrice(ideal)}
          </span>
        )}
        {ribbonY != null && (
          <span
            className="pointer-events-none absolute left-0 translate-y-[20%] rounded bg-ink-850/90 px-1 text-[11px] font-medium text-ribbon-300"
            style={{ top: `${ribbonY}%` }}
          >
            Blue Ribbon {formatPrice(ribbon)}
          </span>
        )}
      </div>
    </div>
  );
}
