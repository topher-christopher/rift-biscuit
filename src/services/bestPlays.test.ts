import { describe, expect, it } from 'vitest';
import {
  candidateWeight,
  cashPlanText,
  closestToEntry,
  comparePlays,
  matchesGoal,
  rankPlays,
  splitCash,
  type PlayCandidate,
} from './bestPlays';

const c = (symbol: string, over: Partial<PlayCandidate> = {}): PlayCandidate => ({
  symbol,
  name: symbol,
  badge: 'WARM_BISCUIT',
  badgeSource: 'auto',
  entryStrength: 0.5,
  qualityScore: 80,
  discountPct: 0.05,
  moat: 'WIDE',
  fit: 'FITS',
  confidence: 'high',
  bag: 'SMALL_BAG',
  daysSinceSecured: null,
  ...over,
});

describe('best plays — personal ranking', () => {
  it('three goals: best overall, add to my bags, something new', () => {
    const pool = [c('NVDA', { bag: 'SMALL_BAG' }), c('KO', { bag: 'FAT_BAG', badge: 'GOLDEN_BISCUIT', entryStrength: 2.2 }), c('V', { bag: 'WATCHLIST' }), c('MCO', { bag: null })];
    expect(pool.filter((x) => matchesGoal(x, 'add')).map((x) => x.symbol)).toEqual(['NVDA', 'KO']);
    expect(pool.filter((x) => matchesGoal(x, 'new')).map((x) => x.symbol)).toEqual(['V', 'MCO']);
    expect(pool.filter((x) => matchesGoal(x, 'best'))).toHaveLength(4);
    expect(rankPlays(pool, 'new').map((r) => r.c.symbol)).toEqual(['V', 'MCO']); // watchlist edges out a brand-new idea
  });

  it('a small bag beats a watchlist name beats a brand-new idea, all else equal', () => {
    const w = (bag: PlayCandidate['bag']) => candidateWeight(c('X', { bag }));
    expect(w('SMALL_BAG')).toBeGreaterThan(w('WATCHLIST'));
    expect(w('WATCHLIST')).toBeGreaterThan(w(null));
  });

  it('a fat bag is skipped unless it is a Golden Biscuit', () => {
    expect(candidateWeight(c('NVDA', { bag: 'FAT_BAG', badge: 'WARM_BISCUIT', entryStrength: 0.6 }))).toBe(0);
    expect(candidateWeight(c('NVDA', { bag: 'FAT_BAG', badge: 'GOLDEN_BISCUIT', entryStrength: 2.2 }))).toBeGreaterThan(0);
  });

  it('Buffett fit is computed, and it shapes the weight: Fits > Toss-up > Outside', () => {
    const w = (fit: PlayCandidate['fit']) => candidateWeight(c('X', { fit }));
    expect(w('FITS')).toBeGreaterThan(w('TOSS_UP'));
    expect(w('TOSS_UP')).toBeGreaterThan(w('OUTSIDE'));
    expect(w('OUTSIDE')).toBeGreaterThan(0);
  });

  it('eases off something you added in the last week', () => {
    expect(candidateWeight(c('X', { daysSinceSecured: 2 }))).toBeLessThan(candidateWeight(c('X', { daysSinceSecured: 30 })));
  });

  it('when nothing is on sale, lists the names closest to turning Warm', () => {
    const pool = [c('AAPL', { badge: 'STILL_BAKING', entryStrength: -0.5 }), c('V', { badge: 'STILL_BAKING', entryStrength: -0.2 })];
    expect(rankPlays(pool)).toHaveLength(0);
    const closest = closestToEntry(pool, { AAPL: { price: 230, dcaEntryPrice: 200 }, V: { price: 345, dcaEntryPrice: 330 } });
    expect(closest.map((x) => x.symbol)).toEqual(['V', 'AAPL']);
    expect(closest[0].dropNeeded).toBeCloseTo(1 - 330 / 345, 5);
  });
});

