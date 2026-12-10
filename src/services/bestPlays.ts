// Best plays for YOU: the same market facts as the Warming Tray, re-ranked with what you already
// own (watchlist / small bag / fat bag), how well each name fits Buffett's playbook, and when you
// last added. Three goals:
//   best — anything on sale, your holds and the quality list together
//   add  — only what you already own (DCA your best bags)
//   new  — only names you don't own yet (watchlist + quality list)
//
// Also: splitCash() turns any amount into a split (the amount is never stored), and
// comparePlays() puts two plays head to head ("NVDA, SOL, or 50/50?").
import { formatPct } from '../lib/format';
import { clamp } from '../lib/stats';
import type { BagSize, Badge, Evaluation, FitVerdict, Moat } from '../types';

export interface PlayCandidate {
  symbol: string;
  name: string;
  badge: Badge;
  badgeSource: Evaluation['badgeSource'];
  entryStrength: number;
  qualityScore: number;
  discountPct: number | null;
  moat: Moat;
  fit: FitVerdict;
  confidence: Evaluation['confidence'];
  /** null = you don't hold it (a quality-list idea) */
  bag: BagSize | null;
  /** Days since you last tapped "Secured the Biscuit" (null = never) */
  daysSinceSecured: number | null;
}

export type Goal = 'best' | 'add' | 'new';

export const PLAYS = {
  badgeMult: { BLUE_RIBBON: 3, GOLDEN_BISCUIT: 2, WARM_BISCUIT: 1, STILL_BAKING: 0 } as Record<Badge, number>,
  /** Bag multipliers. A FAT_BAG only counts when the price earns a Blue Ribbon. */
  bagMult: { NEW: 1, WATCHLIST: 1.1, SMALL_BAG: 1.2, FAT_BAG_RIBBON: 0.5 },
  fitMult: { FITS: 1, TOSS_UP: 0.85, OUTSIDE: 0.6 } as Record<FitVerdict, number>,
  /** Added within this many days → spread entries over time */
  recentDays: 7,
  recentMult: 0.8,
  minTicket: 25,
  maxPositions: 5,
  /** Compare: a suggested share within this of 50% (after rounding to 5%) is called a tie. */
  compareTie: 0.05,
} as const;

export type SkipReason = 'still-baking' | 'fat-bag';

/** Personal weight. 0 = skip. */
export function candidateWeight(c: PlayCandidate): number {
  const badge = PLAYS.badgeMult[c.badge];
  if (!badge) return 0;
  let bag: number = PLAYS.bagMult.NEW;
  if (c.bag === 'WATCHLIST') bag = PLAYS.bagMult.WATCHLIST;
  else if (c.bag === 'SMALL_BAG') bag = PLAYS.bagMult.SMALL_BAG;
  else if (c.bag === 'FAT_BAG') {
    if (c.badge !== 'BLUE_RIBBON') return 0;
    bag = PLAYS.bagMult.FAT_BAG_RIBBON;
  }
  const depth = clamp(c.entryStrength, 0.1, 3);
  const quality = 0.5 + clamp(c.qualityScore, 0, 100) / 200;
  const recent = c.daysSinceSecured != null && c.daysSinceSecured < PLAYS.recentDays ? PLAYS.recentMult : 1;
  return badge * depth * quality * bag * recent * PLAYS.fitMult[c.fit];
}

export function skipReason(c: PlayCandidate): SkipReason | null {
  if (c.badge === 'STILL_BAKING') return 'still-baking';
  if (c.bag === 'FAT_BAG' && c.badge !== 'BLUE_RIBBON') return 'fat-bag';
  return null;
}

export function matchesGoal(c: PlayCandidate, goal: Goal): boolean {
  if (goal === 'add') return c.bag === 'SMALL_BAG' || c.bag === 'FAT_BAG';
  if (goal === 'new') return c.bag === null || c.bag === 'WATCHLIST';
  return true;
}

export const GOAL_TEXT: Record<Goal, { label: string; hint: string }> = {
  best: { label: 'Best overall', hint: 'Everything you own, watch or could own' },
  add: { label: 'My bags', hint: 'DCA what you already own (small and fat bags)' },
  new: { label: 'New ideas', hint: 'Names you don’t own yet — your watchlist and the quality list' },
};

