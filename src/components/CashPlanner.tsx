import { useMemo, useState } from 'react';
import { describeLine, planCash, planText, type EntryRead, type PlanMode } from '../engine/cashPlanner';
import { PIE_LABEL, type PortfolioReport } from '../engine/restructureEngine';
import { copyText } from '../lib/clipboard';
import { formatMoney, formatPrice } from '../lib/format';
import { logBuys } from '../services/portfolioData';
import type { Account } from '../types/portfolio';
import { PIE_COLOR } from './pieStyle';

const QUICK = [50, 100, 250, 500, 1000];
const MODES: Array<{ key: PlanMode; label: string }> = [
  { key: 'guardrails', label: 'My targets' },
  { key: 'core', label: 'Core only' },
  { key: 'risk', label: 'Risk only' },
];
const ACCOUNT_TITLE: Record<Account, string> = { ROTH: 'Roth IRA', TAXABLE: 'Taxable brokerage', CRYPTO: 'Crypto' };

/**
 * "I have $50 — where does it work best?" Fills the most underweight slices first (M1-style),
 * tilted toward the best entry prices, in whole shares where your broker needs them.
 */
export function CashPlanner({
  report,
  entries,
  fractionalStocks,
  onShow,
}: {
  report: PortfolioReport;
  entries: Record<string, EntryRead>;
  fractionalStocks: boolean;
  onShow: (positionId: string) => void;
}) {
  const [raw, setRaw] = useState('');
  const [mode, setMode] = useState<PlanMode>('guardrails');
  const [copied, setCopied] = useState(false);
  const [logged, setLogged] = useState<string | null>(null);
  const amount = Number(raw.replace(/[^0-9.]/g, '')) || 0;
  const plan = useMemo(() => planCash(report, amount, { mode, entries, fractionalStocks }), [report, amount, mode, entries, fractionalStocks]);
  const accounts = (['ROTH', 'TAXABLE', 'CRYPTO'] as Account[]).filter((a) => plan.byAccount[a]);
  const split = (['core', 'stocks', 'crypto'] as const).filter((p) => plan.pieSplit[p] >= 0.5);

  async function copy() {
    await copyText(planText(plan));
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  function bought() {
    if (!window.confirm(`Add these ${plan.lines.length} buys to your pies as new lots at today's prices?`)) return;
    logBuys(plan.lines);
    setLogged(`Logged ${plan.lines.length} ${plan.lines.length === 1 ? 'buy' : 'buys'} — your pies are updated.`);
    setRaw('');
    setTimeout(() => setLogged(null), 3500);
  }

  return (
    <section className="card p-4" aria-label="Got spare cash?">
      <h3 className="text-[17px] font-bold text-paper-50">Got spare cash?</h3>
      <p className="mt-0.5 text-[13px] leading-snug text-paper-400">
        Where it works best right now: your most underweight slices first, then the best entry prices.
      </p>
      <div className="relative mt-3">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-semibold text-paper-400">$</span>
        <input
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={raw}
          placeholder="Any amount"
          onChange={(e) => setRaw(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          className="field pl-9 text-[24px] font-bold tabular-nums placeholder:text-[18px] placeholder:font-medium placeholder:text-paper-500"
          aria-label="Spare cash to invest, in dollars"
        />
      </div>
      <div className="mt-2.5 flex gap-1.5">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => setRaw(String(q))}
            className={`chip min-h-[40px] flex-1 justify-center px-0 ${amount === q ? 'border-frost-400 bg-frost-900 text-frost-100' : 'border-ink-600 bg-ink-800 text-paper-200'}`}
          >
            ${q >= 1000 ? `${q / 1000}k` : q}
          </button>
        ))}
      </div>
      <div className="seg mt-2.5" role="group" aria-label="Where can it go?">
        {MODES.map((m) => (
          <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => setMode(m.key)} className="!text-[12.5px]">
            {m.label}
          </button>
        ))}
      </div>

      {amount >= 1 && (
        <div className="mt-4 space-y-3">
          {split.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-paper-300">
              {split.map((p) => (
                <span key={p} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: PIE_COLOR[p] }} />
                  {PIE_LABEL[p].short} <span className="font-semibold tabular-nums text-paper-50">{formatMoney(plan.pieSplit[p])}</span>
                </span>
              ))}
            </div>
          )}
          {accounts.map((a) => (
            <div key={a} className="overflow-hidden rounded-2xl border border-ink-700">
              <div className="flex items-baseline justify-between bg-ink-800/70 px-3.5 py-2 text-[12px]">
                <span className="font-semibold uppercase tracking-[0.06em] text-paper-300">{ACCOUNT_TITLE[a]}</span>
                <span className="font-semibold tabular-nums text-paper-100">{formatMoney(plan.byAccount[a]!, { cents: true })}</span>
              </div>
              <ul className="divide-y divide-ink-700/60">
                {plan.lines
                  .filter((l) => l.account === a)
                  .map((l) => (
                    <li key={l.positionId}>
                      <button type="button" onClick={() => onShow(l.positionId)} className="block w-full px-3.5 py-2.5 text-left active:bg-ink-800/60">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="flex items-baseline gap-2">
                            <span className="text-[16px] font-bold text-paper-50">{l.symbol}</span>
                            {l.watch && <span className="rounded-full border border-frost-700 px-1.5 py-px text-[10.5px] font-semibold text-frost-200">new</span>}
                          </span>
                          <span className="text-right text-[13.5px] font-semibold tabular-nums text-paper-50">{describeLine(l)}</span>
                        </div>
                        <div className="mt-1 text-[12px] leading-snug text-paper-400">
                          {l.reasons.join(' · ')}
                          {l.whole && <span className="text-paper-500"> · {formatPrice(l.price)}/sh</span>}
                        </div>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {plan.notes.map((n) => (
            <p key={n} className="rounded-2xl border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-[12.5px] leading-snug text-paper-300">
              {n}
            </p>
          ))}
          {plan.lines.length > 0 && (
            <div className="flex gap-2">
              <button type="button" onClick={copy} className="btn-quiet flex-1 text-[14px]">
                {copied ? '✓ Copied' : 'Copy the plan'}
              </button>
              <button type="button" onClick={bought} className="btn-primary flex-1 text-[14px]">
                I bought these
              </button>
            </div>
          )}
        </div>
      )}
      {logged && <p className="mt-3 text-[13px] text-sage-200">✓ {logged}</p>}
      <p className="mt-3 text-[11.5px] leading-snug text-paper-500">
        {fractionalStocks ? 'Fractional shares on.' : 'Whole shares for stocks and ETFs (turn on fractional in Guardrails).'} Entry reads come from the Buffett
        engine. Ideas, not orders — nothing is saved unless you tap “I bought these”.
      </p>
    </section>
  );
}
