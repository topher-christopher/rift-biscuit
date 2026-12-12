// "Got spare cash? Where does it work best?" — M1-style dynamic allocation with a value tilt.
//
// 1. Split the cash across the three pies the M1 way: every pie's target is applied to the
//    portfolio AFTER the deposit, and the cash fills the gaps in proportion to how underweight
//    each pie is. (Core Catch-Up falls out of this: an underweight core takes the cash.)
// 2. Inside Pie 1: fill the most underweight 45 / 45 / 10 bucket first — whole SCHG, VT and SCHO
//    shares — and sweep leftover Roth cash into SWPPX.
// 3. Inside Pies 2 and 3: each buyable slice's target is tilted by its entry multiplier from the
//    Buffett valuation engine (Golden 2 · Warm 1 · Still Baking 0 · no read yet 0.6) and
//    re-normalised, so the best-priced names get a bigger share of new money even when the pie is
//    balanced; then the most underweight-on-that-basis slice fills first. Caps, falling knives
//    (unless you've unlocked a capped DCA) and still-baking prices are skipped.
//    Whole shares unless your broker allows fractional — and a cheap stock never wins just because
//    it's the only one that fits: below half the best priority it waits, and you "save toward" it.
// 4. Whatever a risk pie can't use well rolls into the core; whatever's left stays as cash.
//
// Pure and deterministic. Thresholds live in PLANNER and are documented in CLAUDE.md → Pies.
import { formatMoney, formatQty, qtyWord } from '../lib/format';
import type { Badge } from '../types';
import type { Account, CoreBucket, PieId } from '../types/portfolio';
import { BUCKET_LABEL, bucketOf, isFlagged, PIE_LABEL, roomToCap, type PortfolioReport, type PositionView } from './restructureEngine';

export const PLANNER = {
  entryMult: { GOLDEN_BISCUIT: 2, WARM_BISCUIT: 1, STILL_BAKING: 0 } as Record<Badge, number>,
  /** No valuation yet (e.g. demo mode, or an index fund in a risk pie) */
  noReadMult: 0.6,
  /** A cheaper candidate only fills in if its priority is at least this share of the best one */
  fallbackRatio: 0.5,
  minDollar: 1,
  maxSteps: 6000,
} as const;

/** What the valuation engine says about a ticker's price today. */
export interface EntryRead {
  badge: Badge;
  entryStrength: number;
  discountPct: number | null;
  /** e.g. "Golden · 24% below fair" */
  label: string;
  /** Price at which it turns Warm (fine for routine adds) */
  warmPrice: number | null;
  /** Price at which it turns Golden */
  goldenPrice: number | null;
}

export type PlanMode = 'guardrails' | 'core' | 'risk';

export interface PlanLine {
  positionId: string;
  symbol: string;
  pie: PieId;
  account: Account;
  /** shares / coins (whole for stocks and ETFs unless fractional) */
  qty: number;
  amount: number;
  price: number;
  whole: boolean;
  watch: boolean;
  reasons: string[];
}

export interface CashPlan {
  amount: number;
  lines: PlanLine[];
  /** Cash not put to work (too small for a whole share of anything worth buying) */
  leftover: number;
  byAccount: Partial<Record<Account, number>>;
  pieSplit: Record<PieId, number>;
  /** "Saving toward …" when the best buy is a whole share you can't afford yet */
  savingToward: { symbol: string; price: number } | null;
  notes: string[];
}

