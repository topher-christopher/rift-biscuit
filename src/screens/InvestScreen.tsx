import { useEffect, useMemo, useState } from 'react';
import { discountText } from '../components/AssetCard';
import { BadgePill, TIER, TierGlyph } from '../components/BadgePill';
import { FitChip } from '../components/BuffettLens';
import { DonenessGauge } from '../components/DonenessGauge';
import { useAppModel } from '../hooks/useAppModel';
import { copyText } from '../lib/clipboard';
import { formatPct, formatPrice } from '../lib/format';
import { readLocal, writeLocal } from '../lib/storage';
import {
  cashPlanText,
  closestToEntry,
  comparePlays,
  GOAL_TEXT,
  NOTHING_ON_SALE,
  rankPlays,
  splitCash,
  type Goal,
  type PlayCandidate,
} from '../services/bestPlays';
import { MOAT_LABEL } from '../services/buffett';
import { needsAttention } from '../services/profitPlan';
import type { AssetMeta } from '../types';

const QUICK = [50, 250, 500, 1000, 5000];
const GOALS: Goal[] = ['best', 'add', 'new'];
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

function initialGoal(): Goal {
  const g = readLocal<string>('goal')?.value;
  return GOALS.includes(g as Goal) ? (g as Goal) : 'best';
}

/**
 * Tab 1 — Invest: the one-stop answer to "I want to invest — what's the best play right now?"
 * Personal: it re-ranks the quality list with your bags, Buffett fit and recent adds. Choose a
 * goal (best overall / add to my bags / something new), optionally split any amount, or compare
 * two plays. Nothing typed here is ever saved.
 */
