import { BUCKET_LABEL, bucketOf, PIE_LABEL, ROLE_LABEL, type PortfolioReport, type PositionView } from '../engine/restructureEngine';
import type { EntryRead } from '../engine/cashPlanner';
import { formatMoney, formatPct } from '../lib/format';
import type { PieId } from '../types/portfolio';
import { PIE_ORDER } from '../types/portfolio';
import { TIER, TierGlyph } from './BadgePill';
import { DonutChart, type DonutSlice, type DonutTarget } from './DonutChart';
import { PieActionBanner } from './PortfolioPieCard';
import { BUCKET_COLOR, colorFor, PIE_COLOR, PIE_HUE } from './pieStyle';

export type PieLevel = 'all' | PieId;

const MAX_SLICES = 12;
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface Row {
  id: string;
  name: string;
  sub: string;
  color: string;
  value: number;
  /** share of the parent (0..1) */
  actual: number;
  target: number | null;
  watch?: boolean;
  read?: EntryRead | null;
  /** tap target: a pie to open, or a position to show */
  open?: PieId;
  positionId?: string;
  muted?: boolean;
}

function rowsFor(level: PieLevel, r: PortfolioReport, entries: Record<string, EntryRead>): Row[] {
  if (level === 'all') {
    return PIE_ORDER.map((pie) => ({
      id: pie,
      name: PIE_LABEL[pie].name,
      sub: pie === 'core' ? 'SCHG · VT + SWPPX · SCHO' : `${r.pies[pie].count} held${countWatch(r, pie) ? ` · ${countWatch(r, pie)} watching` : ''}`,
      color: PIE_COLOR[pie],
      value: r.pies[pie].value,
      actual: r.pies[pie].share,
      target: r.pies[pie].target,
      open: pie,
    }));
  }
  if (level === 'core') {
    return r.core.buckets.map((b) => {
      const first = r.views.find((v) => v.p.pie === 'core' && bucketOf(v.p) === b.bucket);
      return {
        id: b.bucket,
        name: BUCKET_LABEL[b.bucket].name,
        sub: `${b.symbols.join(' + ')} · ${BUCKET_LABEL[b.bucket].account === 'ROTH' ? 'Roth IRA' : 'Taxable'}`,
        color: BUCKET_COLOR[b.bucket],
        value: b.value,
        actual: b.pct,
        target: b.targetPct,
        positionId: first?.p.id,
      };
    });
  }
  const list = r.views.filter((v) => v.p.pie === level);
  const held = list.filter((v) => !v.watch).sort((a, b) => b.value - a.value);
  const watching = list.filter((v) => v.watch).sort((a, b) => (b.targetShare ?? 0) - (a.targetShare ?? 0));
  const row = (v: PositionView): Row => ({
    id: v.p.id,
    name: v.p.symbol,
    sub: v.watch ? 'Watchlist' : v.needsQty ? 'Add how many you hold' : v.estimated ? `≈ estimate · ${ROLE_LABEL[v.p.role]}` : ROLE_LABEL[v.p.role],
    color: v.watch ? PIE_HUE.other : colorFor(v.p),
    value: v.value,
    actual: v.pieWeight,
    target: v.targetShare,
    watch: v.watch,
    read: entries[v.p.symbol] ?? null,
    positionId: v.p.id,
    muted: v.watch || v.needsQty,
  });
  return [...held.map(row), ...watching.map(row)];
}

const countWatch = (r: PortfolioReport, pie: PieId) => r.views.filter((v) => v.p.pie === pie && v.watch).length;

function slicesFrom(rows: Row[]): { slices: DonutSlice[]; targets: DonutTarget[] } {
  const withValue = rows.filter((x) => x.value > 0);
  const keep = withValue.length > MAX_SLICES ? withValue.slice(0, MAX_SLICES - 1) : withValue;
  const rest = withValue.length > MAX_SLICES ? withValue.slice(MAX_SLICES - 1) : [];
  const slices: DonutSlice[] = keep.map((x) => ({
    id: x.id,
    label: x.name,
    value: x.value,
    color: x.color,
    detail: `${formatMoney(x.value)} · ${pct(x.actual)}${x.target != null ? ` / ${pct(x.target)} target` : ''}`,
  }));
  if (rest.length) {
    const value = rest.reduce((s, x) => s + x.value, 0);
    slices.push({ id: 'other', label: `Other (${rest.length})`, value, color: PIE_HUE.other, detail: formatMoney(value) });
  }
  // Outer ring: targets, in the same order and colours as the slices (then watchlist targets).
  const targets: DonutTarget[] = rows
    .filter((x) => x.target != null && x.target > 0)
    .sort((a, b) => Number(Boolean(a.watch)) - Number(Boolean(b.watch)))
    .map((x) => ({ share: x.target as number, color: x.color, label: x.name }));
  return { slices, targets };
}

/** Over / under target chip: honey when over, sage when there's room to add. Never red. */
function DriftChip({ actual, target, band }: { actual: number; target: number; band: number }) {
  const d = actual - target;
  const pts = Math.round(d * 100);
  if (Math.abs(d) < 0.005) return <span className="text-[11px] font-semibold text-paper-400">on target</span>;
  const big = Math.abs(d) >= band;
  return (
    <span
      className={`rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${
        d > 0 ? (big ? 'bg-honey-900 text-honey-100' : 'text-honey-200') : big ? 'bg-sage-900 text-sage-100' : 'text-sage-200'
      }`}
    >
      {d > 0 ? `+${pts} over` : `${pts} under`}
    </span>
  );
}

