import { useState } from 'react';
import { ACCOUNT_LABEL, BUCKET_LABEL, bucketOf, isFlagged, RESTRUCTURE, ROLE_LABEL, taxClock, type PositionView } from '../engine/restructureEngine';
import { copyText } from '../lib/clipboard';
import { formatMoney, formatPct, formatPrice, formatQty, qtyWord, shortDate } from '../lib/format';
import { setConviction, togglePlaced } from '../services/portfolioData';
import type { Conviction, PriceSource } from '../types/portfolio';
import type { EntryRead } from '../engine/cashPlanner';
import { TIER, TierGlyph } from './BadgePill';
import { ACCOUNT_CHIP, colorFor } from './pieStyle';

const SOURCE_TEXT: Record<PriceSource, string> = {
  live: 'live',
  cached: 'cached',
  manual: 'your price',
  demo: 'demo price',
  cost: 'at cost — no quote',
  none: 'no price yet',
};

function CopyButton({ text, label = 'Copy limit order' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2200);
      }}
      className="chip min-h-[36px] border-frost-600 bg-frost-900 font-semibold text-frost-100"
    >
      {done ? '✓ Copied' : label}
    </button>
  );
}

/** [●][●][○] — DCA tranches bought vs planned. */
function TrancheDots({ done, planned }: { done: number; planned: number }) {
  const n = Math.max(planned, Math.min(done, 6));
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${done} of ${planned} tranches bought`}>
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className={`h-2.5 w-2.5 rounded-full border ${i < done ? 'border-frost-300 bg-frost-300' : 'border-paper-500 bg-transparent'}`}
        />
      ))}
    </span>
  );
}

export function PositionCard({
  v,
  expanded,
  onToggle,
  onEdit,
  onResearch,
  read,
  index = 0,
}: {
  v: PositionView;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  /** Opens the Buffett detail sheet (stocks and crypto) */
  onResearch?: () => void;
  read?: EntryRead | null;
  index?: number;
}) {
  const { p, lots } = v;
  const empty = lots.shares <= 0;
  const pieWord = p.pie === 'stocks' ? 'stocks' : 'crypto';
  const kindWord = p.pie === 'crypto' ? 'Coins' : 'Shares';
  const role = p.pie === 'core' ? BUCKET_LABEL[bucketOf(p)].name : ROLE_LABEL[p.role];
  const multiple = v.multiple;

  return (
    <article id={`pos-${p.id}`} className="card rise-in scroll-mt-40 overflow-hidden" style={{ ['--i' as string]: index }}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-[19px] font-bold leading-none text-paper-50">{p.symbol}</span>
              <span className="truncate text-[12.5px] text-paper-400">{p.name}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full border px-2 py-px text-[11px] font-semibold ${ACCOUNT_CHIP[p.account]}`}>{ACCOUNT_LABEL[p.account]}</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-ink-600 px-2 py-px text-[11px] font-medium text-paper-200">
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: colorFor(p) }} />
                {role}
              </span>
              {p.sample && <span className="rounded-full border border-dashed border-paper-500 px-2 py-px text-[11px] text-paper-400">test lots</span>}
              {v.watch && <span className="rounded-full border border-frost-700 px-2 py-px text-[11px] font-semibold text-frost-200">watchlist</span>}
            </div>
            {read && (
              <div className={`mt-1.5 flex items-center gap-1 text-[12px] font-semibold ${TIER[read.badge].text}`}>
                <TierGlyph badge={read.badge} className="h-2.5 w-2.5" />
                {read.label}
              </div>
            )}
          </div>
          {multiple != null && (
            <span
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[13px] font-bold tabular-nums ${
                v.houseMoney ? 'border-sage-500 bg-sage-900 text-sage-100' : 'border-ink-600 bg-ink-800 text-paper-100'
              }`}
              title="Price ÷ your blended average cost"
            >
              {multiple.toFixed(2)}×
            </span>
          )}
        </div>

        {v.watch ? (
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-[12px]">
            <Stat label="Price" value={v.price > 0 ? formatPrice(v.price) : '—'} hint={SOURCE_TEXT[v.quote.source]} />
            <Stat label="Target" value={`${Math.round((v.targetShare ?? 0) * 100)}%`} hint={`of ${pieWord}`} />
            <Stat label="Warm below" value={read?.warmPrice ? formatPrice(read.warmPrice) : '—'} hint={read?.goldenPrice ? `Golden ${formatPrice(read.goldenPrice)}` : 'needs a price read'} />
          </dl>
        ) : empty ? (
          <p className="mt-3 text-[13px] leading-snug text-paper-400">
            {v.estimated
              ? `≈ ${formatMoney(v.value)} — a rough estimate. Tap Edit and add your ${p.pie === 'crypto' ? 'coins' : 'shares'} for real weights and gains.`
              : `You hold this — tap Edit and add how many ${p.pie === 'crypto' ? 'coins' : 'shares'} so it counts in the pie${p.targetAmount ? ` (building toward ${formatMoney(p.targetAmount)})` : ''}.`}
          </p>
        ) : (
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-[12px]">
            <Stat label={kindWord} value={formatQty(lots.shares)} />
            <Stat label="Avg cost" value={lots.costKnown ? formatPrice(lots.avgCost) : 'add yours'} hint={lots.costKnown ? undefined : 'Edit → lots'} />
            <Stat label="Price" value={formatPrice(v.price)} hint={SOURCE_TEXT[v.quote.source]} />
            <Stat
              label="Value"
              value={formatMoney(v.value)}
              hint={v.targetShare != null ? `${Math.round(v.pieWeight * 100)}% of ${pieWord} · target ${Math.round(v.targetShare * 100)}%` : `${(v.weight * 100).toFixed(1)}% of total`}
            />
            <Stat label="P&L" value={v.pnl == null ? '—' : formatMoney(v.pnl)} hint={v.pnlPct == null ? (v.pnl == null ? 'needs your cost' : undefined) : formatPct(v.pnlPct * 100)} />
            <div>
              <dt className="text-paper-500">Tranches</dt>
              <dd className="mt-1">
                <TrancheDots done={lots.buyCount} planned={p.plannedTranches} />
              </dd>
            </div>
          </dl>
        )}

        {!empty && <TaxClockLine v={v} />}

        {(v.houseMoney || isFlagged(v) || v.flags.overCap) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {v.houseMoney && <span className="rounded-full border border-sage-600 bg-sage-900 px-2 py-0.5 text-[11.5px] font-semibold text-sage-100">House money</span>}
            {v.flags.overCap && <span className="rounded-full border border-honey-700 bg-honey-900/60 px-2 py-0.5 text-[11.5px] font-semibold text-honey-100">Over the position cap</span>}
            {v.flags.knife && <span className="rounded-full border border-honey-700 bg-honey-900/60 px-2 py-0.5 text-[11.5px] font-semibold text-honey-100">Falling knife</span>}
            {v.flags.dust && <span className="rounded-full border border-honey-700 bg-honey-900/60 px-2 py-0.5 text-[11.5px] font-semibold text-honey-100">Dust</span>}
          </div>
        )}

        <div className="mt-3 flex gap-2">
          {(v.ladder || v.triage || lots.shares > 0) && (
            <button type="button" onClick={onToggle} aria-expanded={expanded} className="btn-quiet min-h-[40px] flex-1 text-[13px]">
              {v.triage ? 'Triage options' : v.ladder ? 'GTC sell ladder' : 'Lots'} {expanded ? '▴' : '▾'}
            </button>
          )}
          {onResearch && (
            <button type="button" onClick={onResearch} className="btn-ghost min-h-[40px] border border-ink-700 px-3 text-[13px]">
              Research
            </button>
          )}
          <button type="button" onClick={onEdit} className="btn-ghost min-h-[40px] border border-ink-700 px-4 text-[13px]">
            Edit
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-ink-700/70 bg-ink-900/40 p-4">
          {v.triage ? <TriagePanel v={v} /> : v.ladder ? <LadderPanel v={v} /> : <NoLadderNote v={v} />}
          <LotList v={v} />
        </div>
      )}
    </article>
  );
}

/** Taxable only: how much is long-term, and when the next lot gets there. */
function TaxClockLine({ v }: { v: PositionView }) {
  const c = taxClock(v.p);
  if (!c) return null;
  const all = c.longShare >= 0.999;
  return (
    <p className="mt-2.5 text-[12px] leading-snug text-paper-400">
      <span className="font-semibold text-paper-300">Tax clock · </span>
      {all
        ? 'all long-term ✓'
        : `${Math.round(c.longShare * 100)}% long-term${c.nextLongTerm && c.daysToNext != null ? ` · next lot on ${shortDate(c.nextLongTerm)} (${c.daysToNext} ${c.daysToNext === 1 ? 'day' : 'days'})` : ''}`}
    </p>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-paper-500">{label}</dt>
      <dd className="truncate font-semibold tabular-nums text-paper-50">{value}</dd>
      {hint && <dd className="truncate text-[11px] text-paper-500">{hint}</dd>}
    </div>
  );
}

function NoLadderNote({ v }: { v: PositionView }) {
  const text =
    v.p.pie === 'core'
      ? 'Core index funds don’t get sell ladders — the 90/10 drift band handles rebalancing.'
      : v.isAnchor
        ? 'Core anchor — held for the long run, no sell ladder.'
        : !v.lots.costKnown && RESTRUCTURE.ladderRoles.includes(v.p.role)
          ? 'Add your average cost (Edit → lots) and the sell ladder appears: 2× (recovers your stake), 3× and 4×.'
          : 'Legacy hold — no sell ladder. Retag it as turnaround or AI growth to get one.';
  return <p className="text-[12.5px] leading-snug text-paper-400">{text}</p>;
}

function LadderPanel({ v }: { v: PositionView }) {
  const rungs = v.ladder ?? [];
  const fractional = v.p.pie !== 'crypto' && v.lots.shares % 1 > 1e-6;
  return (
    <div>
      <h4 className="text-[13.5px] font-bold text-paper-50">Set-and-forget GTC limit sells</h4>
      <p className="mt-0.5 text-[12px] leading-snug text-paper-400">
        From your blended cost of {formatPrice(v.lots.avgCost)}. Rung 1 recovers your whole stake — after it fills, the rest is house money.
      </p>
      <ol className="mt-3 space-y-2">
        {rungs.map((r) => (
          <li key={r.index} className={`rounded-2xl border px-3 py-2.5 ${r.reached ? 'border-sage-600 bg-sage-900/40' : 'border-ink-700 bg-ink-850'}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold text-paper-50">
                Rung {r.index + 1} · {r.mult}× · sell {Math.round(r.frac * 100)}%
              </span>
              <span className="text-[13px] font-bold tabular-nums text-paper-50">{formatPrice(r.limitPrice)}</span>
            </div>
            <div className="mt-0.5 text-[12px] tabular-nums text-paper-400">
              {r.qty > 0 ? `${formatQty(r.qty)} ${qtyWord(r.qty, v.p.pie === 'crypto')} ≈ ${formatMoney(r.proceeds)}` : 'Too few whole shares for this rung'}
              {' · '}
              {r.reached ? 'price is already here' : `+${Math.round(r.distance * 100)}% away`}
              {r.index === 0 && ' · unlocks House Money'}
            </div>
            {r.qty > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <CopyButton text={r.orderText} />
                <button
                  type="button"
                  onClick={() => togglePlaced(v.p.id, r.index)}
                  aria-pressed={r.placed}
                  className={`chip min-h-[36px] ${r.placed ? 'border-sage-500 bg-sage-900 text-sage-100' : 'border-ink-600 bg-ink-800 text-paper-300'}`}
                >
                  {r.placed ? '✓ Placed at broker' : 'Mark as placed'}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {fractional && <p className="mt-2 text-[11.5px] text-paper-500">Fractional shares are left out — most brokers don’t take fractional GTC limit orders.</p>}
    </div>
  );
}

const OPTIONS = [
  { key: 'harvest', label: 'Harvest' },
  { key: 'bounce', label: 'Bounce exit' },
  { key: 'dca', label: 'Capped DCA' },
] as const;

function TriagePanel({ v }: { v: PositionView }) {
  const t = v.triage!;
  const [opt, setOpt] = useState<(typeof OPTIONS)[number]['key']>('harvest');
  const [roll, setRoll] = useState<string | null>(t.harvest.rollInto[0]?.symbol ?? null);
  const pick = t.harvest.rollInto.find((x) => x.symbol === roll);
  const box = (key: keyof Conviction, label: string) => (
    <label className="flex min-h-[44px] items-center gap-3 rounded-2xl border border-ink-700 bg-ink-850 px-3 text-[13px] text-paper-100">
      <input
        type="checkbox"
        checked={t.dca.checks[key]}
        onChange={(e) => setConviction(v.p.id, { [key]: e.target.checked })}
        className="h-5 w-5 accent-[#cdb976]"
      />
      {label}
    </label>
  );

  return (
    <div>
      <h4 className="text-[13.5px] font-bold text-paper-50">Restructuring decision</h4>
      <p className="mt-0.5 text-[12px] leading-snug text-paper-400">Flagged: {t.reasons.join(' · ')}. Pick one path — no rush.</p>
      <div className="seg mt-3" role="group" aria-label="Restructuring option">
        {OPTIONS.map((o) => (
          <button key={o.key} type="button" aria-pressed={opt === o.key} onClick={() => setOpt(o.key)} className="!text-[12.5px]">
            {o.label}
          </button>
        ))}
      </div>

      {opt === 'harvest' && (
        <div className="mt-3 space-y-2 text-[12.5px] leading-snug text-paper-200">
          <p className="font-semibold text-paper-50">1 · Tax-loss harvest &amp; consolidate</p>
          <dl className="grid grid-cols-3 gap-2">
            <Stat label="Capital loss" value={formatMoney(t.harvest.loss)} />
            <Stat label="≈ tax value" value={t.harvest.eligible ? formatMoney(t.harvest.taxValue) : '—'} hint={t.harvest.eligible ? 'at your short-term rate' : undefined} />
            <Stat label="vs income" value={t.harvest.eligible ? formatMoney(t.harvest.ordinaryOffset) : '—'} hint="max $3,000/yr" />
          </dl>
          <p className="text-paper-400">{t.harvest.note}</p>
          <p>
            Salvage ≈ <span className="font-semibold text-paper-50">{formatMoney(t.harvest.salvage)}</span>
            {t.harvest.rollInto.length ? ' — roll it into:' : '.'}
          </p>
          {t.harvest.rollInto.length > 0 && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {t.harvest.rollInto.map((x) => (
                  <button
                    key={x.symbol}
                    type="button"
                    onClick={() => setRoll(x.symbol)}
                    aria-pressed={roll === x.symbol}
                    className={`chip min-h-[36px] ${roll === x.symbol ? 'border-frost-400 bg-frost-900 text-frost-100' : 'border-ink-600 bg-ink-800 text-paper-200'}`}
                  >
                    {x.symbol}
                  </button>
                ))}
              </div>
              {pick && (
                <p className="text-paper-300">
                  ≈ <span className="font-semibold tabular-nums text-paper-50">{formatQty(pick.qty)}</span> {pick.symbol} at {formatPrice(pick.price)}
                  {pick.symbol === 'SCHG' ? ' (whole shares)' : ''}.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {opt === 'bounce' && (
        <div className="mt-3 space-y-2 text-[12.5px] leading-snug text-paper-200">
          <p className="font-semibold text-paper-50">2 · Relief-bounce exit ladder</p>
          <p className="text-paper-400">A GTC limit sell that exits automatically on a bounce instead of round-tripping again.</p>
          {t.bounce.map((b) => (
            <div key={b.mult} className="rounded-2xl border border-ink-700 bg-ink-850 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-paper-50">{b.mult === 1 ? 'Break-even (1.0×)' : `${b.mult}× cost`}</span>
                <span className="font-bold tabular-nums text-paper-50">{formatPrice(b.limitPrice)}</span>
              </div>
              <div className="mt-0.5 tabular-nums text-paper-400">
                sell {formatQty(b.qty)} · needs a {b.bounce <= 0 ? '0' : `+${Math.round(b.bounce * 100)}`}% bounce
              </div>
              <div className="mt-2">
                <CopyButton text={b.orderText} />
              </div>
            </div>
          ))}
        </div>
      )}

      {opt === 'dca' && (
        <div className="mt-3 space-y-2 text-[12.5px] leading-snug text-paper-200">
          <p className="font-semibold text-paper-50">3 · Thesis-intact capped DCA</p>
          {box('growing', 'Revenue / usage is growing')}
          {box('balanceSheet', 'Healthy balance sheet / tokenomics')}
          {box('catalyst', 'A clear catalyst ahead')}
          <p className={t.dca.blocked ? 'text-honey-100' : t.dca.unlocked ? 'text-sage-100' : 'text-paper-400'}>{t.dca.reason}</p>
          {t.dca.suggested != null && t.dca.suggested > 0 && (
            <p className="text-paper-300">
              Suggested next tranche: <span className="font-semibold text-paper-50">{formatMoney(t.dca.suggested)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function LotList({ v }: { v: PositionView }) {
  if (!v.p.tranches.length) return null;
  const lots = [...v.p.tranches].sort((a, b) => (a.date || '0').localeCompare(b.date || '0'));
  return (
    <div className="mt-4">
      <div className="label mb-1.5">Lots</div>
      <ul className="divide-y divide-ink-700/60 text-[12px] tabular-nums">
        {lots.map((t) => (
          <li key={t.id} className="flex justify-between gap-2 py-1.5 text-paper-300">
            <span>
              <span className={t.side === 'SELL' ? 'font-semibold text-honey-200' : 'font-semibold text-paper-100'}>{t.side === 'SELL' ? 'Sell' : 'Buy'}</span>{' '}
              {t.date ? `${shortDate(t.date)} ${t.date.slice(0, 4)}` : 'date ?'}
            </span>
            <span>
              {t.price != null ? `${formatQty(t.shares)} × ${formatPrice(t.price)} = ${formatMoney(t.shares * t.price)}` : `${formatQty(t.shares)} · cost not entered`}
            </span>
          </li>
        ))}
      </ul>
      {v.lots.realized !== 0 && <p className="mt-1.5 text-[11.5px] text-paper-500">Realised so far: {formatMoney(v.lots.realized)}</p>}
    </div>
  );
}
