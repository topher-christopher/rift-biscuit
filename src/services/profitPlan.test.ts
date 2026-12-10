import { describe, expect, it } from 'vitest';
import type { Hold } from '../types';
import { longTermDate, PROFIT, profitPlan, taxMath } from './profitPlan';

const NOW = Date.UTC(2026, 11, 9, 17);
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString().slice(0, 10);

type H = Pick<Hold, 'bag' | 'entryPrice' | 'boughtAt' | 'forever'>;
const hold = (over: Partial<H> = {}): H => ({ bag: 'SMALL_BAG', entryPrice: 100, boughtAt: daysAgo(500), forever: false, ...over });
const ev = (price: number, fairPrice: number | null = 100, moat: 'FORTRESS' | 'WIDE' | 'NARROW' = 'WIDE', kind: 'stock' | 'crypto' = 'stock') => ({
  symbol: 'T',
  kind,
  price,
  fairPrice,
  moat,
});
const plan = (h: H, e: ReturnType<typeof ev>) => profitPlan({ hold: h, ev: e, taxShortPct: 24, taxLongPct: 15, now: NOW });

describe('tax math', () => {
  it('extra tax from selling early, and the pullback that would make it worth it', () => {
    // $200 now, $100 entry: extra tax = 9% × $100 gain = $9 per share = 4.5% of the sale.
    // Waiting nets P′(0.85) + $15; selling now nets $176 → P′ = $189.41 → 5.3% drop.
    const t = taxMath(200, 100, 24, 15)!;
    expect(t.extraTaxShare).toBeCloseTo(0.045, 5);
    expect(t.breakEvenDrop).toBeCloseTo(1 - 161 / 0.85 / 200, 5);
    expect(taxMath(90, 100, 24, 15)).toBeNull(); // no gain, no tax
  });

  it('long-term starts the day after one year', () => {
    expect(longTermDate('2026-01-15')).toBe('2027-01-16');
    expect(PROFIT.longTermDays).toBe(366);
  });
});

describe('profit plan', () => {
  it('a forever hold never gets trim suggestions', () => {
    const p = plan(hold({ forever: true }), ev(400));
    expect(p.status).toBe('FOREVER');
    expect(p.headline).toMatch(/forever/);
  });

  it('without an entry price it still shows the valuation ladder (from fair price)', () => {
    const p = plan(hold({ entryPrice: null }), ev(130));
    expect(p.status).toBe('NO_ENTRY');
    expect(p.tag).toBe('Trim zone'); // WIDE first trim at +25% over fair
    expect(p.rungs.map((r) => r.key)).toEqual(['stretched', 'overheated']);
    expect(p.gainPct).toBeNull();
  });

  it('underwater: nothing to take', () => {
    expect(plan(hold(), ev(90)).status).toBe('UNDERWATER');
  });

  it('let it ride until the price is stretched past fair value', () => {
    const p = plan(hold(), ev(115));
    expect(p.status).toBe('RIDE');
    expect(p.headline).toMatch(/^Let it ride/);
  });

  it('better moats get more room before the first trim', () => {
    const level = (moat: 'FORTRESS' | 'WIDE' | 'NARROW') => plan(hold(), ev(100, 100, moat)).rungs.find((r) => r.key === 'stretched')!.price;
    expect(level('FORTRESS')).toBeGreaterThan(level('WIDE'));
    expect(level('WIDE')).toBeGreaterThan(level('NARROW'));
  });

  it('long-term and stretched → trim some and let the rest ride; house money shown', () => {
    const p = plan(hold({ entryPrice: 60 }), ev(130));
    expect(p.status).toBe('TRIM');
    expect(p.headline).toMatch(/trim about 15–20%/i);
    expect(p.houseMoneyShare).toBeCloseTo(60 / 130, 5);
    expect(p.rungs.find((r) => r.key === 'house')).toMatchObject({ price: 120, reached: true });
    expect(p.bullets.join(' ')).toMatch(/take out your original stake/);
  });

  it('held under a year and merely stretched → wait for long-term rates', () => {
    const p = plan(hold({ boughtAt: daysAgo(200) }), ev(130));
    expect(p.status).toBe('WAIT_LONG_TERM');
    expect(p.daysToLongTerm).toBe(366 - 200);
    expect(p.tax).not.toBeNull();
    expect(p.bullets.join(' ')).toMatch(/extra tax/);
  });

  it('within a month of long-term → always wait', () => {
    const p = plan(hold({ entryPrice: 50, boughtAt: daysAgo(350) }), ev(170));
    expect(p.status).toBe('WAIT_LONG_TERM');
    expect(p.tag).toBe('Long-term in 16d');
  });

  it('rocketed into overheated territory under a year → trimming beats waiting, even after tax', () => {
    const p = plan(hold({ entryPrice: 50, boughtAt: daysAgo(120) }), ev(160));
    expect(p.status).toBe('TRIM_SHORT_OK');
    expect(p.tax!.breakEvenDrop).toBeLessThan(PROFIT.shortTermTrimMaxBreakEven);
  });

  it('crypto levels are measured from the 200-day average (Mayer Multiple)', () => {
    const p = plan(hold({ entryPrice: null }), ev(150, 100, 'WIDE', 'crypto'));
    expect(p.rungs[0].note).toMatch(/200-day average/);
    expect(p.rungs[0].price).toBeCloseTo(160, 5);
  });

  it('never needs or produces a quantity or dollar balance', () => {
    const p = plan(hold({ entryPrice: 60 }), ev(130));
    expect(JSON.stringify(p)).not.toMatch(/quantity|shares|balance|value"/);
  });
});
