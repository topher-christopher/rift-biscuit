import { describe, expect, it } from 'vitest';
import { DAY_MS, startOfDay } from '../lib/stats';
import type { AssetMeta, AssetSnapshot, Fundamentals } from '../types';
import { BUFFETT, buffettFit, moatCheck } from './buffett';

const NOW = Date.UTC(2026, 11, 9, 17);
const ten = (v: number) => Array.from({ length: 10 }, () => v);

function snap(f: Fundamentals | undefined, kind: 'stock' | 'crypto' = 'stock', dailyMove = 0.004): AssetSnapshot {
  const today = startOfDay(NOW);
  return {
    symbol: 'T',
    kind,
    price: 100,
    change1dPct: 0,
    change7dPct: 0,
    high52w: 110,
    low52w: 90,
    history: Array.from({ length: 260 }, (_, i) => ({ t: today - (259 - i) * DAY_MS, close: 100 * (1 + (i % 2 ? dailyMove : -dailyMove)) })),
    fundamentals: f,
    fetchedAt: NOW,
    source: 'live',
  };
}

const meta = (over: Partial<AssetMeta> = {}): AssetMeta => ({
  symbol: 'T',
  name: 'Test',
  kind: 'stock',
  conviction: 'core',
  defaultMoat: 'WIDE',
  moatSources: ['network', 'switching'],
  since: 1900,
  inDiscovery: true,
  defaultThesis: [],
  ...over,
});

const WONDERFUL: Fundamentals = {
  grossMargin: 70,
  grossMarginHistory: ten(70),
  roe: 35,
  roeHistory: ten(35),
  operatingMargin: 40,
  operatingMarginHistory: [42, 41, 40, 39, 38, 37, 36, 35, 34, 33],
  debtToEquity: 0.3,
  epsGrowth5y: 12,
  fcfYield: 4,
};