describe('splitting any amount', () => {
  it('splits the whole amount in whole dollars, favouring deeper discounts', () => {
    const plan = splitCash(500, [
      c('NVDA', { badge: 'GOLDEN_BISCUIT', entryStrength: 1.7, discountPct: 0.24 }),
      c('AMZN', { entryStrength: 0.8 }),
      c('KO', { entryStrength: 0.4, bag: null }),
    ]);
    expect(plan.lines.reduce((s, l) => s + l.amount, 0)).toBe(500);
    expect(plan.lines[0].symbol).toBe('NVDA');
    expect(plan.lines[0].reasons[0]).toBe('24% below fair');
    expect(plan.lines.every((l) => Number.isInteger(l.amount))).toBe(true);
  });

  it('works for any amount — no $100 default — and stores nothing', () => {
    expect(splitCash(0, [c('MSFT')]).lines).toHaveLength(0);
    expect(splitCash(12_345, [c('MSFT'), c('KO')]).total).toBe(12_345);
  });

  it('never allocates to Still Baking names, and reports skipped fat bags', () => {
    const plan = splitCash(300, [
      c('AAPL', { badge: 'STILL_BAKING', entryStrength: -0.6 }),
      c('NVDA', { bag: 'FAT_BAG', badge: 'WARM_BISCUIT', entryStrength: 0.6 }),
      c('MSFT'),
    ]);
    expect(plan.lines.map((l) => l.symbol)).toEqual(['MSFT']);
    expect(plan.skipped).toEqual([
      { symbol: 'AAPL', reason: 'still-baking' },
      { symbol: 'NVDA', reason: 'fat-bag' },
    ]);
  });

  it('respects the goal', () => {
    const pool = [c('NVDA', { bag: 'SMALL_BAG' }), c('MCO', { bag: null })];
    expect(splitCash(200, pool, { goal: 'new' }).lines.map((l) => l.symbol)).toEqual(['MCO']);
    expect(splitCash(200, pool, { goal: 'add' }).lines.map((l) => l.symbol)).toEqual(['NVDA']);
  });

  it('drops tickets below the minimum instead of suggesting $3 buys', () => {
    const plan = splitCash(60, [c('A', { badge: 'GOLDEN_BISCUIT', entryStrength: 2 }), c('B'), c('C'), c('D')]);
    expect(plan.lines.every((l) => l.amount >= 25)).toBe(true);
    expect(plan.lines.reduce((s, l) => s + l.amount, 0)).toBe(60);
  });

  it('nothing on sale is a calm outcome, not an error', () => {
    const plan = splitCash(250, [c('AAPL', { badge: 'STILL_BAKING', entryStrength: -0.4 })]);
    expect(plan.lines).toHaveLength(0);
    expect(plan.message).toMatch(/keep your cash dry/);
  });

  it('copyable plan text names the app and the tier', () => {
    const text = cashPlanText(splitCash(500, [c('NVDA', { badge: 'GOLDEN_BISCUIT', entryStrength: 2.5 })]), new Date(2026, 11, 9));
    expect(text).toMatch(/^Risk It for the Biscuit · Cash plan · \$500 · Dec 9, 2026/);
    expect(text).toMatch(/\$500 NVDA — Golden/);
  });
});

describe('Compare two plays', () => {
  it('too close to call → 50/50', () => {
    const r = comparePlays(c('NVDA'), c('SOL', { entryStrength: 0.52 }));
    expect(r.shareA).toBe(0.5);
    expect(r.verdict).toMatch(/Too close to call/);
  });

  it('a clear winner gets the bigger slice, with reasons', () => {
    const r = comparePlays(c('NVDA', { badge: 'GOLDEN_BISCUIT', entryStrength: 1.8, discountPct: 0.22 }), c('SOL', { fit: 'OUTSIDE', moat: 'NARROW' }));
    expect(r.shareA!).toBeGreaterThan(0.55);
    expect(r.verdict).toMatch(/^NVDA gets the bigger slice/);
    expect(r.verdict).toMatch(/deeper on sale/);
    expect(r.rows.find((row) => row.label === 'Buffett fit')?.better).toBe('a');
  });

  it('a fat bag or Still Baking side hands everything to the other; both → keep the cash dry', () => {
    const r = comparePlays(c('KO', { bag: 'FAT_BAG' }), c('PEP'));
    expect(r.shareA).toBe(0);
    expect(r.verdict).toMatch(/KO is already a fat bag/);
    const none = comparePlays(c('A', { badge: 'STILL_BAKING', entryStrength: -1 }), c('B', { badge: 'STILL_BAKING', entryStrength: -1 }));
    expect(none.shareA).toBeNull();
    expect(none.verdict).toMatch(/Keep the cash dry/);
  });

  it('offers the suggested split alongside all-A, 50/50 and all-B', () => {
    const r = comparePlays(c('NVDA', { badge: 'GOLDEN_BISCUIT', entryStrength: 1.4 }), c('KO'));
    const keys = r.options.map((o) => o.key);
    expect(keys).toContain('all-a');
    expect(keys).toContain('even');
    expect(keys).toContain('all-b');
    if (r.shareA != null && ![0, 0.5, 1].includes(r.shareA)) expect(keys).toContain('split');
  });
});
