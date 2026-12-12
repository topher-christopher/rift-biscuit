import { describe, expect, it } from 'vitest';
import type { Badge } from '../types';
import type { Position, PortfolioData, PriceQuote, RoleTag, Tranche } from '../types/portfolio';
import { m1Split, planCash, planText, reinvestPlan, type EntryRead } from './cashPlanner';
import { DEFAULT_GUARDRAILS, evaluatePortfolio } from './restructureEngine';

const buy = (shares: number, price: number | null): Tranche => ({ id: `${shares}-${price}`, date: '2026-01-05', shares, price, side: 'BUY' });

function pos(symbol: string, pie: Position['pie'], tranches: Tranche[], over: Partial<Position> = {}): Position {
  const role: RoleTag = pie === 'core' ? 'CORE_INDEX' : pie === 'stocks' ? 'AI_GROWTH' : symbol === 'BTC' || symbol === 'ETH' ? 'CRYPTO_ANCHOR' : 'ASYMMETRIC_BET';
  return {
    id: symbol,
    symbol,
    name: symbol,
    pie,
    account: pie === 'crypto' ? 'CRYPTO' : symbol === 'SCHG' || pie === 'stocks' ? 'TAXABLE' : 'ROTH',
    role,
    coreBucket: null,
    coingeckoId: null,
    tranches,
    plannedTranches: 3,
    targetAmount: null,
    manualPrice: null,
    gtcPlaced: [],
    addedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const data = (positions: Position[], g: Partial<PortfolioData['guardrails']> = {}): PortfolioData => ({ version: 1, positions, guardrails: { ...DEFAULT_GUARDRAILS, ...g } });
const at = (prices: Record<string, number>): Record<string, PriceQuote> =>
  Object.fromEntries(Object.entries(prices).map(([id, price]) => [id, { price, source: 'live' as const }]));
const read = (badge: Badge, discount = 0.2): EntryRead => ({ badge, entryStrength: 1.5, discountPct: discount, label: `${badge} read`, warmPrice: null, goldenPrice: null });

const CORE_PRICES = { SCHG: 30, VT: 130, SWPPX: 17, SCHO: 25 };
/** A core of the given dollar values, at realistic share prices. */
const core = (schg: number, vt: number, swppx: number, scho: number) => [
  pos('SCHG', 'core', schg ? [buy(schg / 30, 30)] : []),
  pos('VT', 'core', vt ? [buy(vt / 130, 130)] : []),
  pos('SWPPX', 'core', swppx ? [buy(swppx / 17, 17)] : []),
  pos('SCHO', 'core', scho ? [buy(scho / 25, 25)] : []),
];

describe('M1 dynamic split', () => {
  it('fills post-deposit gaps in proportion to how underweight each slice is', () => {
    const s = m1Split({ a: 700, b: 300 }, { a: 0.5, b: 0.5 }, 200);
    // after = 1,200 → a wants 600 (over), b wants 600 (gap 300) → all 200 to b
    expect(s).toEqual({ a: 0, b: 200 });
    const even = m1Split({ a: 0, b: 0 }, { a: 0.75, b: 0.25 }, 100);
    expect(even.a).toBeCloseTo(75);
    expect(even.a + even.b).toBeCloseTo(100);
  });
});

describe('Got spare cash? — the planner', () => {
  it('Core Catch-Up: $50 goes to the most underweight core bucket in whole shares; Roth leftovers sweep into SWPPX', () => {
    // Unfunded core, $5,000 of stocks → risk 100% → everything to the core
    const r = evaluatePortfolio(data([...core(0, 0, 0, 0), pos('NVDA', 'stocks', [buy(30, 160)])]), at({ ...CORE_PRICES, NVDA: 160 }));
    const plan = planCash(r, 50, { entries: { NVDA: read('GOLDEN_BISCUIT') } });
    expect(plan.pieSplit.core).toBeCloseTo(50, 0);
    expect(plan.lines.map((l) => l.symbol)).toEqual(['SCHG', 'SWPPX']);
    expect(plan.lines[0]).toMatchObject({ qty: 1, amount: 30, whole: true, account: 'TAXABLE' });
    expect(plan.lines[1]).toMatchObject({ amount: 20, whole: false, account: 'ROTH' });
    expect(plan.notes.join(' ')).toMatch(/Core Catch-Up/);
    expect(plan.byAccount).toEqual({ TAXABLE: 30, ROTH: 20 });
  });

  it('inside the risk sleeve: a Golden entry beats a Warm one with the same gap; still-baking names wait', () => {
    const r = evaluatePortfolio(
      data([...core(45000, 30000, 15000, 10000), pos('AMZN', 'stocks', [buy(1, 200)]), pos('META', 'stocks', [buy(1, 200)]), pos('NOW', 'stocks', [buy(1, 200)])], { fractionalStocks: true }),
      at({ ...CORE_PRICES, AMZN: 200, META: 200, NOW: 200 }),
    );
    // $90 can't fill every gap, so the entry tilt decides: META (Golden) gets the bigger share
    const plan = planCash(r, 90, { mode: 'risk', fractionalStocks: true, entries: { AMZN: read('WARM_BISCUIT', 0.02), META: read('GOLDEN_BISCUIT'), NOW: read('STILL_BAKING', -0.2) } });
    const amt = (s: string) => plan.lines.find((l) => l.symbol === s)?.amount ?? 0;
    expect(amt('META')).toBeGreaterThan(amt('AMZN') * 2);
    expect(amt('NOW')).toBe(0);
    expect(amt('META') + amt('AMZN')).toBeCloseTo(90, 0);
    // More cash still leans to META, but AMZN gets some too; nothing waits on the still-baking name
    const big = planCash(r, 300, { mode: 'risk', fractionalStocks: true, entries: { AMZN: read('WARM_BISCUIT', 0.02), META: read('GOLDEN_BISCUIT'), NOW: read('STILL_BAKING', -0.2) } });
    const bigAmt = (s: string) => big.lines.find((l) => l.symbol === s)?.amount ?? 0;
    expect(bigAmt('META')).toBeGreaterThan(bigAmt('AMZN'));
    expect(bigAmt('AMZN')).toBeGreaterThan(0);
    expect(big.leftover).toBeLessThan(1);
    expect(plan.lines.find((l) => l.symbol === 'META')?.reasons[0]).toBe('GOLDEN_BISCUIT read');
  });

  it('watchlist names are first-buy candidates; over-cap names are skipped', () => {
    const r = evaluatePortfolio(
      data([...core(45000, 30000, 15000, 10000), pos('EAT', 'stocks', [buy(50, 130)]), pos('INTU', 'stocks', [], { watch: true })]),
      at({ ...CORE_PRICES, EAT: 130, INTU: 650 }),
    );
    expect(r.views.find((v) => v.p.id === 'EAT')?.flags.overCap).toBe(true);
    const plan = planCash(r, 1000, { mode: 'risk', entries: { EAT: read('GOLDEN_BISCUIT'), INTU: read('WARM_BISCUIT') } });
    expect(plan.lines.map((l) => l.symbol)).toEqual(['INTU']);
    expect(plan.lines[0]).toMatchObject({ qty: 1, watch: true });
    expect(plan.lines[0].reasons.join(' ')).toMatch(/watchlist — first buy/);
  });

  it('whole shares: a cheap stock never wins just because it fits — you save toward the best one instead', () => {
    const r = evaluatePortfolio(
      data([...core(45000, 30000, 15000, 10000), pos('META', 'stocks', [], { watch: true, targetPct: 90 }), pos('IOVA', 'stocks', [buy(10, 3)], { targetPct: 10 })]),
      at({ ...CORE_PRICES, META: 560, IOVA: 3 }),
    );
    const plan = planCash(r, 50, { mode: 'risk', entries: { META: read('GOLDEN_BISCUIT') } });
    expect(plan.lines).toHaveLength(0);
    expect(plan.savingToward).toEqual({ symbol: 'META', price: 560 });
    expect(plan.notes.join(' ')).toMatch(/saving toward 1 share of META/);
    // With fractional shares on, the same $50 goes straight to META
    const frac = planCash(r, 50, { mode: 'risk', fractionalStocks: true, entries: { META: read('GOLDEN_BISCUIT') } });
    expect(frac.lines[0]).toMatchObject({ symbol: 'META', amount: 50, whole: false });
  });

  it('a trim’s proceeds are reinvested inside the same account', () => {
    const r = evaluatePortfolio(
      data([...core(5500, 3000, 500, 1000), pos('NVDA', 'stocks', [buy(1, 150)]), pos('BTC', 'crypto', [buy(0.01, 60000)])]),
      at({ ...CORE_PRICES, NVDA: 150, BTC: 60000 }),
    );
    const plan = reinvestPlan(r, 1000, 'ROTH');
    expect(plan.lines.length).toBeGreaterThan(0);
    expect(plan.lines.every((l) => l.account === 'ROTH')).toBe(true);
    expect(plan.lines.map((l) => l.symbol)).toContain('VT');
  });

  it('positions without a known amount, and amounts under $1, are left alone; the plan copies as text', () => {
    const r = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), pos('AIOZ', 'crypto', [])]), at({ ...CORE_PRICES, AIOZ: 0.06 }));
    expect(planCash(r, 0.5).lines).toHaveLength(0);
    const plan = planCash(r, 100, { mode: 'risk' });
    expect(plan.lines.some((l) => l.symbol === 'AIOZ')).toBe(false);
    const text = planText(planCash(r, 100, { mode: 'core' }), new Date(2026, 11, 12));
    expect(text).toMatch(/^Risk It for the Biscuit · Spare cash \$100\.00 · Dec 12, 2026/);
    expect(text).toMatch(/Not financial advice/);
  });
});