describe('Buffett Moat Check — computed, never chosen', () => {
  it('says so plainly when it is clearly a Fortress', () => {
    const m = moatCheck(meta(), snap(WONDERFUL), NOW);
    expect(m.verdict).toBe('FORTRESS');
    expect(m.clarity).toBe('clear');
    expect(m.leaning).toBeNull();
    expect(m.summary).toMatch(/^Clearly Fortress/);
    expect(m.evidence.every((e) => e.tone === 'for')).toBe(true);
  });

  it('clearly Narrow when the numbers show no durable edge', () => {
    const weak: Fundamentals = { grossMargin: 15, grossMarginHistory: ten(15), roe: 5, roeHistory: ten(5), operatingMarginHistory: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
    const m = moatCheck(meta({ moatSources: [], since: 2016, defaultMoat: 'NARROW' }), snap(weak), NOW);
    expect(m.verdict).toBe('NARROW');
    expect(m.clarity).toBe('clear');
    expect(m.summary).toMatch(/^Clearly Narrow/);
  });

  it('a borderline score is flagged, and the long-run curated read breaks the tie', () => {
    // 2 + 2 + 2 + 1 (31 years) + 1.4 (brand + scale) = 8.4 / 10 → just under the Fortress line
    const m = (defaultMoat: AssetMeta['defaultMoat']) => moatCheck(meta({ since: 1995, moatSources: ['brand', 'scale'], defaultMoat }), snap(WONDERFUL), NOW);
    expect(m('WIDE').score).toBeCloseTo(0.84, 2);
    expect(Math.abs(m('WIDE').score! - BUFFETT.fortressAt)).toBeLessThan(BUFFETT.borderline);
    expect(m('WIDE')).toMatchObject({ verdict: 'WIDE', clarity: 'borderline', leaning: 'FORTRESS' });
    expect(m('FORTRESS')).toMatchObject({ verdict: 'FORTRESS', clarity: 'borderline', leaning: 'WIDE' });
    expect(m('WIDE').summary).toMatch(/^Borderline Wide \/ Fortress/);
  });

  it('low-cost operators are judged on steady thin margins, not on pricing power', () => {
    const costco: Fundamentals = { grossMargin: 12.6, grossMarginHistory: [12.6, 12.5, 12.7, 12.4, 12.6, 12.5, 12.8, 12.6, 12.4, 12.5], roeHistory: ten(28), operatingMarginHistory: [3.6, 3.5, 3.4, 3.3, 3.2, 3.1, 3.0, 3.0, 2.9, 2.8] };
    const m = moatCheck(meta({ moatSources: ['cost', 'scale'] }), snap(costco), NOW);
    const first = m.evidence[0];
    expect(first.label).toBe('Low prices are the moat');
    expect(first.tone).toBe('for');
    expect(m.verdict).not.toBe('NARROW');
  });

  it('margins that swing with a cycle are not a moat', () => {
    const oil: Fundamentals = { grossMargin: 35, roeHistory: [11, 13, 18, 22, 15, -4, 7, 9, 2, 1], operatingMarginHistory: [13, 16, 21, 24, 9, -6, 7, 11, 4, 2] };
    const m = moatCheck(meta({ moatSources: ['scale', 'cost'] }), snap(oil), NOW);
    const edge = m.evidence.find((e) => e.label === 'Is the edge holding?')!;
    expect(edge.tone).toBe('against');
    expect(edge.text).toMatch(/cycle/);
  });

  it('crypto has no financials: a curated judgment call, clearly labelled', () => {
    const m = moatCheck(meta({ kind: 'crypto', since: 2009, defaultMoat: 'FORTRESS' }), snap(undefined, 'crypto'), NOW);
    expect(m).toMatchObject({ verdict: 'FORTRESS', clarity: 'curated', score: null });
    expect(m.evidence.some((e) => e.label === 'No financial statements')).toBe(true);
  });

  it('lenders and insurers use a 10% ROE bar', () => {
    const insurer: Fundamentals = { roe: 12, roeHistory: ten(12), operatingMarginHistory: ten(15) };
    const m = moatCheck(meta({ financial: true }), snap(insurer), NOW);
    expect(m.evidence.find((e) => e.label === 'High returns, year after year')?.text).toMatch(/above 10% \(the bar for a financial company\)/);
  });
});

describe('Buffett fit — the case for and against', () => {
  it('a wonderful business with a durable moat fits the playbook', () => {
    const s = snap(WONDERFUL);
    const f = buffettFit(meta(), s, moatCheck(meta(), s, NOW), NOW);
    expect(f.verdict).toBe('FITS');
    expect(f.evidence.filter((e) => e.tone === 'for').length).toBeGreaterThanOrEqual(4);
    expect(f.summary).toMatch(/^Fits the playbook — passes \d of \d Buffett tests/);
  });

  it('a weak, indebted, young business is outside the playbook', () => {
    const weak: Fundamentals = { grossMargin: 15, roe: 3, roeHistory: ten(3), debtToEquity: 3, epsGrowth5y: -4, fcfYield: -2 };
    const m = meta({ since: 2019, moatSources: [], defaultMoat: 'NARROW' });
    const s = snap(weak);
    expect(buffettFit(m, s, moatCheck(m, s, NOW), NOW).verdict).toBe('OUTSIDE');
  });

  it('crypto never fully fits: no cash flows is always on the against side', () => {
    const btc = meta({ symbol: 'BTC', kind: 'crypto', since: 2009, defaultMoat: 'FORTRESS', moatSources: ['network', 'scale'] });
    const s = snap(undefined, 'crypto', 0.01);
    const f = buffettFit(btc, s, moatCheck(btc, s, NOW), NOW);
    expect(f.verdict).toBe('TOSS_UP');
    expect(f.evidence[0]).toMatchObject({ tone: 'against', label: 'No cash flows' });
  });

  it('a speculative name is capped at a toss-up, however good the numbers', () => {
    const m = meta({ conviction: 'speculative' });
    const s = snap(WONDERFUL);
    expect(buffettFit(m, s, moatCheck(m, s, NOW), NOW).verdict).toBe('TOSS_UP');
  });

  it('for a financial company, debt is judged as part of the business model', () => {
    const m = meta({ financial: true });
    const s = snap({ ...WONDERFUL, debtToEquity: 6 });
    const debt = buffettFit(m, s, moatCheck(m, s, NOW), NOW).evidence.find((e) => e.label === 'Debt');
    expect(debt?.tone).toBe('mixed');
  });
});
