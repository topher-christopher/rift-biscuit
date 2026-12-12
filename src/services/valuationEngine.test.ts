import { describe, expect, it } from 'vitest';
import { MOCK_FEAR_GREED, mockSnapshot } from '../data/mockData';
import { UNIVERSE } from '../data/universe';
import { DAY_MS, startOfDay } from '../lib/stats';
import type { AssetMeta, AssetSnapshot, FearGreed, PricePoint } from '../types';
import { approximateHistory } from './marketData';
import { computeQuality, donenessOf, ENGINE, evaluateAsset, MOAT_SCORE, thresholdsFor } from './valuationEngine';

const NOW = Date.UTC(2026, 11, 9, 17);

function flatHistory(price: number, days = 260): PricePoint[] {
  const today = startOfDay(NOW);
  return Array.from({ length: days }, (_, i) => ({ t: today - (days - 1 - i) * DAY_MS, close: price }));
}

const STRONG = { roe: 25, operatingMargin: 30, netMargin: 20, revenueGrowth: 12, debtToEquity: 0.3 };

function stock(price: number, over: Partial<AssetSnapshot> = {}): AssetSnapshot {
  return {
    symbol: 'TEST',
    kind: 'stock',
    price,
    change1dPct: 0.3,
    change7dPct: 1,
    high52w: 120,
    low52w: 80,
    history: flatHistory(100),
    fundamentals: { pe: 20, peMedian5y: 20, ...STRONG },
    fetchedAt: NOW,
    source: 'live',
    ...over,
  };
}

const META: AssetMeta = {
  symbol: 'TEST',
  name: 'Test Co',
  kind: 'stock',
  conviction: 'core',
  defaultMoat: 'WIDE',
  moatSources: ['brand', 'network'],
  since: 1950,
  inDiscovery: true,
  defaultThesis: ['a', 'b', 'c'],
};
const fng = (value: number): FearGreed => ({ value, label: 'x', updatedAt: NOW });
const dream = (price: number) => ({ symbol: 'TEST', dreamEntryPrice: price });

