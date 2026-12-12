import { useState } from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  /** Shown in the centre on hover / focus */
  detail?: string;
}

export interface DonutTarget {
  share: number;
  color: string;
  label: string;
}

const C = 100;
const R_OUT = 84;
const R_IN = 58;
const GAP = 2; // px of surface between slices, measured at mid-radius
const SURFACE = '#16191b';

function polar(r: number, a: number): [number, number] {
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function sector(r0: number, r1: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = polar(r1, a0);
  const [x1, y1] = polar(r1, a1);
  const [x2, y2] = polar(r0, a1);
  const [x3, y3] = polar(r0, a0);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r1},${r1} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} L${x2.toFixed(2)},${y2.toFixed(2)} A${r0},${r0} 0 ${large} 0 ${x3.toFixed(2)},${y3.toFixed(2)} Z`;
}

/**
 * Interactive donut: tap a slice to select it (tap again to clear), hover / focus to read it in
 * the centre. Slices sit on a 2px surface gap; an optional thin outer ring shows target weights.
 */
export function DonutChart({
  slices,
  selected,
  onSelect,
  centerTop,
  centerBottom,
  target,
  label,
}: {
  slices: DonutSlice[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  centerTop: string;
  centerBottom: string;
  target?: DonutTarget[];
  label: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const focus = slices.find((s) => s.id === (hover ?? selected));
  const gapAngle = GAP / ((R_OUT + R_IN) / 2);

  let a = -Math.PI / 2;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const span = (s.value / total) * Math.PI * 2;
      const a0 = a;
      a += span;
      return { s, a0, a1: a, span };
    });
  const single = arcs.length === 1;

  let t = -Math.PI / 2;
  const targetArcs = (target ?? []).map((g) => {
    const span = g.share * Math.PI * 2;
    const a0 = t;
    t += span;
    return { g, a0, a1: t };
  });

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[230px]">
      <svg viewBox="0 0 200 200" className="block h-full w-full" role="img" aria-label={label}>
        {total <= 0 && <circle cx={C} cy={C} r={(R_OUT + R_IN) / 2} fill="none" stroke="#2c3135" strokeWidth={R_OUT - R_IN} />}
        {targetArcs.map(({ g, a0, a1 }) => (
          <path key={g.label} d={sector(92, 96, a0 + 0.012, a1 - 0.012)} fill={g.color} opacity={0.55}>
            <title>{`${g.label} target`}</title>
          </path>
        ))}
        {single ? (
          <circle
            cx={C}
            cy={C}
            r={(R_OUT + R_IN) / 2}
            fill="none"
            stroke={arcs[0].s.color}
            strokeWidth={R_OUT - R_IN}
            className="cursor-pointer"
            onClick={() => onSelect(selected === arcs[0].s.id ? null : arcs[0].s.id)}
            onPointerEnter={() => setHover(arcs[0].s.id)}
            onPointerLeave={() => setHover(null)}
          />
        ) : (
          arcs.map(({ s, a0, a1, span }) => {
            const on = selected === s.id;
            const dim = selected != null && !on;
            const pad = Math.min(gapAngle / 2, span / 4);
            return (
              <path
                key={s.id}
                d={sector(R_IN, on ? R_OUT + 4 : R_OUT, a0 + pad, a1 - pad)}
                fill={s.color}
                opacity={dim ? 0.4 : 1}
                stroke={SURFACE}
                strokeWidth={on ? 0 : 0.5}
                role="button"
                tabIndex={0}
                aria-label={`${s.label}${s.detail ? `, ${s.detail}` : ''}`}
                aria-pressed={on}
                className="cursor-pointer outline-none transition-opacity"
                onClick={() => onSelect(on ? null : s.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(on ? null : s.id);
                  }
                }}
                onPointerEnter={() => setHover(s.id)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(s.id)}
                onBlur={() => setHover(null)}
              />
            );
          })
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
        {focus ? (
          <>
            <span className="text-[17px] font-bold leading-tight text-paper-50">{focus.label}</span>
            <span className="mt-0.5 text-[12px] leading-tight text-paper-300">{focus.detail}</span>
          </>
        ) : (
          <>
            <span className="text-[19px] font-bold tabular-nums leading-tight text-paper-50">{centerTop}</span>
            <span className="mt-0.5 text-[11.5px] leading-tight text-paper-400">{centerBottom}</span>
          </>
        )}
      </div>
    </div>
  );
}
