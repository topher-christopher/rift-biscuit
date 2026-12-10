import { useEffect, useState } from 'react';
import { formatPct, formatPrice, isoDate } from '../lib/format';
import { PROFIT, type ProfitPlan, type ProfitStatus } from '../services/profitPlan';
import { updateHold } from '../services/userData';
import type { Hold } from '../types';

const STATUS_STYLE: Record<ProfitStatus, string> = {
  FOREVER: 'border-frost-700 bg-frost-900/50',
  NO_ENTRY: 'border-ink-600 bg-ink-800/70',
  UNDERWATER: 'border-mist-700 bg-mist-900/50',
  RIDE: 'border-sage-700 bg-sage-900/50',
  TRIM: 'border-honey-700 bg-honey-900/50',
  WAIT_LONG_TERM: 'border-ribbon-700 bg-ribbon-900/50',
  TRIM_SHORT_OK: 'border-honey-700 bg-honey-900/50',
};

export const PROFIT_TAG_STYLE: Record<ProfitStatus, string> = {
  FOREVER: 'border-frost-600 text-frost-200',
  NO_ENTRY: 'border-ink-600 text-paper-300',
  UNDERWATER: 'border-mist-600 text-mist-200',
  RIDE: 'border-sage-600 text-sage-200',
  TRIM: 'border-honey-500 text-honey-200',
  WAIT_LONG_TERM: 'border-ribbon-500 text-ribbon-200',
  TRIM_SHORT_OK: 'border-honey-500 text-honey-200',
};

/** Average price paid per share, first-buy date and the forever flag — never a quantity. */
export function EntryEditor({ hold }: { hold: Hold }) {
  const [price, setPrice] = useState('');
  const [date, setDate] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setPrice(hold.entryPrice ? String(hold.entryPrice) : '');
    setDate(hold.boughtAt ?? '');
  }, [hold.symbol, hold.entryPrice, hold.boughtAt]);

  const dirty = price !== (hold.entryPrice ? String(hold.entryPrice) : '') || date !== (hold.boughtAt ?? '');

  return (
    <div className="space-y-3">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Number(price.replace(/[^0-9.]/g, ''));
          updateHold(hold.symbol, { entryPrice: v > 0 ? v : null, boughtAt: date || null });
          setSaved(true);
          setTimeout(() => setSaved(false), 2000);
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[12px] text-paper-400">Avg price paid / share</span>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-400">$</span>
              <input
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="optional"
                className="field pl-7 tabular-nums"
                aria-label={`Average price paid per share of ${hold.symbol}`}
              />
            </div>
          </label>
          <label className="block">
            <span className="text-[12px] text-paper-400">First bought</span>
            <input
              type="date"
              value={date}
              max={isoDate(new Date())}
              onChange={(e) => setDate(e.target.value)}
              className="field mt-1 tabular-nums"
              aria-label={`Date you first bought ${hold.symbol}`}
            />
          </label>
        </div>
        {(dirty || saved) && (
          <button type="submit" className="btn-quiet w-full" disabled={!dirty}>
            {saved ? '✓ Saved' : 'Save entry'}
          </button>
        )}
      </form>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(hold.forever)}
        onClick={() => updateHold(hold.symbol, { forever: !hold.forever })}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-ink-600 px-3.5 text-left"
      >
        <span>
          <span className="block text-[14px] font-semibold text-paper-100">Forever hold</span>
          <span className="block text-[12px] leading-snug text-paper-400">Never suggest trimming this one</span>
        </span>
        <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${hold.forever ? 'bg-frost-300' : 'bg-ink-600'}`} aria-hidden="true">
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-ink-900 transition-all ${hold.forever ? 'left-6' : 'left-1'}`} />
        </span>
      </button>
      <p className="text-[11.5px] leading-snug text-paper-500">
        Price per share and a date only — never how many shares. Used for % gains and the one-year tax line; stays on this phone.
      </p>
    </div>
  );
}

/** Where to take partial profits, when your stake becomes house money, and the tax clock. */
export function ProfitPlanCard({ plan, price }: { plan: ProfitPlan; price: number }) {
  // Ladder with a "today" marker slotted in by price.
  type Row = { kind: 'rung'; i: number } | { kind: 'now' };
  const rows: Row[] = [];
  let placed = false;
  plan.rungs.forEach((r, i) => {
    if (!placed && r.price > price) {
      rows.push({ kind: 'now' });
      placed = true;
    }
    rows.push({ kind: 'rung', i });
  });
  if (!placed) rows.push({ kind: 'now' });

  const shortTerm = plan.daysToLongTerm != null && plan.daysToLongTerm > 0;

  return (
    <div className="space-y-3">
      <div className={`rounded-2xl border px-3.5 py-3 ${STATUS_STYLE[plan.status]}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${PROFIT_TAG_STYLE[plan.status]}`}>{plan.tag}</span>
          {plan.gainPct != null && (
            <span className="text-[13px] font-semibold tabular-nums text-paper-100">{formatPct(plan.gainPct * 100, 0)} vs your entry</span>
          )}
        </div>
        <p className="mt-1.5 text-[14px] leading-snug text-paper-50">{plan.headline}</p>
      </div>

      {plan.status !== 'FOREVER' && plan.rungs.length > 0 && (
        <ol className="relative space-y-0 pl-1" aria-label="Profit-taking levels">
          {rows.map((row) =>
            row.kind === 'now' ? (
              <li key="now" className="flex items-center gap-3 py-1.5">
                <span className="flex w-4 justify-center" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-paper-50 ring-4 ring-paper-50/15" />
                </span>
                <span className="flex-1 text-[12.5px] font-semibold text-paper-100">Today</span>
                <span className="text-[13px] font-semibold tabular-nums text-paper-100">{formatPrice(price)}</span>
              </li>
            ) : (
              (() => {
                const r = plan.rungs[row.i];
                return (
                  <li key={r.key} className="flex items-start gap-3 py-1.5">
                    <span className="flex w-4 justify-center pt-1" aria-hidden="true">
                      <span className={`h-2.5 w-2.5 rounded-full border-2 ${r.reached ? 'border-honey-300 bg-honey-300' : 'border-paper-500'}`} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold text-paper-100">
                        {r.label} {r.reached && <span className="text-[11.5px] font-normal text-honey-200">· reached</span>}
                      </span>
                      <span className="block text-[12px] leading-snug text-paper-400">
                        {r.action} · {r.note}
                      </span>
                    </span>
                    <span className="pt-px text-[13px] font-semibold tabular-nums text-paper-200">{formatPrice(r.price)}</span>
                  </li>
                );
              })()
            ),
          )}
        </ol>
      )}

      {shortTerm && plan.daysHeld != null && (
        <div>
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="text-paper-400">Tax clock</span>
            <span className="tabular-nums text-paper-200">
              long-term on {plan.longTermOn} · {plan.daysToLongTerm}d
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700">
            <div className="h-full rounded-full bg-ribbon-400" style={{ width: `${Math.min(100, (plan.daysHeld / PROFIT.longTermDays) * 100)}%` }} />
          </div>
        </div>
      )}

      {plan.bullets.length > 0 && (
        <ul className="space-y-1.5">
          {plan.bullets.map((b) => (
            <li key={b} className="flex gap-2 text-[13px] leading-snug text-paper-200">
              <span aria-hidden="true" className="text-paper-500">
                •
              </span>
              {b}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11.5px] leading-snug text-paper-500">
        Trim levels sit further out for stronger moats — wonderful businesses get room to compound. Tax figures use your estimates in
        Settings (US rules: long-term after one year). Not tax advice.
      </p>
    </div>
  );
}
