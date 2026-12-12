// Restructure engine — "Buffett Core + Capped Calculated Risk".
//
// Pure functions from your lots + prices to:
//   • the macro split: Pie 1 (core 90/10 index & Treasury) vs Pies 2 + 3 (calculated risk),
//     with Core Catch-Up Mode when risk is over its cap (new deposits → Pie 1, no forced selling)
//   • evaluateCore9010: the 45 / 45 / 10 bucket weights, "buy the laggard" router and the
//     85–95% equity drift band (exact dip-buy / trim dollars, Roth-only)
//   • GTC limit-sell ladders from the blended average cost (stocks 2× / 3× / 4×, bets 2× / 3× / 6×)
//   • falling-knife & dust triage: tax-loss harvest preview, relief-bounce exit, capped DCA
//   • one "restructure plan": where to sell or trim, where the next dollar goes
//
// Every threshold lives in RESTRUCTURE below and is documented in CLAUDE.md → Pies.
import { formatMoney, formatPrice, formatQty, qtyWord } from '../lib/format';
import type {
  Account,
  Conviction,
  CoreBucket,
  Guardrails,
  PieId,
  Position,
  PortfolioData,
  PriceQuote,
  RoleTag,
  Tranche,
} from '../types/portfolio';

export const RESTRUCTURE = {
  /** Pie 1 bucket targets, percent of Pie 1 */
  coreBucketTargets: { GROWTH: 45, ROTH_EQUITY: 45, TREASURY: 10 } as Record<CoreBucket, number>,
  /** Pie 1 equity share: drift band and the level a dip-buy / trim restores */
  equityBand: { low: 0.85, target: 0.9, high: 0.95 },
  /** GTC ladders: price multiple of blended cost → share of the position to sell */
  stockLadder: [
    { mult: 2, frac: 0.5 },
    { mult: 3, frac: 0.25 },
    { mult: 4, frac: 0.25 },
  ],
  altLadder: [
    { mult: 2, frac: 0.5 },
    { mult: 3, frac: 0.25 },
    { mult: 6, frac: 0.25 },
  ],
  ladderRoles: ['TURNAROUND_VALUE', 'AI_GROWTH', 'ASYMMETRIC_BET'] as RoleTag[],
  /** "Falling knife": tagged as one, or down at least this much */
  knifeLoss: -0.4,
  /** "Dust": worth less than this… */
  dustValue: 50,
  /** …or less than this share of the whole portfolio (unless it's an anchor or mid-DCA) */
  dustShare: 0.01,
  /** Relief-bounce exit: limit sells at these multiples of cost */
  bounceMults: [0.75, 1],
  /** Cap breaches smaller than this many dollars are noise, not an alert */
  capSlack: 25,
  /** Capped DCA without a target: suggest this fraction of the room left (1/3 → DCA in thirds) */
  dcaThirds: 3,
  /** Net capital losses offset up to this much ordinary income per year (US) */
  ordinaryLossCap: 3000,
  houseMoneyMult: 2,
  anchorSymbols: ['BTC', 'ETH'],
  /** Where salvaged cash can roll (shown when you hold them) */
  rollTargets: ['BTC', 'RENDER', 'SCHG'],
} as const;

export const DEFAULT_GUARDRAILS: Guardrails = {
  coreTargetPct: 75,
  cryptoTargetPct: 10,
  singleCapPct: 5,
  altCapPct: 10,
  driftBandPct: 5,
  fractionalStocks: false,
  monthlyDeposit: null,
};