/**
 * The home of the app: one big pie of your whole portfolio (core · stocks · crypto) with the
 * target ring around it; tap a slice to open that pie, tap again inside to find a holding. Every
 * slice shows actual vs target, M1-style, so "is it still what I want?" is one glance.
 */
export function PieExplorer({
  report: r,
  level,
  onLevel,
  selected,
  onSelect,
  entries,
  onEditTargets,
  onTriage,
}: {
  report: PortfolioReport;
  level: PieLevel;
  onLevel: (l: PieLevel) => void;
  selected: string | null;
  onSelect: (positionId: string | null) => void;
  entries: Record<string, EntryRead>;
  onEditTargets: () => void;
  onTriage: () => void;
}) {
  const rows = rowsFor(level, r, entries);
  const { slices, targets } = slicesFrom(rows);
  const pieValue = level === 'all' ? r.total : level === 'core' ? r.core.total : r.pies[level].value;
  const sub =
    level === 'all'
      ? `${r.views.filter((v) => v.value > 0).length} holdings · ${r.watchlist.length} watching`
      : `${pct(r.pies[level].share)} of portfolio · target ${pct(r.pies[level].target)}`;
  const pnl = level === 'all' ? null : r.pies[level];

  return (
    <section className="card overflow-hidden" aria-label="Your pies">
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <nav className="flex min-w-0 items-center gap-1 text-[13.5px] font-semibold" aria-label="Pie level">
          <button type="button" onClick={() => onLevel('all')} className={level === 'all' ? 'text-paper-50' : 'text-frost-200'}>
            Portfolio
          </button>
          {level !== 'all' && (
            <>
              <span className="text-paper-500" aria-hidden="true">
                ›
              </span>
              <span className="truncate text-paper-50">{PIE_LABEL[level].short}</span>
            </>
          )}
        </nav>
        <button type="button" onClick={onEditTargets} className="chip min-h-[34px] shrink-0 border-ink-600 bg-ink-800 text-[12.5px] text-paper-200">
          Edit targets
        </button>
      </div>

      {level !== 'all' && (
        <div className="mt-3">
          <PieActionBanner pie={level} report={r} onSelect={onSelect} onTriage={onTriage} />
        </div>
      )}

      <div className="px-4 pb-4 pt-3">
        <DonutChart
          slices={slices}
          selected={level === 'all' ? null : selected}
          onSelect={(id) => {
            if (level === 'all') {
              if (id) onLevel(id as PieId);
            } else onSelect(id === 'other' ? null : id);
          }}
          centerTop={formatMoney(pieValue)}
          centerBottom={sub}
          target={targets}
          label={`${level === 'all' ? 'Portfolio' : PIE_LABEL[level].name}: ${slices.map((s) => `${s.label} ${s.detail ?? ''}`).join('; ') || 'empty'}`}
        />
        {pnl && pnl.costCount > 0 && (
          <p className="mt-1 text-center text-[12px] tabular-nums text-paper-400">
            {formatMoney(pnl.pnl)} {pnl.pnlPct != null ? `(${formatPct(pnl.pnlPct * 100)})` : ''} on the {pnl.costCount} with your cost entered
          </p>
        )}

        <ul className="mt-3 divide-y divide-ink-700/60" aria-label="Slices: actual vs target">
          {rows.map((x) => {
            const on = selected === x.id || (x.positionId != null && selected === x.positionId);
            return (
              <li key={x.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => (x.open ? onLevel(x.open) : onSelect(on ? null : x.positionId ?? null))}
                  className={`flex w-full items-center gap-3 py-2.5 text-left ${on ? 'bg-ink-800/50' : ''}`}
                >
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: x.color, opacity: x.muted ? 0.5 : 1 }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate text-[14.5px] font-bold ${x.muted ? 'text-paper-300' : 'text-paper-50'}`}>{x.name}</span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-paper-100">{x.value > 0 ? formatMoney(x.value) : '—'}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[11.5px] text-paper-500">
                      <span className="flex min-w-0 items-center gap-1.5 truncate">
                        {x.read && (
                          <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${TIER[x.read.badge].text}`}>
                            <TierGlyph badge={x.read.badge} className="h-2.5 w-2.5" />
                            {TIER[x.read.badge].short}
                          </span>
                        )}
                        <span className="truncate">{x.sub}</span>
                      </span>
                      {x.target != null && (
                        <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                          <span className="text-paper-300">
                            {x.watch ? '—' : pct(x.actual)} / {pct(x.target)}
                          </span>
                          {!x.watch && !x.muted && <DriftChip actual={x.actual} target={x.target} band={r.band} />}
                        </span>
                      )}
                    </span>
                    {x.target != null && !x.watch && (
                      <span className="relative mt-1.5 block h-1 rounded-full bg-ink-700/70">
                        <span className="block h-full rounded-full" style={{ width: `${Math.min(100, x.actual * 100)}%`, backgroundColor: x.color, opacity: 0.85 }} />
                        <span className="absolute -top-0.5 h-2 w-[2px] -translate-x-1/2 rounded-full bg-paper-100" style={{ left: `${Math.min(100, x.target * 100)}%` }} />
                      </span>
                    )}
                  </span>
                  {x.open && (
                    <span className="text-paper-500" aria-hidden="true">
                      ›
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] leading-snug text-paper-500">
          Inner ring = what you hold · outer ring = your targets · bar tick = target.
          {level === 'all' ? ' Tap a pie to open it.' : level === 'core' ? '' : ' Watchlist names show their target until you buy.'}
        </p>
      </div>
    </section>
  );
}