describe('valuation engine — the 3-tier scale', () => {
  it('fair price blends P/E reversion (60%) and the 200-day SMA (40%)', () => {
    // P/E 25 vs median 20 at $100 → P/E anchor $80; SMA $100 → fair = 0.6*80 + 0.4*100 = 88
    const ev = evaluateAsset({ meta: META, snapshot: stock(100, { fundamentals: { pe: 25, peMedian5y: 20 } }), fearGreed: null, now: NOW });
    expect(ev.fairPrice).toBeCloseTo(88, 5);
    expect(ev.confidence).toBe('high');
  });

  it('GOLDEN_BISCUIT when the discount clears the golden threshold', () => {
    // P/E 16 vs 20 at $90 → anchor 112.5; SMA 100 → fair 107.5 → discount ≈ 16.3%
    const ev = evaluateAsset({ meta: META, snapshot: stock(90, { fundamentals: { pe: 16, peMedian5y: 20, ...STRONG } }), fearGreed: null, now: NOW });
    expect(ev.discountPct!).toBeGreaterThan(ENGINE.stock.golden);
    expect(ev.badge).toBe('GOLDEN_BISCUIT');
    expect(ev.entryStrength).toBeGreaterThanOrEqual(1);
    expect(ev.doneness).toBeGreaterThanOrEqual(2 / 3);
    expect(ev.dcaEntryPrice!).toBeGreaterThan(ev.idealEntryPrice!);
  });

  it('a capitulation-level discount is still Golden (the top tier) — just deeper on the gauge', () => {
    // P/E 12 vs 20 at $75 → anchor 125; SMA 100 → fair 115 → discount ≈ 34.8%
    const golden = evaluateAsset({ meta: META, snapshot: stock(90, { fundamentals: { pe: 16, peMedian5y: 20, ...STRONG } }), fearGreed: null, now: NOW });
    const deep = evaluateAsset({ meta: META, snapshot: stock(75, { fundamentals: { pe: 12, peMedian5y: 20, ...STRONG } }), fearGreed: null, now: NOW });
    expect(deep.discountPct!).toBeGreaterThan(0.3);
    expect(deep.badge).toBe('GOLDEN_BISCUIT');
    expect(deep.entryStrength).toBeGreaterThan(golden.entryStrength);
    expect(deep.doneness).toBeGreaterThan(golden.doneness);
    expect((deep.badge as string) === 'BLUE_RIBBON').toBe(false);
  });

  it('WARM_BISCUIT around fair value, STILL_BAKING at a premium', () => {
    const fairEv = evaluateAsset({ meta: META, snapshot: stock(100), fearGreed: null, now: NOW });
    expect(fairEv.badge).toBe('WARM_BISCUIT');
    expect(fairEv.doneness).toBeGreaterThanOrEqual(1 / 3);
    expect(fairEv.doneness).toBeLessThan(2 / 3);
    const pricey = evaluateAsset({ meta: META, snapshot: stock(100, { fundamentals: { pe: 30, peMedian5y: 20 } }), fearGreed: null, now: NOW });
    expect(pricey.badge).toBe('STILL_BAKING');
    expect(pricey.entryStrength).toBeLessThan(0);
    expect(pricey.doneness).toBeLessThan(1 / 3);
  });

  it('quality gate: an unproven business is capped at Warm', () => {
    const weak = { pe: 12, peMedian5y: 20, roe: 2, operatingMargin: 1, netMargin: -5, revenueGrowth: -3, debtToEquity: 4 };
    const spec: AssetMeta = { ...META, conviction: 'speculative', defaultMoat: 'NARROW', moatSources: [], since: 2018 };
    const ev = evaluateAsset({ meta: spec, snapshot: stock(75, { fundamentals: weak }), fearGreed: null, now: NOW });
    expect(ev.qualityScore).toBeLessThan(ENGINE.qualityGate.golden);
    expect(ev.badge).toBe('WARM_BISCUIT');
    expect(ev.qualityCapped).toBe(true);
    expect(ev.moat).toBe('NARROW');
    expect(ev.explanations.priceVerdictPlainEnglish).toMatch(/quality isn’t proven/);

    // Middling quality (a narrow-moat crypto, 45) clears the golden gate
    const mid: AssetMeta = { ...META, kind: 'crypto', defaultMoat: 'NARROW' };
    const crypto = evaluateAsset({
      meta: mid,
      snapshot: { ...stock(60), kind: 'crypto', fundamentals: undefined },
      fearGreed: fng(50),
      now: NOW,
    });
    expect(crypto.qualityScore).toBe(MOAT_SCORE.NARROW);
    expect(crypto.badge).toBe('GOLDEN_BISCUIT');
    expect(crypto.qualityCapped).toBe(false);
  });

  it('the Moat Check (not a setting) feeds quality, and can lift the gate', () => {
    const base = { snapshot: { ...stock(60), kind: 'crypto' as const, fundamentals: undefined }, fearGreed: fng(50), now: NOW };
    const speculative = evaluateAsset({ ...base, meta: { ...META, kind: 'crypto', conviction: 'speculative', defaultMoat: 'NARROW' } });
    expect(speculative.qualityScore).toBeLessThan(ENGINE.qualityGate.golden);
    expect(speculative.badge).toBe('WARM_BISCUIT');
    const fortress = evaluateAsset({ ...base, meta: { ...META, kind: 'crypto', conviction: 'speculative', defaultMoat: 'FORTRESS' } });
    expect(fortress.moat).toBe('FORTRESS');
    expect(fortress.moatCheck.clarity).toBe('curated');
    expect(fortress.badge).toBe('GOLDEN_BISCUIT');
  });

  it('every evaluation carries a computed Buffett fit with evidence', () => {
    const ev = evaluateAsset({ meta: META, snapshot: stock(100), fearGreed: null, now: NOW });
    expect(['FITS', 'TOSS_UP', 'OUTSIDE']).toContain(ev.fit.verdict);
    expect(ev.fit.evidence.length).toBeGreaterThanOrEqual(4);
  });

  it('Dream Entry: at/below → Golden, within 8% → Warm, above → engine but never better than Warm', () => {
    const base = { meta: META, fearGreed: null, now: NOW };
    const at = evaluateAsset({ ...base, snapshot: stock(100), settings: dream(100) });
    expect(at.badge).toBe('GOLDEN_BISCUIT');
    expect(at.badgeSource).toBe('dream');
    expect(at.idealEntryPrice).toBe(100);
    expect(at.explanations.priceVerdictPlainEnglish).toMatch(/your dream price and it’s here/);
    const below = evaluateAsset({ ...base, snapshot: stock(92), settings: dream(100) });
    expect(below.entryStrength).toBeGreaterThan(at.entryStrength);
    const near = evaluateAsset({ ...base, snapshot: stock(105, { fundamentals: { pe: 30, peMedian5y: 20 } }), settings: dream(100) });
    expect(near.badge).toBe('WARM_BISCUIT');
    expect(near.explanations.priceVerdictPlainEnglish).toMatch(/within a whisker/);

    // Engine says Golden at $90, but you're holding out for $70
    const cheap = { fundamentals: { pe: 16, peMedian5y: 20, ...STRONG } };
    const holdout = evaluateAsset({ ...base, snapshot: stock(90, cheap), settings: dream(70) });
    expect(holdout.autoBadge).toBe('GOLDEN_BISCUIT');
    expect(holdout.badge).toBe('WARM_BISCUIT');

    const pricey = evaluateAsset({ ...base, snapshot: stock(100, { fundamentals: { pe: 30, peMedian5y: 20 } }), settings: dream(70) });
    expect(pricey.badge).toBe('STILL_BAKING');
  });

  it('extreme fear lowers crypto thresholds; extreme greed raises them; stocks unaffected', () => {
    expect(thresholdsFor('crypto', fng(10)).golden).toBeCloseTo(ENGINE.crypto.golden - ENGINE.sentimentShift);
    expect(thresholdsFor('crypto', fng(10)).warm).toBeCloseTo(ENGINE.crypto.warm - ENGINE.sentimentShift);
    expect(thresholdsFor('crypto', fng(90)).golden).toBeCloseTo(ENGINE.crypto.golden + ENGINE.sentimentShift);
    expect(thresholdsFor('stock', fng(10)).golden).toBe(ENGINE.stock.golden);
  });

  it('ignores the 200-day SMA when history is only an approximation', () => {
    const ev = evaluateAsset({ meta: META, snapshot: stock(100, { historyApprox: true }), fearGreed: null, now: NOW });
    expect(ev.sma200).toBeNull();
    expect(ev.buyZone).toBeNull();
  });

  it('quality = moat alone without fundamentals; speculative names take a penalty', () => {
    expect(computeQuality({ ...META, defaultMoat: 'FORTRESS' })).toBe(MOAT_SCORE.FORTRESS);
    expect(computeQuality({ ...META, kind: 'crypto', conviction: 'speculative', defaultMoat: 'NARROW' })).toBe(30);
  });

  it('the Doneness Gauge is monotonic and splits into three equal zones', () => {
    const samples = [-3, -1, -0.01, 0, 0.5, 0.99, 1, 1.4, 1.79, 1.8, 2.5, 5].map((s) => donenessOf(s));
    expect(samples.every((v, i) => i === 0 || v >= samples[i - 1])).toBe(true);
    expect(donenessOf(0)).toBeCloseTo(1 / 3);
    expect(donenessOf(1)).toBeCloseTo(2 / 3);
    expect(donenessOf(2.5)).toBeCloseTo(1);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
  });
});