export function InvestScreen({
  onOpen,
  compareSeed,
  onHolds,
}: {
  onOpen: (symbol: string) => void;
  compareSeed: { symbol: string; n: number } | null;
  onHolds: () => void;
}) {
  const { candidates, metas, holdBySymbol, evaluations, profitPlans } = useAppModel();
  const [goal, setGoalState] = useState<Goal>(initialGoal);
  const [raw, setRaw] = useState('');
  const [copied, setCopied] = useState(false);
  const amount = Math.floor(Number(raw.replace(/[^0-9.]/g, '')) || 0);
  const setGoal = (g: Goal) => {
    setGoalState(g);
    writeLocal('goal', g);
  };

  const pool = useMemo(() => {
    const list: PlayCandidate[] = [];
    for (const m of metas) {
      const c = candidates[m.symbol];
      if (c && (holdBySymbol[m.symbol] || m.inDiscovery)) list.push(c);
    }
    return list;
  }, [metas, candidates, holdBySymbol]);

  const ranked = useMemo(() => rankPlays(pool, goal), [pool, goal]);
  const top = ranked[0];
  const runners = ranked.slice(1, 5);
  const closest = useMemo(() => (top ? [] : closestToEntry(pool, evaluations, goal)), [top, pool, evaluations, goal]);
  const ownedBags = pool.filter((c) => c.bag === 'SMALL_BAG' || c.bag === 'FAT_BAG').length;
  const plan = useMemo(() => splitCash(amount, pool, { goal }), [amount, pool, goal]);
  const trimCount = Object.values(profitPlans).filter((p) => needsAttention(p.status)).length;

  async function copy() {
    await copyText(cashPlanText(plan));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const topEv = top ? evaluations[top.c.symbol] : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[24px] font-bold tracking-tight text-paper-50">Invest</h2>
        <p className="mt-0.5 text-[13.5px] text-paper-400">Your best plays right now — from what you own, watch and could own.</p>
      </div>

      <div>
        <div className="seg" role="group" aria-label="What are you looking for?">
          {GOALS.map((g) => (
            <button key={g} type="button" aria-pressed={goal === g} onClick={() => setGoal(g)} className="!text-[13px]">
              {GOAL_TEXT[g].label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-paper-500">{GOAL_TEXT[goal].hint}</p>
      </div>

      {trimCount > 0 && (
        <button
          type="button"
          onClick={onHolds}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-honey-800 bg-honey-900/40 px-3.5 py-2.5 text-left active:bg-honey-900/70"
        >
          <span className="text-[13px] leading-snug text-honey-100">
            <span className="font-semibold">Profit watch · </span>
            {trimCount === 1 ? '1 hold is' : `${trimCount} holds are`} in the trim zone
          </span>
          <span className="text-honey-300" aria-hidden="true">
            →
          </span>
        </button>
      )}

      {/* ---- best play ---- */}
      {top && topEv ? (
        <section className="card rise-in relative overflow-hidden p-4" aria-label="Best play right now">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{ background: `radial-gradient(110% 70% at 100% 0%, ${TIER[top.c.badge].hex}1f, transparent 60%)` }}
          />
          <div className="relative">
            <div className="label">Best play right now</div>
            <button type="button" onClick={() => onOpen(top.c.symbol)} className="mt-2 block w-full text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[30px] font-bold leading-none text-paper-50">{top.c.symbol}</span>
                    <span className="truncate text-[13.5px] text-paper-400">{top.c.name}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <BadgePill badge={top.c.badge} dream={top.c.badgeSource === 'dream'} />
                    <FitChip verdict={top.c.fit} />
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[19px] font-semibold tabular-nums text-paper-50">{formatPrice(topEv.price)}</div>
                  <div className={`text-[12.5px] font-medium ${TIER[top.c.badge].text}`}>{discountText(topEv)}</div>
                </div>
              </div>
              <div className="mt-3.5">
                <DonenessGauge doneness={topEv.doneness} badge={topEv.badge} />
              </div>
              <p className="mt-3 text-[14.5px] leading-snug text-paper-100">{topEv.explanations.priceVerdictPlainEnglish}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {top.reasons.map((r) => (
                  <span key={r} className="rounded-full border border-ink-600 bg-ink-800/80 px-2.5 py-1 text-[12px] text-paper-200">
                    {r}
                  </span>
                ))}
                <span className="rounded-full border border-ink-600 bg-ink-800/80 px-2.5 py-1 text-[12px] text-paper-200">
                  {MOAT_LABEL[top.c.moat]} moat · quality {top.c.qualityScore}
                </span>
              </div>
              <div className="mt-3.5 text-[13px] font-semibold text-frost-200">See the full case →</div>
            </button>
          </div>
        </section>
      ) : goal === 'add' && ownedBags === 0 ? (
        <section className="card p-5 text-center">
          <p className="text-[15px] font-semibold text-paper-100">No bags yet.</p>
          <p className="mt-1 text-[13.5px] leading-snug text-paper-400">
            Mark what you own as a small or fat bag in My Holds, and this shows which of them is the best add today.
          </p>
          <button type="button" onClick={onHolds} className="btn-quiet mt-3">
            Go to My Holds
          </button>
        </section>
      ) : (
        <section className="card p-5">
          <p className="text-center text-[15px] font-semibold text-paper-100">No biscuits today.</p>
          <p className="mt-1 text-center text-[13.5px] leading-snug text-paper-400">{NOTHING_ON_SALE}</p>
          {closest.length > 0 && (
            <>
              <div className="label mt-4 mb-1.5">Closest to an entry</div>
              <ul className="divide-y divide-ink-700/70">
                {closest.map((c) => (
                  <li key={c.symbol}>
                    <button type="button" onClick={() => onOpen(c.symbol)} className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left">
                      <span className="text-[15px] font-bold text-paper-50">{c.symbol}</span>
                      <span className="text-right text-[12.5px] text-paper-400">
                        Warm below <span className="font-semibold tabular-nums text-paper-200">{formatPrice(c.price)}</span> ·{' '}
                        {formatPct(-c.dropNeeded * 100, 0)} away
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {runners.length > 0 && (
        <section aria-label="Also worth a look">
          <h3 className="label mb-2 px-1">Also worth a look</h3>
          <div className="card divide-y divide-ink-700/70 overflow-hidden">
            {runners.map(({ c, reasons }, i) => {
              const ev = evaluations[c.symbol];
              return (
                <button
                  key={c.symbol}
                  type="button"
                  onClick={() => onOpen(c.symbol)}
                  className="rise-in flex w-full items-center gap-3 px-4 py-3 text-left active:bg-ink-800/60"
                  style={{ ['--i' as string]: i + 1 }}
                >
                  <TierGlyph badge={c.badge} className="h-3.5 w-3.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="text-[15.5px] font-bold text-paper-50">{c.symbol}</span>
                      <span className={`text-[12px] font-medium ${TIER[c.badge].text}`}>{ev ? discountText(ev) : ''}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-paper-400">{reasons.slice(1).join(' · ')}</span>
                  </span>
                  <span className="text-paper-500" aria-hidden="true">
                    ›
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ---- split any amount ---- */}
      <section className="card p-4" aria-label="Split an amount">
        <h3 className="text-[17px] font-bold text-paper-50">Split an amount</h3>
        <p className="mt-0.5 text-[13px] text-paper-400">Investing a set amount? See how it could spread across today’s best plays.</p>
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
            aria-label="Amount to invest, in dollars"
          />
        </div>
        <div className="mt-2.5 flex gap-1.5">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setRaw(String(q))}
              className={`chip min-h-[40px] flex-1 justify-center px-0 ${
                amount === q ? 'border-frost-400 bg-frost-900 text-frost-100' : 'border-ink-600 bg-ink-800 text-paper-200'
              }`}
            >
              ${q >= 1000 ? `${q / 1000}k` : q}
            </button>
          ))}
        </div>

        {amount > 0 && (
          <div className="mt-4">
            {plan.message ? (
              <p className="rounded-2xl border border-ink-700 bg-ink-850 px-3.5 py-3 text-[13.5px] leading-snug text-paper-300">{plan.message}</p>
            ) : (
              <div className="divide-y divide-ink-700/70 overflow-hidden rounded-2xl border border-ink-700">
                {plan.lines.map((l, i) => (
                  <button
                    key={l.symbol}
                    type="button"
                    onClick={() => onOpen(l.symbol)}
                    className="rise-in block w-full px-3.5 py-3 text-left active:bg-ink-800/60"
                    style={{ ['--i' as string]: i }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-[16px] font-bold text-paper-50">{l.symbol}</span>
                        <BadgePill badge={l.badge} />
                      </div>
                      <span className="text-[19px] font-bold tabular-nums text-paper-50">{money(l.amount)}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-700/70">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(4, l.share * 100)}%`, backgroundColor: TIER[l.badge].hex }} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[12px] text-paper-400">
                      <span className="font-semibold tabular-nums text-paper-300">{Math.round(l.share * 100)}%</span>
                      {l.reasons.map((r) => (
                        <span key={r}>· {r}</span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {plan.skipped.some((s) => s.reason === 'fat-bag') && (
              <p className="mt-2 px-1 text-[12px] leading-snug text-paper-500">
                Skipped as fat bags: {plan.skipped.filter((s) => s.reason === 'fat-bag').map((s) => s.symbol).join(', ')}.
              </p>
            )}
            {plan.lines.length > 0 && (
              <button type="button" onClick={copy} className="btn-primary mt-3 w-full">
                {copied ? '✓ Copied to clipboard' : 'Copy the plan'}
              </button>
            )}
          </div>
        )}
        <p className="mt-2.5 text-center text-[11.5px] leading-snug text-paper-500">
          Weighted by entry depth, Buffett fit, quality and your bags. Ideas, not orders — the amount is never saved.
        </p>
      </section>

      <CompareSection amount={amount} onOpen={onOpen} seed={compareSeed} defaults={ranked.map((r) => r.c.symbol)} />
    </div>
  );
}

function PlaySelect({
  value,
  onChange,
  label,
  groups,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  groups: Array<{ label: string; items: AssetMeta[] }>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="field min-h-[48px] appearance-none bg-ink-900 py-2 text-center text-[17px] font-bold"
    >
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map((m) => (
              <option key={m.symbol} value={m.symbol}>
                {m.symbol}
              </option>
            ))}
          </optgroup>
        ))}
    </select>
  );
}

function CompareSection({
  amount,
  onOpen,
  seed,
  defaults,
}: {
  amount: number;
  onOpen: (symbol: string) => void;
  seed: { symbol: string; n: number } | null;
  defaults: string[];
}) {
  const { candidates, metas, holdBySymbol } = useAppModel();
  const groups = useMemo(() => {
    const avail = metas.filter((m) => candidates[m.symbol]);
    const bags = avail.filter((m) => holdBySymbol[m.symbol] && holdBySymbol[m.symbol].bag !== 'WATCHLIST');
    const watch = avail.filter((m) => holdBySymbol[m.symbol]?.bag === 'WATCHLIST');
    const list = avail.filter((m) => !holdBySymbol[m.symbol] && m.inDiscovery);
    return [
      { label: 'My bags', items: bags },
      { label: 'Watchlist', items: watch },
      { label: 'Quality list', items: list },
    ];
  }, [metas, candidates, holdBySymbol]);
  const all = groups.flatMap((g) => g.items);

  const pickDefault = (exclude?: string) =>
    defaults.find((s) => s !== exclude && candidates[s]) ?? all.find((m) => m.symbol !== exclude)?.symbol ?? '';
  const [pickA, setPickA] = useState<string>(seed?.symbol ?? '');
  const [pickB, setPickB] = useState<string>('');
  useEffect(() => {
    if (seed) setPickA(seed.symbol);
  }, [seed?.n]);

  // Derive valid picks every render: data may arrive after mount, and a saved pick may vanish.
  const a = candidates[pickA] ? pickA : pickDefault();
  const b = candidates[pickB] && pickB !== a ? pickB : pickDefault(a);
  // Choosing the other side's play swaps them instead of comparing a play with itself.
  const chooseA = (v: string) => {
    if (v === b) setPickB(a);
    setPickA(v);
  };
  const chooseB = (v: string) => {
    if (v === a) setPickA(b);
    setPickB(v);
  };

  const ca = candidates[a];
  const cb = candidates[b];
  const result = ca && cb && a !== b ? comparePlays(ca, cb) : null;

  return (
    <section id="compare" className="card scroll-mt-40 p-4" aria-label="Compare two plays">
      <h3 className="text-[17px] font-bold text-paper-50">Compare two plays</h3>
      <p className="mt-0.5 text-[13px] text-paper-400">Torn between two? See them side by side, with a suggested split.</p>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <PlaySelect value={a} onChange={chooseA} label="First play" groups={groups} />
        <button
          type="button"
          onClick={() => {
            setPickA(b);
            setPickB(a);
          }}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-ink-600 text-paper-300 active:bg-ink-800"
          aria-label="Swap the two plays"
        >
          ⇄
        </button>
        <PlaySelect value={b} onChange={chooseB} label="Second play" groups={groups} />
      </div>

      {(!a || a === b) && <p className="mt-3 text-[13px] text-paper-400">Add a second name to compare.</p>}

      {result && ca && cb && (
        <div className="mt-4 space-y-4">
          <p className="rounded-2xl border border-frost-800 bg-frost-900/40 px-3.5 py-3 text-[14px] leading-snug text-paper-50">{result.verdict}</p>

          <ul className="space-y-1.5" aria-label="Ways to split it">
            {result.options.map((o) => {
              const suggested = result.shareA != null && Math.abs(o.shareA - result.shareA) < 0.001;
              const pctA = Math.round(o.shareA * 100);
              const amtA = amount > 0 ? Math.round(amount * o.shareA) : null;
              const partA = amtA != null ? money(amtA) : `${pctA}%`;
              const partB = amtA != null ? money(amount - amtA) : `${100 - pctA}%`;
              return (
                <li
                  key={o.key}
                  className={`flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border px-3.5 py-2 ${
                    suggested ? 'border-frost-400 bg-frost-900/50' : 'border-ink-600 bg-ink-800/60'
                  }`}
                >
                  <span className={`flex shrink-0 flex-col items-start gap-0.5 text-[13px] font-semibold ${suggested ? 'text-frost-100' : 'text-paper-300'}`}>
                    <span className="whitespace-nowrap">{o.label}</span>
                    {suggested && (
                      <span className="rounded-full bg-frost-200 px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-ink-950">suggested</span>
                    )}
                  </span>
                  {amtA != null && (
                    <span className="flex flex-wrap justify-end gap-x-1 text-right text-[13px] tabular-nums text-paper-100">
                      {o.shareA > 0 && (
                        <span className="whitespace-nowrap">
                          {partA} {ca.symbol}
                        </span>
                      )}
                      {o.shareA > 0 && o.shareA < 1 && <span className="text-paper-500">+</span>}
                      {o.shareA < 1 && (
                        <span className="whitespace-nowrap">
                          {partB} {cb.symbol}
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-paper-400">
                <th className="py-1.5 text-left font-medium"> </th>
                <th className="py-1.5 text-right">
                  <button type="button" onClick={() => onOpen(ca.symbol)} className="font-bold text-paper-50 underline-offset-2 active:underline">
                    {ca.symbol}
                  </button>
                </th>
                <th className="py-1.5 text-right">
                  <button type="button" onClick={() => onOpen(cb.symbol)} className="font-bold text-paper-50 underline-offset-2 active:underline">
                    {cb.symbol}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/70">
              {result.rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2 text-paper-400">{r.label}</td>
                  <td className={`py-2 text-right tabular-nums ${r.better === 'a' ? 'font-semibold text-paper-50' : 'text-paper-300'}`}>
                    {r.better === 'a' && <span className="mr-1 text-frost-300">✓</span>}
                    {r.a}
                  </td>
                  <td className={`py-2 text-right tabular-nums ${r.better === 'b' ? 'font-semibold text-paper-50' : 'text-paper-300'}`}>
                    {r.better === 'b' && <span className="mr-1 text-frost-300">✓</span>}
                    {r.b}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11.5px] leading-snug text-paper-500">
            Same rules as your best plays: deeper discount, a better Buffett fit, a stronger business and a bag you’re still building all
            earn a bigger slice.{amount > 0 ? '' : ' Type an amount above to see dollars.'}
          </p>
        </div>
      )}
    </section>
  );
}