export interface PlanOptions {
  mode?: PlanMode;
  entries?: Record<string, EntryRead | null | undefined>;
  fractionalStocks?: boolean;
  /** Only buy inside these accounts (e.g. to reinvest a trim's proceeds where they landed) */
  accounts?: Account[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const cents = (n: number) => Math.round(n * 100) / 100;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** M1 dynamic split: fill gaps to post-deposit targets in proportion to how underweight each slice is. */
export function m1Split<K extends string>(values: Record<K, number>, targets: Record<K, number>, cash: number): Record<K, number> {
  const keys = Object.keys(values) as K[];
  const after = sum(keys.map((k) => values[k])) + cash;
  const gaps = keys.map((k) => Math.max(0, targets[k] * after - values[k]));
  const total = sum(gaps);
  const out = {} as Record<K, number>;
  const tSum = sum(keys.map((k) => targets[k])) || 1;
  keys.forEach((k, i) => {
    out[k] = total > 0 ? (cash * gaps[i]) / total : (cash * targets[k]) / tSum;
  });
  return out;
}

interface Candidate {
  view: PositionView;
  price: number;
  whole: boolean;
  /** dollars it can still take before reaching target (and caps) */
  deficit: number;
  mult: number;
  bought: number;
  reasons: string[];
}

const allowed = (account: Account, accounts?: Account[]) => !accounts || accounts.includes(account);

export function planCash(r: PortfolioReport, rawAmount: number, opts: PlanOptions = {}): CashPlan {
  const { mode = 'guardrails', entries = {}, fractionalStocks = false, accounts } = opts;
  const amount = Math.max(0, Math.floor(rawAmount * 100) / 100);
  const notes: string[] = [];
  const bought = new Map<string, { view: PositionView; qty: number; amount: number; price: number; whole: boolean; reasons: string[] }>();
  const saving: { value: CashPlan['savingToward'] } = { value: null };
  const onSaving = (s: { symbol: string; price: number }) => {
    if (!saving.value) saving.value = s;
  };
  const empty: CashPlan = { amount, lines: [], leftover: amount, byAccount: {}, pieSplit: { core: 0, stocks: 0, crypto: 0 }, savingToward: null, notes };
  if (amount < PLANNER.minDollar) return empty;

  const buy = (view: PositionView, qty: number, dollars: number, whole: boolean, reasons: string[]) => {
    const prev = bought.get(view.p.id);
    if (prev) {
      prev.qty += qty;
      prev.amount += dollars;
    } else bought.set(view.p.id, { view, qty, amount: dollars, price: view.price, whole, reasons });
  };

  // ---------------- 1. split across pies ----------------
  const pies = r.pies;
  const has = (pie: PieId) => r.views.some((v) => v.p.pie === pie && v.price > 0 && allowed(v.p.account, accounts));
  let split: Record<PieId, number>;
  if (mode === 'core') split = { core: amount, stocks: 0, crypto: 0 };
  else if (mode === 'risk') {
    const s = m1Split({ stocks: pies.stocks.value, crypto: pies.crypto.value }, { stocks: pies.stocks.target, crypto: pies.crypto.target }, amount);
    split = { core: 0, ...s };
  } else split = m1Split({ core: pies.core.value, stocks: pies.stocks.value, crypto: pies.crypto.value }, { core: pies.core.target, stocks: pies.stocks.target, crypto: pies.crypto.target }, amount);
  // A pie with nothing you can buy (in the allowed accounts) hands its share on.
  for (const pie of ['stocks', 'crypto', 'core'] as PieId[]) {
    if (split[pie] > 0 && !has(pie)) {
      const to = (['core', 'stocks', 'crypto'] as PieId[]).find((p) => p !== pie && has(p) && (mode !== 'core' || p === 'core') && (mode !== 'risk' || p !== 'core'));
      if (to) split[to] += split[pie];
      split[pie] = 0;
    }
  }
  const pieSplit = { ...split };
  if (r.catchUp && mode === 'guardrails' && split.core > 0) notes.push('Core Catch-Up is on, so most new money fills the core first.');
  if (r.catchUp && mode === 'risk') notes.push('Heads up: Core Catch-Up is on — this skips the core on purpose.');

  // ---------------- 2/3. risk pies ----------------
  let carry = 0;
  for (const pie of ['stocks', 'crypto'] as PieId[]) {
    const budget = split[pie];
    if (budget <= 0) continue;
    const left = fillRiskPie(r, pie, budget, { entries, fractionalStocks, accounts, buy, onSaving });
    carry += left;
  }
  if (carry >= PLANNER.minDollar && mode === 'guardrails' && has('core')) {
    notes.push(`${formatMoney(carry)} had no good stock or crypto entry right now, so it goes to the core.`);
    split.core += carry;
    carry = 0;
  }

  // ---------------- 2. core ----------------
  let leftover = carry;
  if (split.core > 0) leftover += fillCore(r, split.core, { accounts, buy, onSaving });

  // ---------------- output ----------------
  const lines: PlanLine[] = [...bought.values()]
    .filter((b) => b.amount >= 0.01)
    .map((b) => ({
      positionId: b.view.p.id,
      symbol: b.view.p.symbol,
      pie: b.view.p.pie,
      account: b.view.p.account,
      qty: b.whole ? Math.round(b.qty) : Math.round(b.qty * 1e6) / 1e6,
      amount: cents(b.amount),
      price: b.price,
      whole: b.whole,
      watch: b.view.watch,
      reasons: b.reasons,
    }))
    .sort((a, b) => b.amount - a.amount);
  const byAccount: CashPlan['byAccount'] = {};
  for (const l of lines) byAccount[l.account] = cents((byAccount[l.account] ?? 0) + l.amount);
  leftover = cents(amount - sum(lines.map((l) => l.amount)));
  const savingToward = leftover >= PLANNER.minDollar ? saving.value : null;
  if (leftover >= PLANNER.minDollar) {
    notes.push(
      savingToward
        ? `Keep ${formatMoney(leftover)} as cash — saving toward 1 share of ${savingToward.symbol} (${formatMoney(savingToward.price)}).`
        : `Keep ${formatMoney(leftover)} as cash for next time.`,
    );
  }
  return { amount, lines, leftover: Math.max(0, leftover), byAccount, pieSplit, savingToward, notes };
}

type Buy = (view: PositionView, qty: number, dollars: number, whole: boolean, reasons: string[]) => void;

function fillRiskPie(
  r: PortfolioReport,
  pie: PieId,
  budget: number,
  ctx: { entries: PlanOptions['entries']; fractionalStocks: boolean; accounts?: Account[]; buy: Buy; onSaving: (s: { symbol: string; price: number }) => void },
): number {
  const after = r.total + budget;
  const altRoomTotal = roomToCap(r.crypto.altValue, r.total, r.altCap);
  let altUsed = 0;
  // Who can take money at all?
  const eligible: Array<{ v: PositionView; read: EntryRead | null; mult: number; capRoom: number }> = [];
  for (const v of r.views) {
    if (v.p.pie !== pie || v.price <= 0 || !allowed(v.p.account, ctx.accounts)) continue;
    if (v.needsQty) continue; // you hold it but we don't know how much — can't judge its weight
    const read = ctx.entries?.[v.p.symbol] ?? null;
    const mult = read ? PLANNER.entryMult[read.badge] : PLANNER.noReadMult;
    if (mult <= 0) continue; // still baking — wait for a better price
    if (isFlagged(v) && !(v.triage?.dca.unlocked && !v.triage.dca.blocked)) continue; // triage first
    const capRoom = v.isAnchor ? Infinity : Math.max(0, r.singleCap * after - v.value);
    if (capRoom <= 0.5 || (v.targetShare ?? 0) <= 0) continue;
    eligible.push({ v, read, mult, capRoom });
  }
  // Tilt the targets by entry quality, re-normalise over who can buy, and fill toward that.
  const weight = (e: (typeof eligible)[number]) => (e.v.targetShare ?? 0) * e.mult;
  const wSum = eligible.reduce((s, e) => s + weight(e), 0);
  const base = eligible.reduce((s, e) => s + e.v.value, 0) + budget;
  const cands: Candidate[] = [];
  for (const e of eligible) {
    const { v, read, mult } = e;
    const deficit = Math.min((weight(e) / (wSum || 1)) * base - v.value, e.capRoom);
    if (deficit <= 0.5) continue;
    const whole = pie !== 'crypto' && !ctx.fractionalStocks;
    const reasons: string[] = [];
    if (read) reasons.push(read.label);
    else reasons.push('no price read yet');
    reasons.push(
      v.watch
        ? `watchlist — first buy (target ${pct(v.targetShare ?? 0)} of ${PIE_LABEL[pie].short.toLowerCase()})`
        : `${pct(v.pieWeight)} of ${PIE_LABEL[pie].short.toLowerCase()} vs ${pct(v.targetShare ?? 0)} target`,
    );
    cands.push({ view: v, price: v.price, whole, deficit, mult, bought: 0, reasons });
  }
  let remaining = budget;
  const step = Math.max(PLANNER.minDollar, budget / 25);
  for (let i = 0; i < PLANNER.maxSteps && remaining >= PLANNER.minDollar; i++) {
    const live = cands.filter((c) => c.deficit > 0.5);
    if (!live.length) break;
    const best = Math.max(...live.map((c) => c.deficit * c.mult));
    const fits = live
      .filter((c) => (c.whole ? c.price <= remaining + 1e-9 : true))
      .filter((c) => !(c.view.isAlt && altUsed >= altRoomTotal))
      .filter((c) => c.deficit * c.mult >= best * PLANNER.fallbackRatio - 1e-9)
      .sort((a, b) => b.deficit * b.mult - a.deficit * a.mult);
    const pick = fits[0];
    if (!pick) {
      const top = live.sort((a, b) => b.deficit * b.mult - a.deficit * a.mult)[0];
      if (top?.whole && top.price > remaining) ctx.onSaving({ symbol: top.view.p.symbol, price: top.price });
      break;
    }
    if (pick.whole) {
      ctx.buy(pick.view, 1, pick.price, true, pick.reasons);
      pick.deficit -= pick.price;
      remaining -= pick.price;
      if (pick.view.isAlt) altUsed += pick.price;
    } else {
      let dollars = Math.min(remaining, pick.deficit, step);
      if (pick.view.isAlt) dollars = Math.min(dollars, Math.max(0, altRoomTotal - altUsed));
      if (dollars < PLANNER.minDollar) {
        pick.deficit = 0;
        continue;
      }
      ctx.buy(pick.view, dollars / pick.price, dollars, false, pick.reasons);
      pick.deficit -= dollars;
      remaining -= dollars;
      if (pick.view.isAlt) altUsed += dollars;
    }
  }
  return remaining;
}

const CORE_PRIMARY: Record<CoreBucket, string> = { GROWTH: 'SCHG', ROTH_EQUITY: 'VT', TREASURY: 'SCHO' };

function fillCore(r: PortfolioReport, budget: number, ctx: { accounts?: Account[]; buy: Buy; onSaving: (s: { symbol: string; price: number }) => void }): number {
  const coreViews = r.views.filter((v) => v.p.pie === 'core' && v.price > 0);
  const sweep = coreViews.find((v) => v.p.symbol === 'SWPPX' && allowed(v.p.account, ctx.accounts));
  const after = r.core.total + budget;
  const buckets = r.core.buckets.map((b) => {
    const inBucket = coreViews.filter((v) => bucketOf(v.p) === b.bucket && allowed(v.p.account, ctx.accounts));
    const primary =
      inBucket.find((v) => v.p.symbol === CORE_PRIMARY[b.bucket]) ?? inBucket.filter((v) => v.p.symbol !== 'SWPPX').sort((x, y) => y.value - x.value)[0];
    return {
      bucket: b.bucket,
      primary,
      deficit: b.targetPct * after - b.value,
      reason: `${BUCKET_LABEL[b.bucket].name} ${pct(b.pct)} vs ${pct(b.targetPct)} target`,
    };
  });
  let remaining = budget;
  for (let i = 0; i < PLANNER.maxSteps && remaining >= PLANNER.minDollar; i++) {
    const live = buckets.filter((b) => b.deficit > 0.5 && (b.primary || (b.bucket === 'ROTH_EQUITY' && sweep)));
    if (!live.length) break;
    live.sort((a, b) => b.deficit - a.deficit);
    let done = false;
    for (const b of live) {
      if (b.primary && b.primary.price <= remaining + 1e-9) {
        ctx.buy(b.primary, 1, b.primary.price, true, [b.reason]);
        b.deficit -= b.primary.price;
        remaining -= b.primary.price;
        done = true;
        break;
      }
      // Roth equity can always take dollars through the SWPPX sweep
      if (b.bucket === 'ROTH_EQUITY' && sweep) {
        const dollars = Math.min(remaining, b.deficit);
        ctx.buy(sweep, dollars / sweep.price, dollars, false, [b.reason, 'spare Roth cash sweeps into SWPPX']);
        b.deficit -= dollars;
        remaining -= dollars;
        done = true;
        break;
      }
      // Most underweight bucket can't be afforded yet: only fall through if the next is close
      const next = live.find((x) => x !== b);
      if (!next || next.deficit < b.deficit * PLANNER.fallbackRatio) {
        if (b.primary) ctx.onSaving({ symbol: b.primary.p.symbol, price: b.primary.price });
        break;
      }
    }
    if (!done) break;
  }
  // Anything left in the Roth sweeps into SWPPX, even past target — cash shouldn't sit idle in an IRA.
  if (remaining >= PLANNER.minDollar && sweep && budget > 0) {
    ctx.buy(sweep, remaining / sweep.price, remaining, false, ['spare Roth cash sweeps into SWPPX']);
    remaining = 0;
  }
  return remaining;
}

const ACCOUNT_WORD: Record<Account, string> = { TAXABLE: 'Taxable', ROTH: 'Roth IRA', CRYPTO: 'Crypto' };

/** A plain-text plan for your notes app. */
export function planText(plan: CashPlan, now = new Date()): string {
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  if (!plan.lines.length) return `Risk It for the Biscuit · ${formatMoney(plan.amount)} · ${date}\n${plan.notes.join(' ') || 'Nothing worth buying right now — keep the cash dry.'}`;
  const groups = (['ROTH', 'TAXABLE', 'CRYPTO'] as Account[])
    .filter((a) => plan.byAccount[a])
    .map((a) => {
      const rows = plan.lines
        .filter((l) => l.account === a)
        .map((l) => `  • ${l.whole ? `${formatQty(l.qty)} ${qtyWord(l.qty, false)} of ` : `${formatMoney(l.amount, { cents: true })} of `}${l.symbol}${l.whole ? ` ≈ ${formatMoney(l.amount, { cents: true })}` : ''} — ${l.reasons.join(', ')}`);
      return [`${ACCOUNT_WORD[a]} (${formatMoney(plan.byAccount[a]!, { cents: true })}):`, ...rows].join('\n');
    });
  return [`Risk It for the Biscuit · Spare cash ${formatMoney(plan.amount, { cents: true })} · ${date}`, ...groups, ...plan.notes, 'Ideas, not orders. Check live prices first. Not financial advice.'].join('\n');
}

/** For the proceeds of a trim: where those dollars work best without leaving their account. */
export function reinvestPlan(r: PortfolioReport, amount: number, account: Account, opts: Omit<PlanOptions, 'accounts' | 'mode'> = {}): CashPlan {
  return planCash(r, amount, { ...opts, mode: 'guardrails', accounts: [account] });
}

export const describeLine = (l: PlanLine) =>
  l.whole ? `${formatQty(l.qty)} ${qtyWord(l.qty, false)} ≈ ${formatMoney(l.amount, { cents: true })}` : `${formatMoney(l.amount, { cents: true })}${l.pie === 'crypto' ? ` ≈ ${formatQty(l.qty)} ${l.symbol}` : ''}`;