const TIER_SHORT: Record<Badge, string> = {
  BLUE_RIBBON: 'Blue Ribbon',
  GOLDEN_BISCUIT: 'Golden',
  WARM_BISCUIT: 'Warm',
  STILL_BAKING: 'Still baking',
};
export const BAG_TEXT: Record<BagSize, string> = { WATCHLIST: 'Watchlist', SMALL_BAG: 'Small bag', FAT_BAG: 'Fat bag' };
const FIT_SHORT: Record<FitVerdict, string> = { FITS: 'fits Buffett', TOSS_UP: 'Buffett toss-up', OUTSIDE: 'outside Buffett — kept small' };

/** Short reasons shown under each play. */
export function reasonsFor(c: PlayCandidate): string[] {
  const out: string[] = [];
  if (c.badgeSource === 'dream') {
    out.push(c.badge === 'BLUE_RIBBON' ? 'at your Dream Entry' : 'near your Dream Entry');
  } else if (c.discountPct != null && c.discountPct > 0.005) {
    out.push(`${formatPct(c.discountPct * 100, 0, false)} below fair`);
  } else {
    out.push('about fair — routine add');
  }
  if (c.bag === 'SMALL_BAG') out.push('building your small bag');
  else if (c.bag === 'WATCHLIST') out.push('on your watchlist');
  else if (c.bag === 'FAT_BAG') out.push('fat bag — Blue Ribbon only');
  else out.push('new idea');
  if (c.fit !== 'FITS' || c.moat === 'FORTRESS') out.push(c.fit === 'FITS' ? 'fortress moat' : FIT_SHORT[c.fit]);
  if (c.daysSinceSecured != null && c.daysSinceSecured < PLAYS.recentDays) {
    out.push(c.daysSinceSecured === 0 ? 'added today — easing off' : `added ${c.daysSinceSecured}d ago — easing off`);
  }
  return out;
}

export interface RankedPlay {
  c: PlayCandidate;
  weight: number;
  reasons: string[];
}