describe('plain-English translator', () => {
  it('verdict is exactly two sentences and cites real metrics', () => {
    const ev = evaluateAsset({ meta: META, snapshot: stock(100, { fundamentals: { pe: 30, peMedian5y: 20 } }), fearGreed: null, now: NOW });
    const v = ev.explanations.priceVerdictPlainEnglish;
    expect(v).toContain('30× earnings');
    expect(v.split(/(?<=[.])\s+(?=[A-Z])/).length).toBe(2);
  });

  it('catalyst line only for >4% daily or >10% weekly moves, citing the headline', () => {
    const quiet = evaluateAsset({ meta: META, snapshot: stock(100), fearGreed: null, now: NOW });
    expect(quiet.explanations.catalystLine).toBeNull();
    const moved = evaluateAsset({
      meta: META,
      snapshot: stock(100, { change1dPct: -6.2, news: [{ headline: 'Test Co cuts guidance', source: 'Wire', url: '', datetime: NOW - 3600_000 }] }),
      fearGreed: null,
      now: NOW,
    });
    expect(moved.explanations.catalystLine).toMatch(/^Down 6\.2% today — likely tied to: “Test Co cuts guidance” \(Wire\)\.$/);
    const weekly = evaluateAsset({ meta: META, snapshot: stock(100, { change1dPct: 1, change7dPct: 12 }), fearGreed: null, now: NOW });
    expect(weekly.explanations.catalystLine).toMatch(/^Up 12\.0% this week/);
  });

  it('pre-earnings "what matters" card within 7 days', () => {
    const date = new Date(NOW + 3 * DAY_MS).toISOString().slice(0, 10);
    const ev = evaluateAsset({ meta: META, snapshot: stock(100, { earnings: [{ date, epsEstimate: 1.5 }] }), fearGreed: null, now: NOW });
    expect(ev.explanations.earningsCheck?.phase).toBe('pre');
    expect(ev.explanations.earningsCheck?.daysAway).toBe(3);
    expect(ev.explanations.earningsCheck?.bullets.join(' ')).toContain('$1.50');
  });

  it('flags a post-earnings overreaction when a beat is sold off', () => {
    const date = new Date(NOW - 2 * DAY_MS).toISOString().slice(0, 10);
    const ev = evaluateAsset({
      meta: META,
      snapshot: stock(90, { earnings: [{ date, hour: 'bmo', epsEstimate: 1, epsActual: 1.1 }] }), // history flat at 100 → −10%
      fearGreed: null,
      now: NOW,
    });
    expect(ev.explanations.earningsCheck?.phase).toBe('post');
    expect(ev.explanations.earningsCheck?.overreaction).toBe(true);
  });
});