export const ACCOUNT_LABEL: Record<Account, string> = { TAXABLE: 'Taxable', ROTH: 'Roth IRA', CRYPTO: 'Crypto' };
export const PIE_LABEL: Record<PieId, { name: string; short: string }> = {
  core: { name: 'Core 90/10 foundation', short: 'Core' },
  stocks: { name: 'Individual stocks', short: 'Stocks' },
  crypto: { name: 'Long-term crypto', short: 'Crypto' },
};
export const BUCKET_LABEL: Record<CoreBucket, { name: string; short: string; account: Account }> = {
  GROWTH: { name: 'Taxable growth', short: 'Growth', account: 'TAXABLE' },
  ROTH_EQUITY: { name: 'Roth equities', short: 'Roth equity', account: 'ROTH' },
  TREASURY: { name: 'Roth Treasury buffer', short: 'Treasury', account: 'ROTH' },
};
export const ROLE_LABEL: Record<RoleTag, string> = {
  CORE_INDEX: 'Core index',
  TURNAROUND_VALUE: 'Turnaround value',
  AI_GROWTH: 'AI growth',
  LEGACY_HOLD: 'Legacy hold',
  FALLING_KNIFE: 'Falling knife',
  CRYPTO_ANCHOR: 'Core anchor',
  ASYMMETRIC_BET: 'Asymmetric bet',
  FALLING_KNIFE_ALT: 'Falling knife',
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;

// ---------------------------------------------------------------- lots

export interface LotMath {
  /** Shares / coins held now */
  shares: number;
  boughtShares: number;
  /** Every BUY lot has a price (else gains, ladders and tax math wait for your cost) */
  costKnown: boolean;
  /** Blended average cost per share (buys only); null until every buy has a price */
  avgCost: number | null;
  /** Cost of what you still hold (avg cost × shares) */
  costBasis: number;
  /** Dollars put in across all buys */
  invested: number;
  /** Dollars taken out across all sells */
  proceeds: number;
  /** Realised gain / loss on sells (average-cost method) */
  realized: number;
  buyCount: number;
}

export function lotMath(tranches: Tranche[]): LotMath {
  const buys = tranches.filter((t) => t.side !== 'SELL');
  const sells = tranches.filter((t) => t.side === 'SELL');
  const boughtShares = sum(buys.map((t) => t.shares));
  const costKnown = buys.length > 0 && buys.every((t) => t.price != null && t.price > 0);
  const invested = sum(buys.map((t) => t.shares * (t.price ?? 0)));
  const soldShares = sum(sells.map((t) => t.shares));
  const proceeds = sum(sells.map((t) => t.shares * (t.price ?? 0)));
  const avgCost = costKnown && boughtShares > 0 ? invested / boughtShares : null;
  const shares = Math.max(0, round8(boughtShares - soldShares));
  return {
    shares,
    boughtShares,
    costKnown,
    avgCost,
    costBasis: avgCost != null ? avgCost * shares : 0,
    invested,
    proceeds,
    realized: avgCost != null ? proceeds - avgCost * soldShares : 0,
    buyCount: buys.length,
  };
}

/** Sample lots → their fixed demo price. Otherwise: live (or cached) quote → your manual price → demo data → your average cost. */
export function resolveQuote(p: Position, sources: { live?: PriceQuote | null; demo?: number | null } = {}): PriceQuote {
  if (p.sample && p.samplePrice && p.samplePrice > 0) return { price: p.samplePrice, source: 'demo' };
  if (sources.live && sources.live.price > 0) return sources.live;
  if (p.manualPrice && p.manualPrice > 0) return { price: p.manualPrice, source: 'manual' };
  if (sources.demo && sources.demo > 0) return { price: sources.demo, source: 'demo' };
  const avg = lotMath(p.tranches).avgCost;
  return avg ? { price: avg, source: 'cost' } : { price: 0, source: 'none' };
}

const isWholeShareAsset = (p: Pick<Position, 'pie'>) => p.pie !== 'crypto';

// ---------------------------------------------------------------- GTC ladders

export interface LadderRung {
  index: number;
  mult: number;
  frac: number;
  limitPrice: number;
  qty: number;
  proceeds: number;
  /** Price is already at or above this rung */
  reached: boolean;
  placed: boolean;
  /** How far the price must rise to fill (0.25 = +25%); ≤ 0 when reached */
  distance: number;
  orderText: string;
}

/** Split a holding into rung quantities. Stocks: whole shares, rung 1 rounded up so it recovers the stake. */
export function ladderQuantities(shares: number, fracs: number[], wholeShares: boolean): number[] {
  if (!(shares > 0)) return fracs.map(() => 0);
  if (!wholeShares) {
    const out = fracs.slice(0, -1).map((f) => round8(shares * f));
    out.push(round8(shares - sum(out)));
    return out;
  }
  const base = Math.floor(shares + 1e-9);
  const out: number[] = [];
  let left = base;
  fracs.forEach((f, i) => {
    let q = i === fracs.length - 1 ? left : i === 0 ? Math.ceil(base * f) : Math.round(base * f);
    q = Math.max(0, Math.min(q, left));
    out.push(q);
    left -= q;
  });
  return out;
}

export function limitOrderText(p: Pick<Position, 'symbol' | 'account'>, qty: number, limit: number, side: 'SELL' | 'BUY' = 'SELL'): string {
  return `${side} ${formatQty(qty)} ${p.symbol} · LIMIT ${formatPrice(limit)} · GTC · ${ACCOUNT_LABEL[p.account]} account`;
}

export function gtcLadder(p: Position, lots: LotMath, price: number): LadderRung[] | null {
  if (!RESTRUCTURE.ladderRoles.includes(p.role) || !lots.avgCost || lots.shares <= 0) return null;
  const spec = p.pie === 'crypto' ? RESTRUCTURE.altLadder : RESTRUCTURE.stockLadder;
  const qtys = ladderQuantities(lots.shares, spec.map((r) => r.frac), isWholeShareAsset(p));
  return spec.map((r, index) => {
    const limitPrice = roundPrice(lots.avgCost! * r.mult);
    return {
      index,
      mult: r.mult,
      frac: r.frac,
      limitPrice,
      qty: qtys[index],
      proceeds: qtys[index] * limitPrice,
      reached: price >= limitPrice,
      placed: Boolean(p.gtcPlaced?.includes(index)),
      distance: price > 0 ? limitPrice / price - 1 : Infinity,
      orderText: limitOrderText(p, qtys[index], limitPrice),
    };
  });
}

/** Cents for anything ≥ $1, more decimals for sub-dollar coins. */
export function roundPrice(n: number): number {
  const d = n >= 1 ? 2 : n >= 0.01 ? 4 : 6;
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

// ---------------------------------------------------------------- triage

export interface Triage {
  reasons: string[];
  harvest: {
    loss: number;
    eligible: boolean;
    note: string;
    /** Rough value of the loss at your short-term rate */
    taxValue: number;
    ordinaryOffset: number;
    salvage: number;
    rollInto: Array<{ symbol: string; qty: number; price: number }>;
  };
  bounce: Array<{ mult: number; limitPrice: number; qty: number; bounce: number; orderText: string }>;
  dca: {
    checks: Conviction;
    unlocked: boolean;
    blocked: boolean;
    reason: string;
    /** Most you could add before a cap bites (Infinity = no cap applies) */
    room: number;
    suggested: number | null;
  };
}

// ---------------------------------------------------------------- per-position view

export interface PositionView {
  p: Position;
  quote: PriceQuote;
  price: number;
  lots: LotMath;
  value: number;
  /** null until your cost is entered */
  pnl: number | null;
  pnlPct: number | null;
  /** On the watchlist (nothing bought yet) */
  watch: boolean;
  /** Value is your rough dollar estimate, not shares × price */
  estimated: boolean;
  /** You hold it, but its shares / coins aren't entered yet */
  needsQty: boolean;
  /** Target share of its own pie (0..1); null for Pie 1 positions (its buckets carry the targets) */
  targetShare: number | null;
  /** pieWeight − targetShare (+ = over target) */
  drift: number | null;
  multiple: number | null;
  /** Share of the whole portfolio (0..1) */
  weight: number;
  /** Share of its own pie (0..1) */
  pieWeight: number;
  isAnchor: boolean;
  /** Crypto that isn't BTC / ETH */
  isAlt: boolean;
  houseMoney: boolean;
  flags: { knife: boolean; dust: boolean; overCap: boolean };
  ladder: LadderRung[] | null;
  triage: Triage | null;
  /** Suggested size of the next DCA tranche (from your target), if any */
  nextTranche: number | null;
}

const isAnchor = (p: Position) => p.pie === 'crypto' && (p.role === 'CRYPTO_ANCHOR' || (RESTRUCTURE.anchorSymbols as readonly string[]).includes(p.symbol));
export const isFlagged = (v: PositionView) => v.flags.knife || v.flags.dust;

/** Most you can add to one position before its single-position cap (and the altcoin cap) is hit. */
export function roomToCap(value: number, total: number, capShare: number): number {
  if (capShare >= 1) return Infinity;
  return Math.max(0, (capShare * total - value) / (1 - capShare));
}

// ---------------------------------------------------------------- Pie 1

export interface CoreBucketView {
  bucket: CoreBucket;
  symbols: string[];
  value: number;
  /** share of Pie 1 (0..1) */
  pct: number;
  targetPct: number;
  /** Dollars below target (+) or above (−) */
  gap: number;
}

export interface CoreLeg {
  symbol: string;
  amount: number;
  qty: number;
  account: Account;
}

export interface CoreDrift {
  kind: 'DIP_BUY' | 'TRIM';
  amount: number;
  sell: CoreLeg[];
  buy: CoreLeg[];
  text: string;
}

export interface CoreReport {
  total: number;
  buckets: CoreBucketView[];
  equityPct: number | null;
  treasuryPct: number | null;
  status: 'EMPTY' | 'LOW' | 'IN_BAND' | 'HIGH';
  laggard: CoreBucket;
  /** The ticker a new deposit buys in the laggard bucket */
  laggardSymbol: string;
  laggardText: string;
  drift: CoreDrift | null;
}

const DEFAULT_BUCKET_SYMBOL: Record<CoreBucket, string> = { GROWTH: 'SCHG', ROTH_EQUITY: 'VT', TREASURY: 'SCHO' };

export function bucketOf(p: Pick<Position, 'coreBucket' | 'symbol'>): CoreBucket {
  if (p.coreBucket) return p.coreBucket;
  if (p.symbol === 'SCHO') return 'TREASURY';
  if (p.symbol === 'VT' || p.symbol === 'SWPPX') return 'ROTH_EQUITY';
  return 'GROWTH';
}

/**
 * Pie 1 — the 90/10 foundation. equityPct = (growth + Roth equities) ÷ Pie 1, treasuryPct = SCHO ÷ Pie 1.
 * New cash buys the laggard; outside 85–95% equity, an exact Roth-only move restores 90/10.
 */
export function evaluateCore9010(views: Array<Pick<PositionView, 'p' | 'value' | 'price'>>): CoreReport {
  const core = views.filter((v) => v.p.pie === 'core');
  const total = sum(core.map((v) => v.value));
  const inBucket = (b: CoreBucket) => core.filter((v) => bucketOf(v.p) === b);
  const buckets: CoreBucketView[] = (['GROWTH', 'ROTH_EQUITY', 'TREASURY'] as CoreBucket[]).map((bucket) => {
    const list = inBucket(bucket);
    const value = sum(list.map((v) => v.value));
    const targetPct = RESTRUCTURE.coreBucketTargets[bucket] / 100;
    return {
      bucket,
      symbols: list.length ? list.map((v) => v.p.symbol) : [DEFAULT_BUCKET_SYMBOL[bucket]],
      value,
      pct: total > 0 ? value / total : 0,
      targetPct,
      gap: targetPct * total - value,
    };
  });

  // "Buy the laggard": the bucket furthest below its target, in percentage points.
  const laggardView = [...buckets].sort((a, b) => b.targetPct - b.pct - (a.targetPct - a.pct))[0];
  const laggard = total > 0 ? laggardView.bucket : 'GROWTH';
  const laggardSymbol = pickBuySymbol(laggard, inBucket(laggard));
  const lagView = buckets.find((b) => b.bucket === laggard)!;
  const laggardText =
    total > 0
      ? `${BUCKET_LABEL[laggard].name} is ${Math.round(lagView.pct * 100)}% vs ${Math.round(lagView.targetPct * 100)}% target — next deposit buys ${laggardSymbol}${
          laggard === 'ROTH_EQUITY' && laggardSymbol === 'VT' ? ' (whole shares; leftover cash sweeps into SWPPX)' : ''
        }.`
      : `Start the foundation: SCHG in taxable, VT + SWPPX and SCHO in your Roth.`;

  if (total <= 0) {
    return { total, buckets, equityPct: null, treasuryPct: null, status: 'EMPTY', laggard, laggardSymbol, laggardText, drift: null };
  }

  const equity = buckets[0].value + buckets[1].value;
  const treasury = buckets[2].value;
  const equityPct = equity / total;
  const treasuryPct = treasury / total;
  const { low, high, target } = RESTRUCTURE.equityBand;
  let status: CoreReport['status'] = 'IN_BAND';
  let drift: CoreDrift | null = null;

  if (equityPct < low - 1e-9) {
    status = 'LOW';
    const amount = Math.min(target * total - equity, treasury);
    const sell = spend(inBucket('TREASURY'), amount, 'largest');
    const buy = buyRothEquity(inBucket('ROTH_EQUITY'), amount);
    drift = {
      kind: 'DIP_BUY',
      amount,
      sell,
      buy,
      text: `Stocks are ${Math.round(equityPct * 100)}% of the core (band 85–95%). In your Roth, sell ${legList(sell)} and buy ${legList(buy)} — back to 90/10, with no tax inside the Roth.`,
    };
  } else if (equityPct > high + 1e-9) {
    status = 'HIGH';
    const rothEquity = buckets[1].value;
    const amount = Math.min(equity - target * total, rothEquity);
    // Trim the dollar-based sweep fund first, then whole-share VT; never the taxable SCHG.
    const sell = spend(inBucket('ROTH_EQUITY'), amount, 'sweep-first');
    const buy = spend(inBucket('TREASURY'), amount, 'largest', true, 'SCHO');
    drift = {
      kind: 'TRIM',
      amount,
      sell,
      buy,
      text: `Stocks are ${Math.round(equityPct * 100)}% of the core (band 85–95%). In your Roth, trim ${legList(sell)} and buy ${legList(buy)} to lock in gains — back to 90/10.`,
    };
  }
  return { total, buckets, equityPct, treasuryPct, status, laggard, laggardSymbol, laggardText, drift };
}

function pickBuySymbol(bucket: CoreBucket, list: Array<Pick<PositionView, 'p' | 'value'>>): string {
  if (bucket === 'ROTH_EQUITY') {
    const vt = list.find((v) => v.p.symbol === 'VT');
    if (vt || !list.length) return 'VT';
  }
  if (!list.length) return DEFAULT_BUCKET_SYMBOL[bucket];
  return [...list].sort((a, b) => b.value - a.value)[0].p.symbol;
}

const legList = (legs: CoreLeg[]) =>
  legs.map((l) => `${formatMoney(l.amount)} of ${l.symbol}${l.qty ? ` (≈ ${formatQty(l.qty)} sh)` : ''}`).join(' + ');

/** Split an amount across positions (selling, or buying more of what's there). */
function spend(
  list: Array<Pick<PositionView, 'p' | 'value' | 'price'>>,
  amount: number,
  order: 'largest' | 'sweep-first',
  buying = false,
  fallbackSymbol?: string,
): CoreLeg[] {
  if (amount <= 0) return [];
  if (!list.length) {
    return fallbackSymbol ? [{ symbol: fallbackSymbol, amount, qty: 0, account: 'ROTH' }] : [];
  }
  const sorted = [...list].sort((a, b) =>
    order === 'sweep-first' ? Number(b.p.symbol === 'SWPPX') - Number(a.p.symbol === 'SWPPX') || b.value - a.value : b.value - a.value,
  );
  if (buying) {
    const top = sorted[0];
    return [{ symbol: top.p.symbol, amount, qty: top.price > 0 ? round2(amount / top.price) : 0, account: top.p.account }];
  }
  const legs: CoreLeg[] = [];
  let left = amount;
  for (const v of sorted) {
    if (left <= 0.005) break;
    const take = Math.min(left, v.value);
    if (take <= 0) continue;
    legs.push({ symbol: v.p.symbol, amount: take, qty: v.price > 0 ? round2(take / v.price) : 0, account: v.p.account });
    left -= take;
  }
  return legs;
}

/** Whole VT shares first; the leftover sweeps into SWPPX (a $1-minimum mutual fund). */
function buyRothEquity(list: Array<Pick<PositionView, 'p' | 'value' | 'price'>>, amount: number): CoreLeg[] {
  if (amount <= 0) return [];
  const vt = list.find((v) => v.p.symbol === 'VT');
  const sweep = list.find((v) => v.p.symbol === 'SWPPX');
  if (vt && vt.price > 0) {
    const whole = Math.floor(amount / vt.price);
    const legs: CoreLeg[] = [];
    if (whole > 0) legs.push({ symbol: 'VT', amount: whole * vt.price, qty: whole, account: vt.p.account });
    const rest = amount - whole * vt.price;
    if (rest >= 1) legs.push({ symbol: sweep?.p.symbol ?? 'SWPPX', amount: rest, qty: sweep && sweep.price > 0 ? round2(rest / sweep.price) : 0, account: 'ROTH' });
    return legs;
  }
  return spend(list, amount, 'largest', true, 'VT');
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- whole portfolio

export interface NextDollar {
  mode: 'START' | 'CATCH_UP' | 'CORE' | 'RISK';
  pie: PieId;
  symbol: string;
  /** Short pill text */
  label: string;
  reason: string;
}

export type MoveKind = 'MOVE' | 'REBALANCE' | 'PROFIT' | 'TRIM' | 'TRIAGE' | 'GTC' | 'ADD' | 'INFO';

export interface Move {
  kind: MoveKind;
  pie: PieId;
  title: string;
  detail: string;
  /** Position to focus when tapped */
  positionId?: string;
  /** Dollars this move frees up, and the account they land in — the planner shows where they work best */
  proceeds?: { amount: number; account: Account };
}

export interface PieSummary {
  pie: PieId;
  value: number;
  /** share of the whole portfolio (0..1) */
  share: number;
  /** target share of the whole portfolio (0..1) */
  target: number;
  /** share − target (+ = over target) */
  drift: number;
  /** cost of positions whose cost you've entered */
  invested: number;
  /** gain / loss on those positions only */
  pnl: number;
  pnlPct: number | null;
  /** positions with a value */
  count: number;
  /** positions whose cost is known (P&L covers these) */
  costCount: number;
}

export interface PortfolioReport {
  total: number;
  views: PositionView[];
  pies: Record<PieId, PieSummary>;
  corePct: number;
  riskPct: number;
  coreTarget: number;
  riskCap: number;
  /** Single-position cap and altcoin cap, as fractions of the total */
  singleCap: number;
  altCap: number;
  /** Drift band (fraction): a slice this far off target counts as drifted */
  band: number;
  catchUp: boolean;
  /** New deposits needed to bring the core back to target without selling */
  catchUpNeeded: number;
  catchUpMonths: number | null;
  core: CoreReport;
  nextDollar: NextDollar;
  stocks: {
    houseMoney: number;
    nearestRung: { symbol: string; positionId: string; rung: LadderRung } | null;
    overCap: PositionView[];
  };
  crypto: {
    anchorShare: number;
    altShare: number;
    altValue: number;
    altOver: boolean;
    /** Dollars of alts above the cap */
    altExcess: number;
  };
  flagged: PositionView[];
  watchlist: PositionView[];
  /** Held positions waiting for share / coin counts */
  needsQty: PositionView[];
  /** Held positions whose average cost isn't entered */
  costMissing: PositionView[];
  /** Restructuring alerts: flagged positions + over-cap + alt cap + core drift + rebalance + profit triggers */
  alertCount: number;
  moves: Move[];
  hasSample: boolean;
}

export interface ReportOptions {
  /** Your short-term tax rate estimate, percent */
  taxRatePct?: number;
  /** Your long-term tax rate estimate, percent */
  taxLongPct?: number;
  now?: number;
}

/** Target share of each position inside its pie: explicit targets first, the rest split evenly. */
export function pieTargetShares(positions: Position[], pie: PieId): Record<string, number> {
  const list = positions.filter((p) => p.pie === pie);
  const explicit = list.filter((p) => p.targetPct != null && p.targetPct >= 0);
  const auto = list.filter((p) => !(p.targetPct != null && p.targetPct >= 0));
  const pinned = sum(explicit.map((p) => p.targetPct as number));
  const scale = pinned > 100 ? 100 / pinned : 1;
  const rest = Math.max(0, 100 - pinned * scale);
  const out: Record<string, number> = {};
  for (const p of explicit) out[p.id] = ((p.targetPct as number) * scale) / 100;
  for (const p of auto) out[p.id] = auto.length ? rest / auto.length / 100 : 0;
  return out;
}

/** Top-level targets: core, crypto, and stocks gets the rest of the risk sleeve. */
export function topTargets(g: Guardrails): Record<PieId, number> {
  const core = Math.min(100, Math.max(0, g.coreTargetPct));
  const crypto = Math.min(100 - core, Math.max(0, g.cryptoTargetPct));
  return { core: core / 100, stocks: (100 - core - crypto) / 100, crypto: crypto / 100 };
}

export function evaluatePortfolio(
  data: PortfolioData,
  quotes: Record<string, PriceQuote>,
  { taxRatePct = 24, taxLongPct = 15, now = Date.now() }: ReportOptions = {},
): PortfolioReport {
  const g = data.guardrails;
  const singleCap = g.singleCapPct / 100;
  const altCap = g.altCapPct / 100;
  const targets = topTargets(g);
  const coreTarget = targets.core;
  const riskCap = 1 - coreTarget;
  const band = (g.driftBandPct ?? DEFAULT_GUARDRAILS.driftBandPct) / 100;

  // ---- values ----
  const base = data.positions.map((p) => {
    const lots = lotMath(p.tranches);
    const quote = quotes[p.id] ?? resolveQuote(p);
    const price = quote.price;
    const estimated = lots.shares <= 0 && !p.watch && Boolean(p.valueEstimate && p.valueEstimate > 0);
    const value = p.watch ? 0 : lots.shares > 0 ? lots.shares * price : estimated ? (p.valueEstimate as number) : 0;
    return { p, lots, quote, price, value, estimated };
  });
  const total = sum(base.map((b) => b.value));
  const pieValue = (pie: PieId) => sum(base.filter((b) => b.p.pie === pie).map((b) => b.value));
  const pieTotals: Record<PieId, number> = { core: pieValue('core'), stocks: pieValue('stocks'), crypto: pieValue('crypto') };
  const altValue = sum(base.filter((b) => b.p.pie === 'crypto' && !isAnchor(b.p)).map((b) => b.value));
  const shareTargets: Record<string, number> = {
    ...pieTargetShares(data.positions, 'stocks'),
    ...pieTargetShares(data.positions, 'crypto'),
  };

  // ---- macro ----
  const corePct = total > 0 ? pieTotals.core / total : 0;
  const riskPct = total > 0 ? (pieTotals.stocks + pieTotals.crypto) / total : 0;
  const catchUp = total > 0 && riskPct > riskCap + 1e-9;
  const catchUpNeeded = total > 0 && corePct < coreTarget && coreTarget < 1 ? (coreTarget * total - pieTotals.core) / (1 - coreTarget) : 0;
  const catchUpMonths = catchUpNeeded > 0 && g.monthlyDeposit && g.monthlyDeposit > 0 ? Math.ceil(catchUpNeeded / g.monthlyDeposit) : null;

  // ---- per position ----
  const views: PositionView[] = base.map(({ p, lots, quote, price, value, estimated }) => {
    const anchor = isAnchor(p);
    const alt = p.pie === 'crypto' && !anchor;
    const risky = p.pie !== 'core';
    const held = lots.shares > 0;
    const weight = total > 0 ? value / total : 0;
    const pieWeight = pieTotals[p.pie] > 0 ? value / pieTotals[p.pie] : 0;
    const multiple = lots.avgCost && lots.avgCost > 0 && held ? price / lots.avgCost : null;
    const pnl = lots.costKnown && held ? value - lots.costBasis : null;
    const pnlPct = pnl != null && lots.costBasis > 0 ? pnl / lots.costBasis : null;
    const midDca = lots.buyCount < p.plannedTranches;
    // BTC / ETH anchors are never auto-flagged: a deep drawdown on an anchor is a DCA window, not a knife.
    const knife =
      risky && held && (p.role === 'FALLING_KNIFE' || p.role === 'FALLING_KNIFE_ALT' || (!anchor && pnlPct != null && pnlPct <= RESTRUCTURE.knifeLoss));
    const dust = risky && held && price > 0 && (value < RESTRUCTURE.dustValue || (weight < RESTRUCTURE.dustShare && !anchor && !midDca && total > 0));
    const overCap = risky && !anchor && value - singleCap * total >= RESTRUCTURE.capSlack;
    const houseMoney = (multiple != null && multiple >= RESTRUCTURE.houseMoneyMult) || (lots.costKnown && lots.invested > 0 && lots.proceeds >= lots.invested);

    // Room before a cap bites: the single cap for stocks/alts, the alt cap for alts too.
    let room = Infinity;
    if (risky && !anchor) room = roomToCap(value, total, singleCap);
    if (alt) room = Math.min(room, roomToCap(altValue, total, altCap));

    let nextTranche: number | null = null;
    if (p.targetAmount && p.targetAmount > 0) {
      const remaining = Math.max(1, p.plannedTranches - lots.buyCount);
      const left = Math.max(0, p.targetAmount - (lots.costKnown ? lots.invested : value));
      nextTranche = left > 0 ? Math.min(left / remaining, room) : 0;
    }
    const targetShare = p.pie === 'core' ? null : shareTargets[p.id] ?? 0;

    const view: PositionView = {
      p,
      quote,
      price,
      lots,
      value,
      pnl,
      pnlPct,
      watch: Boolean(p.watch),
      estimated,
      needsQty: !p.watch && !held && !estimated,
      targetShare,
      drift: targetShare == null || p.watch ? null : pieWeight - targetShare,
      multiple,
      weight,
      pieWeight,
      isAnchor: anchor,
      isAlt: alt,
      houseMoney,
      flags: { knife, dust, overCap },
      ladder: knife ? null : gtcLadder(p, lots, price),
      triage: null,
      nextTranche,
    };
    if (knife || dust) view.triage = triageFor(view, { room, catchUp, taxRatePct, quotesBySymbol: priceBySymbol(base) });
    return view;
  });

  const core = evaluateCore9010(views);

  // ---- Pie 2 ----
  const stockViews = views.filter((v) => v.p.pie === 'stocks' && v.lots.shares > 0);
  let nearestRung: PortfolioReport['stocks']['nearestRung'] = null;
  for (const v of stockViews) {
    for (const rung of v.ladder ?? []) {
      if (rung.reached || rung.qty <= 0) continue;
      if (!nearestRung || rung.distance < nearestRung.rung.distance) nearestRung = { symbol: v.p.symbol, positionId: v.p.id, rung };
    }
  }
  const overCap = views.filter((v) => v.flags.overCap).sort((a, b) => b.weight - a.weight);

  // ---- Pie 3 ----
  const anchorValue = sum(views.filter((v) => v.isAnchor).map((v) => v.value));
  const altShare = total > 0 ? altValue / total : 0;
  const altOver = altValue - altCap * total >= RESTRUCTURE.capSlack;
  const altExcess = altOver ? altValue - altCap * total : 0;

  const flagged = views.filter(isFlagged).sort((a, b) => (a.pnlPct ?? 0) - (b.pnlPct ?? 0));

  const pies = Object.fromEntries(
    (['core', 'stocks', 'crypto'] as PieId[]).map((pie) => {
      const list = views.filter((v) => v.p.pie === pie);
      const value = pieTotals[pie];
      const known = list.filter((v) => v.pnl != null);
      const basis = sum(known.map((v) => v.lots.costBasis));
      const knownValue = sum(known.map((v) => v.value));
      const share = total > 0 ? value / total : 0;
      return [
        pie,
        {
          pie,
          value,
          share,
          target: targets[pie],
          drift: share - targets[pie],
          invested: basis,
          pnl: knownValue - basis,
          pnlPct: basis > 0 ? (knownValue - basis) / basis : null,
          count: list.filter((v) => v.value > 0).length,
          costCount: known.length,
        },
      ];
    }),
  ) as Record<PieId, PieSummary>;

  const nextDollar = routeNextDollar({ total, catchUp, corePct, coreTarget, riskPct, riskCap, core, views });

  const report: PortfolioReport = {
    total,
    views,
    pies,
    corePct,
    riskPct,
    coreTarget,
    riskCap,
    singleCap,
    altCap,
    band,
    catchUp,
    catchUpNeeded,
    catchUpMonths,
    core,
    nextDollar,
    stocks: { houseMoney: stockViews.filter((v) => v.houseMoney).length, nearestRung, overCap: overCap.filter((v) => v.p.pie === 'stocks') },
    crypto: { anchorShare: total > 0 ? anchorValue / total : 0, altShare, altValue, altOver, altExcess },
    flagged,
    watchlist: views.filter((v) => v.watch),
    needsQty: views.filter((v) => v.needsQty),
    costMissing: views.filter((v) => v.lots.shares > 0 && !v.lots.costKnown && !v.p.sample),
    alertCount: 0,
    moves: [],
    hasSample: data.positions.some((p) => p.sample),
  };
  report.moves = restructurePlan(report, { taxRatePct, taxLongPct, now });
  report.alertCount = report.moves.filter((m) => m.kind !== 'ADD' && m.kind !== 'INFO' && m.kind !== 'GTC').length;
  return report;
}

function priceBySymbol(base: Array<{ p: Position; price: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of base) if (b.price > 0 && !out[b.p.symbol]) out[b.p.symbol] = b.price;
  return out;
}

function triageFor(
  v: PositionView,
  { room, catchUp, taxRatePct, quotesBySymbol }: { room: number; catchUp: boolean; taxRatePct: number; quotesBySymbol: Record<string, number> },
): Triage {
  const { p, lots, value, pnlPct } = v;
  const reasons: string[] = [];
  if (p.role === 'FALLING_KNIFE' || p.role === 'FALLING_KNIFE_ALT') reasons.push('tagged as a falling knife');
  if (pnlPct != null && pnlPct <= RESTRUCTURE.knifeLoss) reasons.push(`down ${Math.round(-pnlPct * 100)}% from your cost`);
  if (v.flags.dust) reasons.push(value < RESTRUCTURE.dustValue ? `dust — worth ${formatMoney(value)}` : `dust — ${(v.weight * 100).toFixed(1)}% of the portfolio`);

  // 1. Tax-loss harvest & consolidate
  const loss = Math.max(0, lots.costBasis - value);
  const eligible = loss > 0 && p.account !== 'ROTH';
  const note =
    p.account === 'ROTH'
      ? 'Losses inside a Roth IRA can’t be harvested — there’s no tax to offset.'
      : loss <= 0
        ? 'No loss to harvest — this is a dust clean-up, not a tax move.'
        : `Offsets capital gains first, then up to ${formatMoney(RESTRUCTURE.ordinaryLossCap)}/yr of ordinary income; the rest carries forward. Check wash-sale rules before re-buying anything similar.`;
  const rollInto = RESTRUCTURE.rollTargets
    .filter((s) => s !== p.symbol && quotesBySymbol[s] > 0)
    .map((symbol) => ({ symbol, price: quotesBySymbol[symbol], qty: symbol === 'SCHG' ? Math.floor(value / quotesBySymbol[symbol]) : round8(value / quotesBySymbol[symbol]) }));

  // 2. Relief-bounce exit ladder
  const bounce =
    lots.avgCost && lots.shares > 0
      ? RESTRUCTURE.bounceMults.map((mult) => {
          const limitPrice = roundPrice(lots.avgCost! * mult);
          const qty = isWholeShareAsset(p) ? Math.floor(lots.shares + 1e-9) : lots.shares;
          return { mult, limitPrice, qty, bounce: v.price > 0 ? limitPrice / v.price - 1 : Infinity, orderText: limitOrderText(p, qty, limitPrice) };
        })
      : [];

  // 3. Thesis-intact capped DCA
  const checks: Conviction = p.conviction ?? { growing: false, balanceSheet: false, catalyst: false };
  const unlocked = checks.growing && checks.balanceSheet && checks.catalyst;
  const overSingle = v.flags.overCap;
  const blocked = overSingle || room <= 0;
  const reason = overSingle
    ? `Blocked — ${p.symbol} is already ${(v.weight * 100).toFixed(1)}% of the portfolio (over the single-position cap).`
    : room <= 0
      ? 'Blocked — adding here would break a cap.'
      : !unlocked
        ? 'Tick all three boxes to unlock a capped add.'
        : `${Number.isFinite(room) ? `Up to ${formatMoney(room)} before a cap bites.` : 'No cap applies to anchors.'}${catchUp ? ' Core Catch-Up is on: fund this from salvaged cash, not your monthly deposit.' : ''}`;
  // Your own target sets the tranche; otherwise DCA in thirds of the room left under the cap.
  const suggested =
    blocked || !unlocked ? null : v.nextTranche != null && v.nextTranche > 0 ? Math.min(v.nextTranche, room) : Number.isFinite(room) ? room / RESTRUCTURE.dcaThirds : null;

  return {
    reasons,
    harvest: {
      loss,
      eligible,
      note,
      taxValue: eligible ? loss * (taxRatePct / 100) : 0,
      ordinaryOffset: eligible ? Math.min(loss, RESTRUCTURE.ordinaryLossCap) : 0,
      salvage: value,
      rollInto,
    },
    bounce,
    dca: { checks, unlocked, blocked, reason, room, suggested },
  };
}

function routeNextDollar({
  total,
  catchUp,
  corePct,
  coreTarget,
  riskPct,
  riskCap,
  core,
  views,
}: {
  total: number;
  catchUp: boolean;
  corePct: number;
  coreTarget: number;
  riskPct: number;
  riskCap: number;
  core: CoreReport;
  views: PositionView[];
}): NextDollar {
  const sym = core.laggardSymbol;
  if (total <= 0) {
    return { mode: 'START', pie: 'core', symbol: 'SCHG', label: 'Next $ → SCHG', reason: 'Start with the core foundation.' };
  }
  if (catchUp) {
    return {
      mode: 'CATCH_UP',
      pie: 'core',
      symbol: sym,
      label: `Next $ → ${sym}`,
      reason: `Core Catch-Up: calculated risk is ${(riskPct * 100).toFixed(1)}% (cap ${Math.round(riskCap * 100)}%), so 100% of new deposits go to the core — ${BUCKET_LABEL[core.laggard].name} first (${sym}). No forced selling.`,
    };
  }
  if (corePct < coreTarget - 1e-9) {
    return {
      mode: 'CORE',
      pie: 'core',
      symbol: sym,
      label: `Next $ → ${sym}`,
      reason: `The core is ${(corePct * 100).toFixed(1)}% vs ${Math.round(coreTarget * 100)}% target — top up ${BUCKET_LABEL[core.laggard].name} (${sym}).`,
    };
  }
  // Risk sleeve has room: the open DCA plan furthest from its target, never a flagged or capped name.
  const open = views
    .filter((v) => v.p.pie !== 'core' && !isFlagged(v) && !v.flags.overCap && v.lots.buyCount < v.p.plannedTranches)
    .sort((a, b) => (b.nextTranche ?? 0) - (a.nextTranche ?? 0) || a.lots.buyCount - b.lots.buyCount);
  const pick = open[0];
  if (pick) {
    return {
      mode: 'RISK',
      pie: pick.p.pie,
      symbol: pick.p.symbol,
      label: `Next $ → ${pick.p.symbol}`,
      reason: `The core is on target, so the risk sleeve has room — ${pick.p.symbol} is on tranche ${pick.lots.buyCount + 1} of ${pick.p.plannedTranches}${
        pick.nextTranche ? ` (about ${formatMoney(pick.nextTranche)})` : ''
      }.`,
    };
  }
  return { mode: 'CORE', pie: 'core', symbol: sym, label: `Next $ → ${sym}`, reason: 'Everything is on target — keep compounding the core.' };
}

/** Long-term (held > 1 year) share of a position's shares, oldest lots sold first (FIFO). Unknown dates count as short-term. */
export function longTermShare(p: Position, sellShares: number, now = Date.now()): number {
  if (sellShares <= 0) return 0;
  const yearAgo = now - 365 * 86_400_000;
  const buys = p.tranches.filter((t) => t.side !== 'SELL').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  let soldBefore = sum(p.tranches.filter((t) => t.side === 'SELL').map((t) => t.shares));
  let left = sellShares;
  let longShares = 0;
  for (const t of buys) {
    let avail = t.shares;
    const used = Math.min(avail, soldBefore);
    avail -= used;
    soldBefore -= used;
    if (avail <= 0) continue;
    const take = Math.min(avail, left);
    const isLong = Boolean(t.date) && Date.parse(`${t.date}T12:00:00`) <= yearAgo;
    if (isLong) longShares += take;
    left -= take;
    if (left <= 1e-9) break;
  }
  return Math.min(1, longShares / sellShares);
}

/**
 * The one-year tax clock for a taxable position: how much of what you hold is long-term now, and
 * when the next short-term lot crosses over (day 366 after its buy). FIFO; unknown dates don't count.
 */
export function taxClock(p: Position, now = Date.now()): { longShare: number; nextLongTerm: string | null; daysToNext: number | null } | null {
  if (p.account !== 'TAXABLE' || p.sample) return null;
  const lots = lotMath(p.tranches);
  if (lots.shares <= 0 || !p.tranches.some((t) => t.side !== 'SELL' && t.date)) return null;
  const longShare = longTermShare(p, lots.shares, now);
  const day = 86_400_000;
  const upcoming = p.tranches
    .filter((t) => t.side !== 'SELL' && t.date)
    .map((t) => Date.parse(`${t.date}T12:00:00`) + 366 * day)
    .filter((t) => t > now)
    .sort((a, b) => a - b)[0];
  return {
    longShare,
    nextLongTerm: upcoming ? new Date(upcoming).toISOString().slice(0, 10) : null,
    daysToNext: upcoming ? Math.ceil((upcoming - now) / day) : null,
  };
}

/** Rough tax on selling `dollars` of a position, from your rates and the lots' holding periods. */
function trimTax(v: PositionView, dollars: number, rates: { short: number; long: number }, now: number): { tax: number | null; longShare: number } {
  if (v.p.account !== 'TAXABLE' || !v.lots.avgCost || v.price <= 0) return { tax: v.p.account === 'TAXABLE' ? null : 0, longShare: 0 };
  const shares = dollars / v.price;
  const longShare = longTermShare(v.p, shares, now);
  const gain = Math.max(0, (v.price - v.lots.avgCost) * shares);
  return { tax: gain * (longShare * rates.long + (1 - longShare) * rates.short), longShare };
}

/** The restructure plan: concrete "sell / trim here, add there" moves, most important first. */
export function restructurePlan(r: PortfolioReport, opts: { taxRatePct: number; taxLongPct: number; now: number }): Move[] {
  const { singleCap, altCap, band } = r;
  const rates = { short: opts.taxRatePct / 100, long: opts.taxLongPct / 100 };
  const moves: Move[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  // 1. Pie 1: the 85–95% equity band (Roth-only, exact)
  if (r.core.drift) {
    moves.push({
      kind: 'MOVE',
      pie: 'core',
      title: r.core.drift.kind === 'DIP_BUY' ? `Dip-buy: move ${formatMoney(r.core.drift.amount)} from SCHO into stocks` : `Trim: move ${formatMoney(r.core.drift.amount)} from stocks into SCHO`,
      detail: r.core.drift.text,
    });
  }

  // 2. Pie 1 buckets off their 45 / 45 / 10 targets (e.g. SCHG rocketed)
  if (r.core.total > 0) {
    for (const b of r.core.buckets) {
      const over = b.pct - b.targetPct;
      if (over < band - 1e-9 || b.bucket === 'TREASURY') continue; // Treasury drift is the equity band's job
      const trim = b.value - b.targetPct * r.core.total;
      const dilute = b.value / b.targetPct - r.core.total;
      const holders = r.views.filter((v) => v.p.pie === 'core' && bucketOf(v.p) === b.bucket && v.value > 0).sort((x, y) => y.value - x.value);
      const top = holders[0];
      const qty = top && top.price > 0 ? Math.round(trim / top.price) : 0;
      const tax = top ? trimTax(top, trim, rates, opts.now) : { tax: null, longShare: 0 };
      const taxText =
        b.bucket === 'GROWTH'
          ? tax.tax != null
            ? ` In taxable, that's about ${formatMoney(tax.tax)} of tax (${Math.round(tax.longShare * 100)}% long-term).`
            : ' In taxable — add your lot costs to see the tax.'
          : ' Inside the Roth: no tax.'
      moves.push({
        kind: 'REBALANCE',
        pie: 'core',
        positionId: top?.p.id,
        title: `${b.symbols.join(' + ')} ${pct(b.pct)} of the core vs ${pct(b.targetPct)} — over target`,
        detail: `No-tax fix: the next ~${formatMoney(dilute)} of new money goes to the other buckets (the planner already does this). Or take the gains: trim ~${formatMoney(trim)}${
          qty > 0 ? ` (≈ ${qty} ${qtyWord(qty, false)} of ${top!.p.symbol})` : ''
        }.${taxText}`,
        proceeds: { amount: trim, account: BUCKET_LABEL[b.bucket].account },
      });
    }
  }

  // 3. Single-position cap. During Core Catch-Up this is one calm note (don't sell — dilute).
  const capped = r.views.filter((x) => x.flags.overCap && !isFlagged(x));
  if (r.catchUp && capped.length > 1) {
    moves.push({
      kind: 'TRIM',
      pie: capped[0].p.pie,
      title: `${capped.length} positions are over the ${Math.round(singleCap * 100)}% cap — stop adding to them`,
      detail: `${capped.map((v) => `${v.p.symbol} ${(v.weight * 100).toFixed(1)}%`).join(' · ')}. No need to sell: Core Catch-Up dilutes them as the core fills. Trim only what has rocketed or what you no longer believe in.`,
    });
  } else {
    for (const v of capped) {
      const trim = v.value - singleCap * r.total;
      const qty = v.price > 0 ? (isWholeShareAsset(v.p) ? Math.round(trim / v.price) : round8(trim / v.price)) : 0;
      const qtyText = qty > 0 ? `≈ ${formatQty(qty)} ${qtyWord(qty, v.p.pie === 'crypto')}` : 'under one share';
      const dilute = v.value / singleCap - r.total;
      moves.push({
        kind: 'TRIM',
        pie: v.p.pie,
        positionId: v.p.id,
        title: `${v.p.symbol} is ${(v.weight * 100).toFixed(1)}% — over the ${Math.round(singleCap * 100)}% cap`,
        detail: `Stop adding. Trim about ${formatMoney(trim)} (${qtyText}) to get back to ${Math.round(
          singleCap * 100,
        )}% — or let about ${formatMoney(dilute)} of new deposits elsewhere dilute it, if you'd rather not sell.`,
        proceeds: { amount: trim, account: v.p.account },
      });
    }
  }

  // 4. Positions with a target YOU set, drifted past the band inside their pie (only once the pie's
  //    numbers are real: no rough estimates or missing coin counts skewing the weights)
  const incomplete = (pie: PieId) => r.views.some((x) => x.p.pie === pie && (x.needsQty || x.estimated));
  for (const v of r.views) {
    if (v.p.pie === 'core' || v.watch || v.drift == null || v.p.targetPct == null || v.flags.overCap || incomplete(v.p.pie)) continue;
    if (v.drift < band - 1e-9) continue;
    const pieValue = r.pies[v.p.pie].value;
    const trim = v.value - (v.targetShare ?? 0) * pieValue;
    if (trim < RESTRUCTURE.capSlack) continue;
    moves.push({
      kind: 'REBALANCE',
      pie: v.p.pie,
      positionId: v.p.id,
      title: `${v.p.symbol} is ${pct(v.pieWeight)} of ${PIE_LABEL[v.p.pie].short.toLowerCase()} vs your ${pct(v.targetShare ?? 0)} target`,
      detail: `It's run ahead of the plan. Trim ~${formatMoney(trim)} to get back to target and put the gains where they work best — or point new money elsewhere until it drifts back.`,
      proceeds: { amount: trim, account: v.p.account },
    });
  }

  // 5. Altcoin cap
  if (r.crypto.altOver) {
    const flaggedAlts = r.flagged.filter((v) => v.isAlt).map((v) => v.p.symbol);
    moves.push({
      kind: 'TRIM',
      pie: 'crypto',
      title: `Altcoins are ${(r.crypto.altShare * 100).toFixed(1)}% — over the ${Math.round(altCap * 100)}% cap`,
      detail: `Trim about ${formatMoney(r.crypto.altExcess)} of altcoins${flaggedAlts.length ? `, starting with the flagged ones: ${flaggedAlts.join(', ')}` : ''}. Salvage can roll into BTC or the core.`,
      proceeds: { amount: r.crypto.altExcess, account: 'CRYPTO' },
    });
  }

  // 6. Profit-taking triggers: a GTC rung the price has already reached
  for (const v of r.views) {
    const hit = v.ladder?.filter((rung) => rung.reached && rung.qty > 0 && !rung.placed) ?? [];
    if (!hit.length) continue;
    const top = hit[hit.length - 1];
    const tax = trimTax(v, top.qty * v.price, rates, opts.now);
    moves.push({
      kind: 'PROFIT',
      pie: v.p.pie,
      positionId: v.p.id,
      title: `${v.p.symbol} is at ${v.multiple?.toFixed(2)}× — rung ${top.index + 1} (${top.mult}×) reached`,
      detail: `Take profits: sell ${formatQty(top.qty)} ${qtyWord(top.qty, v.p.pie === 'crypto')} ≈ ${formatMoney(top.qty * v.price)}${
        top.index === 0 ? ' — that recovers your whole stake (House Money)' : ''
      }.${tax.tax != null && v.p.account === 'TAXABLE' ? ` Est. tax ≈ ${formatMoney(tax.tax)} (${Math.round(tax.longShare * 100)}% long-term).` : ''}${waitNote(v.p, tax.longShare, opts.now)}`,
      proceeds: { amount: top.qty * v.price, account: v.p.account },
    });
  }

  // 7. Falling knives & dust
  for (const v of r.flagged) {
    moves.push({
      kind: 'TRIAGE',
      pie: v.p.pie,
      positionId: v.p.id,
      title: `Triage ${v.p.symbol}`,
      detail: `${capitalise(v.triage?.reasons.join(' · ') ?? 'flagged')}. Harvest the loss, set a bounce exit, or DCA only with conviction.`,
    });
  }

  // 8. Set-and-forget sell ladders not placed yet
  const unplaced = r.views.filter((v) => v.ladder?.some((rung) => !rung.placed && !rung.reached && rung.qty > 0));
  if (unplaced.length) {
    moves.push({
      kind: 'GTC',
      pie: unplaced[0].p.pie,
      positionId: unplaced[0].p.id,
      title: `Set GTC sell ladders on ${unplaced.length} ${unplaced.length === 1 ? 'position' : 'positions'}`,
      detail: `${unplaced.map((v) => v.p.symbol).join(', ')} — limit sells at 2× (recovers your stake), 3× and 4× (6× for bets). Set once, then forget.`,
    });
  }

  // 9. Missing numbers that unlock more help
  if (r.needsQty.length) {
    moves.push({
      kind: 'INFO',
      pie: r.needsQty[0].p.pie,
      positionId: r.needsQty[0].p.id,
      title: `Add how many you hold: ${r.needsQty.map((v) => v.p.symbol).join(', ')}`,
      detail: 'They count toward the pies once their shares or coins are in (Edit → lots).',
    });
  }
  if (r.costMissing.length) {
    moves.push({
      kind: 'INFO',
      pie: r.costMissing[0].p.pie,
      positionId: r.costMissing[0].p.id,
      title: `Add your average cost on ${r.costMissing.length} ${r.costMissing.length === 1 ? 'position' : 'positions'}`,
      detail: `${r.costMissing.map((v) => v.p.symbol).join(', ')} — unlocks gains, sell ladders, House Money and tax-aware trims.`,
    });
  }

  moves.push({ kind: 'ADD', pie: r.nextDollar.pie, title: r.nextDollar.label, detail: r.nextDollar.reason });
  return moves;
}

/** "Waiting 12 days makes it long-term" — only when the clock is close (≤ 30 days). */
function waitNote(p: Position, longShare: number, now: number): string {
  if (p.account !== 'TAXABLE' || longShare >= 1) return '';
  const clock = taxClock(p, now);
  return clock?.daysToNext != null && clock.daysToNext <= 30 ? ` Waiting ${clock.daysToNext} ${clock.daysToNext === 1 ? 'day' : 'days'} turns more of it long-term.` : '';
}

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