/** Everything worth buying for this goal, best first. */
export function rankPlays(candidates: PlayCandidate[], goal: Goal = 'best'): RankedPlay[] {
  return candidates
    .filter((c) => matchesGoal(c, goal))
    .map((c) => ({ c, weight: candidateWeight(c), reasons: reasonsFor(c) }))
    .filter((x) => x.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

/** When nothing is on sale: the names closest to turning Warm (fine for routine adds). */
export function closestToEntry(
  candidates: PlayCandidate[],
  evaluations: Record<string, Pick<Evaluation, 'price' | 'dcaEntryPrice'>>,
  goal: Goal = 'best',
  n = 3,
): Array<{ symbol: string; dropNeeded: number; price: number }> {
  return candidates
    .filter((c) => matchesGoal(c, goal) && c.badge === 'STILL_BAKING' && c.fit !== 'OUTSIDE')
    .map((c) => {
      const ev = evaluations[c.symbol];
      return ev?.dcaEntryPrice ? { symbol: c.symbol, price: ev.dcaEntryPrice, dropNeeded: 1 - ev.dcaEntryPrice / ev.price } : null;
    })
    .filter((x): x is { symbol: string; dropNeeded: number; price: number } => Boolean(x && x.dropNeeded > 0))
    .sort((a, b) => a.dropNeeded - b.dropNeeded)
    .slice(0, n);
}

// ---------------- splitting any amount ----------------

export interface CashLine {
  symbol: string;
  name: string;
  amount: number;
  share: number;
  badge: Badge;
  bag: BagSize | null;
  reasons: string[];
}

export interface CashPlan {
  total: number;
  lines: CashLine[];
  skipped: Array<{ symbol: string; reason: SkipReason }>;
  message: string | null;
}

export const NOTHING_ON_SALE =
  'No biscuits today — let the dough rise and keep your cash dry. Holding cash is a position too; Buffett happily waited years for fat pitches.';

export function splitCash(
  total: number,
  candidates: PlayCandidate[],
  { minTicket = PLAYS.minTicket, maxPositions = PLAYS.maxPositions, goal = 'best' as Goal } = {},
): CashPlan {
  const amount = Math.floor(total);
  const inGoal = candidates.filter((c) => matchesGoal(c, goal));
  const skipped = inGoal.filter((c) => c.bag && c.bag !== 'WATCHLIST' && skipReason(c)).map((c) => ({ symbol: c.symbol, reason: skipReason(c)! }));
  if (!Number.isFinite(amount) || amount <= 0) return { total: 0, lines: [], skipped, message: null };

  let pool = rankPlays(inGoal, 'best').slice(0, maxPositions);
  if (!pool.length) return { total: amount, lines: [], skipped, message: NOTHING_ON_SALE };

  // Drop the weakest ideas until every ticket is worth placing.
  while (pool.length > 1) {
    const sum = pool.reduce((s, x) => s + x.weight, 0);
    const smallest = pool[pool.length - 1];
    if ((amount * smallest.weight) / sum >= minTicket) break;
    pool = pool.slice(0, -1);
  }

  const sum = pool.reduce((s, x) => s + x.weight, 0);
  const lines: CashLine[] = pool.map(({ c, weight, reasons }) => ({
    symbol: c.symbol,
    name: c.name,
    amount: Math.floor((amount * weight) / sum),
    share: weight / sum,
    badge: c.badge,
    bag: c.bag,
    reasons,
  }));
  const remainder = amount - lines.reduce((s, l) => s + l.amount, 0);
  if (lines.length) lines[0].amount += remainder;
  return { total: amount, lines, skipped, message: null };
}

export function cashPlanText(plan: CashPlan, now = new Date()): string {
  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const money = (n: number) => `$${n.toLocaleString('en-US')}`;
  if (!plan.lines.length) return `Risk It for the Biscuit · ${money(plan.total)} · ${date}\nNo biscuits today — keep the cash dry.`;
  const rows = plan.lines.map((l) => `• ${money(l.amount)} ${l.symbol} — ${TIER_SHORT[l.badge]} (${l.reasons.join(', ')})`);
  return [
    `Risk It for the Biscuit · Cash plan · ${money(plan.total)} · ${date}`,
    ...rows,
    'Ideas, not orders. Check the live price before you buy. Not financial advice.',
  ].join('\n');
}

// ---------------- Compare two plays ----------------

export interface CompareOption {
  key: 'all-a' | 'split' | 'even' | 'all-b';
  label: string;
  shareA: number;
}

export interface CompareRow {
  label: string;
  a: string;
  b: string;
  /** which side wins this row (null = tie / not comparable) */
  better: 'a' | 'b' | null;
}

export interface Comparison {
  /** Suggested share for A (0..1, rounded to 5%). null = keep the cash dry. */
  shareA: number | null;
  verdict: string;
  rows: CompareRow[];
  options: CompareOption[];
}

const MOAT_RANK: Record<Moat, number> = { FORTRESS: 3, WIDE: 2, NARROW: 1 };
const MOAT_TEXT: Record<Moat, string> = { FORTRESS: 'Fortress', WIDE: 'Wide', NARROW: 'Narrow' };
const FIT_RANK: Record<FitVerdict, number> = { FITS: 3, TOSS_UP: 2, OUTSIDE: 1 };
const FIT_TEXT: Record<FitVerdict, string> = { FITS: 'Fits', TOSS_UP: 'Toss-up', OUTSIDE: 'Outside' };
const TIER_RANK: Record<Badge, number> = { STILL_BAKING: 0, WARM_BISCUIT: 1, GOLDEN_BISCUIT: 2, BLUE_RIBBON: 3 };

const cmp = (a: number, b: number, eps = 0): 'a' | 'b' | null => (a > b + eps ? 'a' : b > a + eps ? 'b' : null);
const bagNeed = (p: BagSize | null) => (p === 'SMALL_BAG' ? 3 : p === 'WATCHLIST' ? 2 : p === null ? 2 : 0);

function discountLabel(c: PlayCandidate): string {
  if (c.discountPct == null) return '—';
  if (Math.abs(c.discountPct) < 0.01) return 'at fair';
  return `${formatPct(c.discountPct * 100, 0, false)} ${c.discountPct > 0 ? 'below' : 'above'}`;
}

export function comparePlays(a: PlayCandidate, b: PlayCandidate): Comparison {
  const wa = candidateWeight(a);
  const wb = candidateWeight(b);

  const rows: CompareRow[] = [
    { label: 'Tier', a: TIER_SHORT[a.badge], b: TIER_SHORT[b.badge], better: cmp(TIER_RANK[a.badge], TIER_RANK[b.badge]) },
    {
      label: 'vs fair price',
      a: discountLabel(a),
      b: discountLabel(b),
      better: a.discountPct != null && b.discountPct != null ? cmp(a.entryStrength, b.entryStrength, 0.05) : null,
    },
    { label: 'Buffett fit', a: FIT_TEXT[a.fit], b: FIT_TEXT[b.fit], better: cmp(FIT_RANK[a.fit], FIT_RANK[b.fit]) },
    { label: 'Moat', a: MOAT_TEXT[a.moat], b: MOAT_TEXT[b.moat], better: cmp(MOAT_RANK[a.moat], MOAT_RANK[b.moat]) },
    { label: 'Quality', a: `${a.qualityScore}/100`, b: `${b.qualityScore}/100`, better: cmp(a.qualityScore, b.qualityScore, 2) },
    {
      label: 'Your bag',
      a: a.bag ? BAG_TEXT[a.bag] : 'Not held',
      b: b.bag ? BAG_TEXT[b.bag] : 'Not held',
      better: cmp(bagNeed(a.bag), bagNeed(b.bag)),
    },
  ];

  const options = (shareA: number | null): CompareOption[] => {
    const list: CompareOption[] = [
      { key: 'all-a', label: `All ${a.symbol}`, shareA: 1 },
      { key: 'even', label: '50 / 50', shareA: 0.5 },
      { key: 'all-b', label: `All ${b.symbol}`, shareA: 0 },
    ];
    if (shareA != null && ![0, 0.5, 1].includes(shareA)) {
      list.splice(1, 0, { key: 'split', label: `${Math.round(shareA * 100)} / ${Math.round((1 - shareA) * 100)}`, shareA });
    }
    return list;
  };

  if (wa === 0 && wb === 0) {
    const why = (c: PlayCandidate) => (skipReason(c) === 'fat-bag' ? `${c.symbol} is already a fat bag` : `${c.symbol} is still baking`);
    return {
      shareA: null,
      verdict: `Neither is ready — ${why(a)} and ${why(b)}. Keep the cash dry; a better entry will come.`,
      rows,
      options: options(null),
    };
  }
  if (wa === 0 || wb === 0) {
    const [win, lose] = wa > 0 ? [a, b] : [b, a];
    const why = skipReason(lose) === 'fat-bag' ? 'is already a fat bag for you' : 'is still baking';
    return {
      shareA: wa > 0 ? 1 : 0,
      verdict: `${lose.symbol} ${why} — put the whole amount into ${win.symbol}, or keep it dry if ${win.symbol} doesn’t excite you.`,
      rows,
      options: options(wa > 0 ? 1 : 0),
    };
  }

  const raw = wa / (wa + wb);
  const shareA = Math.round(raw * 20) / 20;
  // 45/55 or closer is a coin-flip; 60/40 and beyond gets a winner (matching the cash split).
  if (Math.abs(shareA - 0.5) <= PLAYS.compareTie + 1e-9) {
    return {
      shareA: 0.5,
      verdict: `Too close to call — ${a.symbol} and ${b.symbol} are similarly good entries for you right now, so a 50/50 split is perfectly sensible.`,
      rows,
      options: options(0.5),
    };
  }
  const [win, lose, winSide] = raw > 0.5 ? [a, b, 'a' as const] : [b, a, 'b' as const];
  const edges = rows.filter((r) => r.better === winSide).map((r) => r.label.toLowerCase());
  const edgeText: string[] = [];
  if (edges.includes('vs fair price') || edges.includes('tier')) edgeText.push('it’s deeper on sale');
  if (edges.includes('buffett fit') || edges.includes('moat') || edges.includes('quality')) edgeText.push('the business is stronger');
  if (edges.includes('your bag')) edgeText.push(win.bag === 'SMALL_BAG' ? 'you’re still building it' : 'you have room for it');
  const because = edgeText.length ? ` because ${edgeText.join(' and ')}` : '';
  const winPct = Math.round((winSide === 'a' ? shareA : 1 - shareA) * 100);
  if (winPct >= 100) {
    return { shareA, verdict: `${win.symbol} is the clear winner${because} — putting the whole amount there makes sense.`, rows, options: options(shareA) };
  }
  return {
    shareA,
    verdict: `${win.symbol} gets the bigger slice (${winPct}%)${because}. ${lose.symbol} still earns a smaller bite if you like a little of both.`,
    rows,
    options: options(shareA),
  };
}