describe('demo data', () => {
  it('shows all three tiers so the app demos well without keys', () => {
    const badges = new Set(
      UNIVERSE.map((m) => evaluateAsset({ meta: m, snapshot: mockSnapshot(m.symbol, m.kind, NOW), fearGreed: MOCK_FEAR_GREED, now: NOW }).badge),
    );
    expect(badges).toEqual(new Set(['GOLDEN_BISCUIT', 'WARM_BISCUIT', 'STILL_BAKING']));
  });

  it('the quality list has ~30 names and every one carries a track record and moat sources', () => {
    const list = UNIVERSE.filter((m) => m.inDiscovery);
    expect(list.length).toBeGreaterThanOrEqual(28);
    for (const m of UNIVERSE) {
      expect(m.since).toBeGreaterThan(1800);
      expect(Array.isArray(m.moatSources)).toBe(true);
    }
  });

  it('approximate history from return anchors ends at today’s price', () => {
    const h = approximateHistory(100, { d5: 2, w13: 10, w26: -5, w52: 20, ytd: null }, NOW);
    expect(h[h.length - 1].close).toBe(100);
    expect(h[0].close).toBeCloseTo(100 / 1.2, 5);
    expect(h.every((p, i) => i === 0 || p.t > h[i - 1].t)).toBe(true);
  });
});
