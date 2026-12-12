import { useState } from 'react';
import type { PortfolioReport } from '../engine/restructureEngine';
import { formatMoney } from '../lib/format';
import { MACRO_COLOR } from './pieStyle';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

/**
 * The guardrail strip under the big pie: core vs calculated risk against the cap, where the next
 * dollar goes (and why), Core Catch-Up, and how many restructuring alerts are open.
 */
export function MacroGuardrailBar({
  report: r,
  monthlyDeposit,
  onAlerts,
  onGuardrails,
}: {
  report: PortfolioReport;
  monthlyDeposit: number | null;
  onAlerts: () => void;
  onGuardrails: () => void;
}) {
  const [why, setWhy] = useState(false);
  const corePct = r.total > 0 ? r.corePct : 0;
  const riskPct = r.total > 0 ? r.riskPct : 0;
  const over = r.catchUp ? riskPct - r.riskCap : 0;

  return (
    <section className="card p-4" aria-label="Guardrails">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-[12.5px] text-paper-300">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: MACRO_COLOR.core }} />
              Core <span className="font-semibold tabular-nums text-paper-50">{pct1(corePct)}</span>
              <span className="text-paper-500">/ {pct(r.coreTarget)}</span>
            </span>
            <span className="flex items-center gap-1.5 whitespace-nowrap sm:ml-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: MACRO_COLOR.risk }} />
              Risk <span className="font-semibold tabular-nums text-paper-50">{pct1(riskPct)}</span>
              <span className="text-paper-500">/ cap {pct(r.riskCap)}</span>
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onAlerts}
          className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-2xl border px-2.5 text-[12.5px] font-semibold ${
            r.alertCount ? 'border-honey-700 bg-honey-900/50 text-honey-100' : 'border-ink-600 bg-ink-800 text-paper-300'
          }`}
          aria-label={`${r.alertCount} restructuring alerts — show the plan`}
        >
          <span
            className={`flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold tabular-nums ${
              r.alertCount ? 'bg-honey-300 text-ink-950' : 'bg-ink-700 text-paper-300'
            }`}
          >
            {r.alertCount}
          </span>
          {r.alertCount === 1 ? 'alert' : 'alerts'}
        </button>
      </div>

      <div className="relative mt-2.5">
        <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-ink-700/60" role="img" aria-label={`Core ${pct(corePct)}, calculated risk ${pct(riskPct)}, core target ${pct(r.coreTarget)}`}>
          {corePct > 0 && <span className="h-full" style={{ width: `${corePct * 100}%`, backgroundColor: MACRO_COLOR.core }} />}
          {riskPct > 0 && (
            <span
              className="h-full"
              style={{
                width: `${riskPct * 100}%`,
                backgroundColor: MACRO_COLOR.risk,
                backgroundImage: over > 0 ? 'repeating-linear-gradient(135deg, rgba(22,25,27,.55) 0 3px, transparent 3px 7px)' : undefined,
              }}
            />
          )}
        </div>
        <span className="absolute -top-1 bottom-[-4px] w-[2px] -translate-x-1/2 rounded-full bg-paper-50" style={{ left: `${r.coreTarget * 100}%` }} aria-hidden="true" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setWhy((v) => !v)} aria-expanded={why} className="chip min-h-[36px] border-frost-500 bg-frost-900 font-semibold text-frost-100">
          {r.nextDollar.label}
          <span className="text-frost-300" aria-hidden="true">
            {why ? '▴' : '▾'}
          </span>
        </button>
        {r.catchUp && <span className="chip min-h-[36px] border-honey-700 bg-honey-900/50 text-honey-100">Core Catch-Up on</span>}
        <button type="button" onClick={onGuardrails} className="chip ml-auto min-h-[36px] border-ink-600 bg-ink-800 text-paper-300" aria-label="Guardrail settings">
          Guardrails
        </button>
      </div>
      {why && (
        <p className="mt-2.5 rounded-2xl border border-ink-700 bg-ink-800/60 px-3.5 py-2.5 text-[13px] leading-snug text-paper-200">
          {r.nextDollar.reason}
          {r.catchUpNeeded > 0 && (
            <>
              {' '}
              About <span className="font-semibold text-paper-50">{formatMoney(r.catchUpNeeded)}</span> of new deposits brings the core to {pct(r.coreTarget)}
              {r.catchUpMonths != null && monthlyDeposit
                ? ` — roughly ${r.catchUpMonths} ${r.catchUpMonths === 1 ? 'month' : 'months'} at ${formatMoney(monthlyDeposit)}/mo`
                : ''}
              .
            </>
          )}
        </p>
      )}
    </section>
  );
}
