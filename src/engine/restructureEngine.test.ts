import { describe, expect, it } from 'vitest';
import { seedPortfolio } from '../data/portfolioSeed';
import type { Position, PortfolioData, PriceQuote, RoleTag, Tranche } from '../types/portfolio';
import { mergeRows, normalisePortfolio, parseImport, parseSnapshot, serializeSnapshot } from './portfolioImport';
import {
  DEFAULT_GUARDRAILS,
  evaluateCore9010,
  evaluatePortfolio,
  ladderQuantities,
  longTermShare,
  lotMath,
  taxClock,
  pieTargetShares,
  resolveQuote,
  RESTRUCTURE,
  roomToCap,
} from './restructureEngine';

const buy = (shares: number, price: number, date = '2026-01-05'): Tranche => ({ id: `${shares}-${price}-${date}`, date, shares, price, side: 'BUY' });
const sell = (shares: number, price: number): Tranche => ({ id: `s-${shares}-${price}`, date: '2026-06-01', shares, price, side: 'SELL' });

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
    plannedTranches: 1,
    targetAmount: null,
    manualPrice: null,
    gtcPlaced: [],
    addedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const data = (positions: Position[], guardrails = DEFAULT_GUARDRAILS): PortfolioData => ({ version: 1, positions, guardrails });
const at = (prices: Record<string, number>): Record<string, PriceQuote> =>
  Object.fromEntries(Object.entries(prices).map(([id, price]) => [id, { price, source: 'live' as const }]));

/** A core worth $10,000 at $1 a share in the given split. */
const core = (schg: number, vt: number, swppx: number, scho: number) => [
  pos('SCHG', 'core', [buy(schg, 1)]),
  pos('VT', 'core', [buy(vt, 1)]),
  pos('SWPPX', 'core', [buy(swppx, 1)]),
  pos('SCHO', 'core', [buy(scho, 1)]),
];

describe('lots — blended cost basis', () => {
  it('blends buys, and sells reduce shares at the average cost', () => {
    const l = lotMath([buy(2, 380), buy(1, 320), sell(1, 500)]);
    expect(l.avgCost).toBeCloseTo(360);
    expect(l.shares).toBe(2);
    expect(l.costBasis).toBeCloseTo(720);
    expect(l.invested).toBeCloseTo(1080);
    expect(l.realized).toBeCloseTo(140);
    expect(l.buyCount).toBe(2);
  });

  it('price falls back: live → your manual price → demo → average cost', () => {
    const p = pos('MRVL', 'stocks', [buy(4, 70)], { manualPrice: 90 });
    expect(resolveQuote(p, { live: { price: 100, source: 'live' }, demo: 80 }).price).toBe(100);
    expect(resolveQuote(p, { demo: 80 })).toEqual({ price: 90, source: 'manual' });
    expect(resolveQuote({ ...p, manualPrice: null }, { demo: 80 }).source).toBe('demo');
    expect(resolveQuote({ ...p, manualPrice: null })).toEqual({ price: 70, source: 'cost' });
  });
});

describe('Pie 1 — evaluateCore9010', () => {
  const views = (positions: Position[]) => positions.map((p) => ({ p, value: lotMath(p.tranches).shares, price: 1 }));

  it('on target: in band, no drift; the laggard bucket gets the next deposit', () => {
    const r = evaluateCore9010(views(core(4500, 3000, 1500, 1000)));
    expect(r.equityPct).toBeCloseTo(0.9);
    expect(r.status).toBe('IN_BAND');
    expect(r.drift).toBeNull();
    const lag = evaluateCore9010(views(core(5000, 3000, 1000, 1000)));
    expect(lag.laggard).toBe('ROTH_EQUITY');
    expect(lag.laggardSymbol).toBe('VT');
  });

  it('equity < 85% → dip-buy: sell exactly enough SCHO in the Roth to restore 90/10, whole VT shares + SWPPX for the rest', () => {
    const positions = core(4000, 3000, 1000, 2000); // equity 80%
    const vt = positions[1];
    const r = evaluateCore9010([
      ...views(positions).filter((v) => v.p.symbol !== 'VT'),
      { p: vt, value: 3000, price: 1 }, // value $3,000 …
    ].map((v) => (v.p.symbol === 'VT' ? { ...v, price: 130 } : v))); // … but VT trades at $130
    expect(r.status).toBe('LOW');
    expect(r.drift?.kind).toBe('DIP_BUY');
    expect(r.drift?.amount).toBeCloseTo(1000); // 0.9 × 10,000 − 8,000
    expect(r.drift?.sell).toEqual([{ symbol: 'SCHO', amount: 1000, qty: 1000, account: 'ROTH' }]);
    const [vtLeg, sweep] = r.drift!.buy;
    expect(vtLeg).toMatchObject({ symbol: 'VT', qty: 7 });
    expect(vtLeg.amount).toBeCloseTo(910);
    expect(sweep.symbol).toBe('SWPPX');
    expect(sweep.amount).toBeCloseTo(90);
  });

  it('equity > 95% → trim the Roth sweep fund (never taxable SCHG) into SCHO', () => {
    const r = evaluateCore9010(views(core(5000, 3000, 1700, 300))); // equity 97%
    expect(r.status).toBe('HIGH');
    expect(r.drift?.kind).toBe('TRIM');
    expect(r.drift?.amount).toBeCloseTo(700);
    expect(r.drift?.sell.map((l) => l.symbol)).toEqual(['SWPPX']);
    expect(r.drift?.buy[0].symbol).toBe('SCHO');
  });
});

describe('macro guardrails', () => {
  it('Core Catch-Up Mode: risk over its cap routes 100% of new deposits to the core laggard, with the deposit math', () => {
    const d = data([...core(4500, 3000, 1500, 1000), pos('ADBE', 'stocks', [buy(10, 300)])], { ...DEFAULT_GUARDRAILS, monthlyDeposit: 500 });
    const r = evaluatePortfolio(d, at({ ADBE: 400 })); // risk 4,000 / 14,000 = 28.6%
    expect(r.catchUp).toBe(true);
    expect(r.nextDollar.mode).toBe('CATCH_UP');
    expect(r.nextDollar.pie).toBe('core');
    // D = (0.75 × 14,000 − 10,000) ÷ 0.25 = 2,000 → (10,000 + 2,000) ÷ 16,000 = 75%
    expect(r.catchUpNeeded).toBeCloseTo(2000);
    expect(r.catchUpMonths).toBe(4);
  });

  it('no catch-up when risk is within the cap; an open DCA plan gets the next dollar once the core is on target', () => {
    const render = pos('RENDER', 'crypto', [buy(25, 4)], { plannedTranches: 3, targetAmount: 300 });
    const r = evaluatePortfolio(data([...core(36000, 24000, 12000, 8000), pos('BTC', 'crypto', [buy(0.2, 100000)]), render]), at({ BTC: 100000, RENDER: 4 }));
    expect(r.catchUp).toBe(false);
    expect(r.nextDollar.mode).toBe('RISK');
    expect(r.nextDollar.symbol).toBe('RENDER');
    expect(r.views.find((v) => v.p.id === 'RENDER')?.nextTranche).toBeCloseTo(100);
  });

  it('single-position cap flags stocks and alts, never BTC/ETH; altcoins share a 10% cap', () => {
    const r = evaluatePortfolio(
      data([...core(4500, 3000, 1500, 1000), pos('MRVL', 'stocks', [buy(10, 100)]), pos('BTC', 'crypto', [buy(0.03, 100000)]), pos('SOL', 'crypto', [buy(10, 150)])]),
      at({ MRVL: 100, BTC: 100000, SOL: 150 }),
    ); // total 15,500: MRVL 6.5%, BTC 19%, SOL 9.7%
    const v = (id: string) => r.views.find((x) => x.p.id === id)!;
    expect(v('MRVL').flags.overCap).toBe(true);
    expect(v('BTC').flags.overCap).toBe(false);
    expect(v('SOL').flags.overCap).toBe(true);
    expect(r.crypto.altOver).toBe(false);
    expect(r.stocks.overCap.map((x) => x.p.symbol)).toEqual(['MRVL']);
    // Risk is 35% here (Core Catch-Up), so the two capped names collapse into one calm "stop adding" note.
    expect(r.catchUp).toBe(true);
    const note = r.moves.find((m) => m.kind === 'TRIM' && /2 positions are over the 5% cap/.test(m.title));
    expect(note?.detail).toMatch(/No need to sell/);
    // Without catch-up, a capped name gets its own trim with the exact dollars.
    const calm = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), pos('MRVL', 'stocks', [buy(60, 100)])]), at({ MRVL: 100 }));
    const trim = calm.moves.find((m) => m.kind === 'TRIM' && m.positionId === 'MRVL');
    expect(trim?.detail).toMatch(/Trim about \$700/); // 6,000 − 5% × 106,000
    expect(trim?.proceeds).toEqual({ amount: 700, account: 'TAXABLE' });
    const alts = evaluatePortfolio(data([...core(4500, 3000, 1500, 1000), pos('SOL', 'crypto', [buy(10, 150)]), pos('AVAX', 'crypto', [buy(10, 40)])]), at({ SOL: 150, AVAX: 40 }));
    expect(alts.crypto.altOver).toBe(true);
    expect(alts.crypto.altExcess).toBeCloseTo(1900 - 0.1 * 11900);
  });

  it('room to a cap accounts for the money you add', () => {
    // $400 of $10,000 at a 5% cap: (500 − 400) ÷ 0.95 ≈ $105 keeps it at exactly 5%
    const room = roomToCap(400, 10000, 0.05);
    expect((400 + room) / (10000 + room)).toBeCloseTo(0.05);
  });
});

describe('GTC sell ladders', () => {
  it('stocks: 2× / 3× / 4× selling 50 / 25 / 25% in whole shares; rung 1 rounds up so it recovers the stake', () => {
    expect(ladderQuantities(10, [0.5, 0.25, 0.25], true)).toEqual([5, 3, 2]);
    expect(ladderQuantities(3, [0.5, 0.25, 0.25], true)).toEqual([2, 1, 0]);
    expect(ladderQuantities(7.6, [0.5, 0.25, 0.25], true)).toEqual([4, 2, 1]);
    const r = evaluatePortfolio(data([pos('ADBE', 'stocks', [buy(2, 380), buy(2, 340)], { role: 'TURNAROUND_VALUE' })]), at({ ADBE: 400 }));
    const ladder = r.views[0].ladder!;
    expect(ladder.map((x) => x.mult)).toEqual([2, 3, 4]);
    expect(ladder.map((x) => x.limitPrice)).toEqual([720, 1080, 1440]);
    expect(ladder.map((x) => x.qty)).toEqual([2, 1, 1]);
    expect(ladder[0].orderText).toBe('SELL 2 ADBE · LIMIT $720.00 · GTC · Taxable account');
    expect(r.stocks.nearestRung?.rung.mult).toBe(2);
  });

  it('asymmetric bets: 2× / 3× / 6× in fractional coins; anchors and legacy holds get no ladder', () => {
    const r = evaluatePortfolio(
      data([pos('RENDER', 'crypto', [buy(30, 4)]), pos('BTC', 'crypto', [buy(0.01, 90000)]), pos('KO', 'stocks', [buy(5, 60)], { role: 'LEGACY_HOLD' })]),
      at({ RENDER: 5, BTC: 90000, KO: 60 }),
    );
    const ladder = r.views[0].ladder!;
    expect(ladder.map((x) => x.mult)).toEqual(RESTRUCTURE.altLadder.map((x) => x.mult));
    expect(ladder.map((x) => x.qty)).toEqual([15, 7.5, 7.5]);
    expect(ladder[2].limitPrice).toBe(24);
    expect(r.views[1].ladder).toBeNull();
    expect(r.views[2].ladder).toBeNull();
  });

  it('House Money at ≥ 2× (or once sells have returned the stake)', () => {
    const r = evaluatePortfolio(data([pos('NVDA', 'stocks', [buy(10, 50)]), pos('INTU', 'stocks', [buy(4, 100), sell(2, 250)])]), at({ NVDA: 101, INTU: 120 }));
    expect(r.views[0].houseMoney).toBe(true);
    expect(r.views[1].houseMoney).toBe(true);
    expect(r.stocks.houseMoney).toBe(2);
  });
});

describe('falling knife & dust triage', () => {
  const base = core(45000, 30000, 15000, 10000);

  it('flags −40% losers and tagged knives; triage offers harvest, a bounce exit, and a capped DCA', () => {
    const mana = pos('MANA', 'crypto', [buy(400, 0.95)], { role: 'ASYMMETRIC_BET' });
    const r = evaluatePortfolio(data([...base, mana]), at({ MANA: 0.3 }));
    const v = r.views.find((x) => x.p.id === 'MANA')!;
    expect(v.flags.knife).toBe(true);
    expect(v.ladder).toBeNull();
    const t = v.triage!;
    expect(t.reasons.join(' ')).toMatch(/down 68%/);
    expect(t.harvest.loss).toBeCloseTo(260);
    expect(t.harvest.eligible).toBe(true);
    expect(t.harvest.taxValue).toBeCloseTo(260 * 0.24);
    expect(t.bounce.map((b) => b.limitPrice)).toEqual([0.7125, 0.95]);
    expect(t.bounce[1].orderText).toMatch(/^SELL 400 MANA · LIMIT \$0\.9500 · GTC · Crypto account$/);
    expect(t.dca.unlocked).toBe(false);
    expect(t.dca.suggested).toBeNull();
    expect(r.moves.some((m) => m.kind === 'TRIAGE' && m.positionId === 'MANA')).toBe(true);
  });

  it('capped DCA unlocks only with all three boxes, and is blocked over the cap', () => {
    const conviction = { growing: true, balanceSheet: true, catalyst: true };
    const knife = pos('INTC', 'stocks', [buy(100, 40)], { role: 'FALLING_KNIFE', conviction });
    const ok = evaluatePortfolio(data([...base, knife]), at({ INTC: 20 })).views.find((x) => x.p.id === 'INTC')!;
    expect(ok.triage!.dca.unlocked).toBe(true);
    expect(ok.triage!.dca.blocked).toBe(false);
    expect(ok.triage!.dca.suggested).toBeGreaterThan(0);
    const big = pos('INTC', 'stocks', [buy(500, 40)], { role: 'FALLING_KNIFE', conviction });
    const blocked = evaluatePortfolio(data([...base, big]), at({ INTC: 20 })).views.find((x) => x.p.id === 'INTC')!;
    expect(blocked.flags.overCap).toBe(true);
    expect(blocked.triage!.dca.blocked).toBe(true);
    expect(blocked.triage!.dca.reason).toMatch(/^Blocked/);
  });

  it('BTC / ETH anchors are never auto-flagged as falling knives, even deep underwater', () => {
    const r = evaluatePortfolio(data([...base, pos('BTC', 'crypto', [buy(0.05, 96000)])]), at({ BTC: 48000 }));
    expect(r.views.find((x) => x.p.id === 'BTC')!.flags.knife).toBe(false);
    expect(r.flagged).toHaveLength(0);
  });

  it('Roth losses cannot be harvested; dust is < $50 or < 1% (but not anchors or a DCA in progress)', () => {
    const roth = pos('MRVL', 'stocks', [buy(10, 100)], { account: 'ROTH', role: 'FALLING_KNIFE' });
    const r = evaluatePortfolio(
      data([...base, roth, pos('AIOZ', 'crypto', [buy(100, 0.4)]), pos('RENDER', 'crypto', [buy(25, 4)], { plannedTranches: 3 }), pos('ETH', 'crypto', [buy(0.1, 3000)])]),
      at({ MRVL: 50, AIOZ: 0.4, RENDER: 4, ETH: 3000 }),
    );
    const v = (id: string) => r.views.find((x) => x.p.id === id)!;
    expect(v('MRVL').triage!.harvest.eligible).toBe(false);
    expect(v('MRVL').triage!.harvest.note).toMatch(/Roth/);
    expect(v('AIOZ').flags.dust).toBe(true);
    expect(v('RENDER').flags.dust).toBe(false);
    expect(v('ETH').flags.dust).toBe(false);
  });
});

describe('the starter setup (your holdings)', () => {
  const demo: Record<string, number> = { SCHG: 31.5, VT: 136, SWPPX: 16.9, SCHO: 24.7, AMZN: 215, BA: 210, 'BRK.B': 470, DECK: 105, DRI: 190, EAT: 130, GOOGL: 248, IOVA: 3.2, META: 560, NOW: 180, NVDA: 152, RCL: 260, UBER: 85, INTU: 650, ADBE: 360, MRVL: 85, BTC: 48000, ETH: 3000, AIOZ: 0.06, AVAX: 12, RENDER: 1.1 };
  const quotesFor = (d: PortfolioData) => Object.fromEntries(d.positions.map((p) => [p.id, resolveQuote(p, { demo: demo[p.symbol] })]));

  it('core is test data; stocks are your real share counts (cost to come); crypto estimates; watchlist waiting', () => {
    const d = seedPortfolio();
    const r = evaluatePortfolio(d, quotesFor(d));
    expect(r.hasSample).toBe(true);
    expect(d.positions.filter((p) => p.sample).map((p) => p.symbol)).toEqual(['SCHG', 'VT', 'SWPPX', 'SCHO']);
    const v = (s: string) => r.views.find((x) => x.p.symbol === s)!;
    expect(v('EAT').lots.shares).toBe(50);
    expect(v('EAT').lots.costKnown).toBe(false);
    expect(v('EAT').pnl).toBeNull();
    expect(v('EAT').value).toBeCloseTo(50 * 130);
    expect(v('BTC').estimated).toBe(true);
    expect(v('BTC').value).toBe(800);
    expect(r.needsQty.map((x) => x.p.symbol)).toEqual(['AIOZ', 'AVAX']);
    expect(r.watchlist.map((x) => x.p.symbol)).toEqual(['INTU', 'ADBE', 'MRVL', 'RENDER']);
    expect(r.costMissing).toHaveLength(13);
    expect(r.catchUp).toBe(true);
    // Stocks: 16 names with no pinned targets → an equal 6.25% each (watchlist included)
    expect(v('NVDA').targetShare).toBeCloseTo(1 / 16);
    expect(v('INTU').targetShare).toBeCloseTo(1 / 16);
    // Crypto targets you set
    expect(v('BTC').targetShare).toBeCloseTo(0.55);
    expect(r.pies.stocks.target).toBeCloseTo(0.15);
    expect(r.moves.some((m) => m.kind === 'INFO' && /AIOZ, AVAX/.test(m.title))).toBe(true);
    expect(r.moves.some((m) => m.kind === 'INFO' && /average cost on 13/.test(m.title))).toBe(true);
  });

  it('test lots ignore live quotes (fixed demo prices)', () => {
    const d = seedPortfolio();
    const schg = d.positions.find((p) => p.symbol === 'SCHG')!;
    expect(resolveQuote(schg, { live: { price: 1, source: 'live' } })).toEqual({ price: 31.5, source: 'demo' });
  });
});

describe('targets, unknown costs and rebalancing', () => {
  it('pieTargetShares: pinned targets first, the rest split evenly; over 100% scales down', () => {
    const ps = [pos('A', 'stocks', [], { targetPct: 40 }), pos('B', 'stocks', []), pos('C', 'stocks', [])];
    expect(pieTargetShares(ps, 'stocks')).toEqual({ A: 0.4, B: 0.3, C: 0.3 });
    const over = [pos('A', 'stocks', [], { targetPct: 150 }), pos('B', 'stocks', [], { targetPct: 50 })];
    const t = pieTargetShares(over, 'stocks');
    expect(t.A + t.B).toBeCloseTo(1);
    expect(t.A).toBeCloseTo(0.75);
  });

  it('a lot without a price still counts for weight; gains wait for your cost', () => {
    const l = lotMath([{ id: '1', date: '', shares: 8, price: null, side: 'BUY' }]);
    expect(l.shares).toBe(8);
    expect(l.costKnown).toBe(false);
    expect(l.avgCost).toBeNull();
    const r = evaluatePortfolio(data([pos('BA', 'stocks', [{ id: '1', date: '', shares: 8, price: null, side: 'BUY' }])]), at({ BA: 210 }));
    expect(r.views[0].value).toBe(1680);
    expect(r.views[0].pnl).toBeNull();
    expect(r.views[0].ladder).toBeNull();
    expect(r.pies.stocks.costCount).toBe(0);
  });

  it('SCHG rocketed → the core bucket is over its 45% target: no-tax fix with new money, or a taxed trim', () => {
    const positions = core(5500, 3000, 500, 1000); // growth 55% of a $10,000 core
    const r = evaluatePortfolio(data(positions), {});
    const m = r.moves.find((x) => x.kind === 'REBALANCE' && x.pie === 'core');
    expect(m?.title).toMatch(/SCHG 55% of the core vs 45%/);
    expect(m?.detail).toMatch(/next ~\$2,222 of new money/); // 5,500 ÷ 0.45 − 10,000
    expect(m?.detail).toMatch(/trim ~\$1,000/);
    expect(m?.proceeds).toEqual({ amount: 1000, account: 'TAXABLE' });
  });

  it('a GTC rung the price already reached is a profit-taking trigger, with the tax split by lot age', () => {
    const now = Date.UTC(2026, 11, 12);
    const adbe = pos('ADBE', 'stocks', [buy(2, 300, '2024-01-10'), buy(2, 300, '2026-10-01')], { role: 'TURNAROUND_VALUE' });
    const r = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), adbe]), at({ ADBE: 650 }), { now });
    const m = r.moves.find((x) => x.kind === 'PROFIT');
    expect(m?.title).toMatch(/ADBE is at 2\.17× — rung 1 \(2×\) reached/);
    expect(m?.detail).toMatch(/sell 2 shares ≈ \$1,300/);
    expect(m?.detail).toMatch(/100% long-term/); // FIFO: the 2024 lot goes first
    expect(longTermShare(adbe, 3, now)).toBeCloseTo(2 / 3);
  });

  it('the tax clock: how much is long-term now and when the next lot crosses (taxable only)', () => {
    const now = Date.UTC(2026, 11, 12);
    const p = pos('NVDA', 'stocks', [buy(2, 100, '2025-06-01'), buy(2, 150, '2026-02-01')]);
    const c = taxClock(p, now)!;
    expect(c.longShare).toBeCloseTo(0.5);
    expect(c.nextLongTerm).toBe('2027-02-02');
    expect(c.daysToNext).toBe(53); // Feb 2 noon − Dec 12 midnight = 52.5 days, rounded up
    expect(taxClock({ ...p, account: 'ROTH' }, now)).toBeNull();
  });

  it('a slice YOU targeted that drifts past the band gets a trim; auto targets only inform', () => {
    const eth = pos('ETH', 'crypto', [buy(1, 3000)], { targetPct: 20 });
    const btc = pos('BTC', 'crypto', [buy(0.05, 60000)], { targetPct: 80 });
    const r = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), eth, btc]), at({ ETH: 3000, BTC: 60000 }));
    // ETH 50% of crypto vs 20% target → trim $1,800 back to target
    const m = r.moves.find((x) => x.kind === 'REBALANCE' && x.positionId === 'ETH');
    expect(m?.detail).toMatch(/Trim ~\$1,800/);
    const auto = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), pos('ETH', 'crypto', [buy(1, 3000)]), pos('BTC', 'crypto', [buy(0.01, 60000)])]), at({ ETH: 3000, BTC: 60000 }));
    expect(auto.moves.some((x) => x.kind === 'REBALANCE')).toBe(false);
    // …and never while the pie still holds placeholders (a rough estimate, or coins not entered)
    const rough = evaluatePortfolio(data([...core(45000, 30000, 15000, 10000), eth, btc, pos('AIOZ', 'crypto', [], { targetPct: 0 })]), at({ ETH: 3000, BTC: 60000, AIOZ: 0.06 }));
    expect(rough.moves.some((x) => x.kind === 'REBALANCE')).toBe(false);
  });
});

describe('import & snapshots', () => {
  it('CSV with a header: several lines for one ticker become its tranches; defaults pick the pie', () => {
    const { rows, errors } = parseImport(
      'Ticker,Qty,Price,Date,Pie,Role\nADBE,2,"$380",2025-09-15,stocks,turnaround\nADBE,1,320,4/13/2026,,\nMANA,400,0.95,2024-03-11,,knife\nVT,5,135,,,\n',
      '2026-12-12',
    );
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(4);
    expect(rows[1].date).toBe('2026-04-13');
    expect(rows[3].date).toBe('2026-12-12');
    const merged = mergeRows(data([]), rows, '2026-12-12T00:00:00.000Z');
    const by = (s: string) => merged.data.positions.find((p) => p.symbol === s)!;
    expect(by('ADBE').tranches).toHaveLength(2);
    expect(by('ADBE').role).toBe('TURNAROUND_VALUE');
    expect(by('MANA').pie).toBe('crypto');
    expect(by('MANA').role).toBe('FALLING_KNIFE_ALT');
    expect(by('MANA').coingeckoId).toBe('decentraland');
    expect(by('VT')).toMatchObject({ pie: 'core', account: 'ROTH', coreBucket: 'ROTH_EQUITY' });
  });

  it('headerless CSV and JSON rows both work; bad rows are reported, not imported', () => {
    expect(parseImport('INTU,1,650\nMRVL,abc,85').rows.map((r) => r.symbol)).toEqual(['INTU']);
    expect(parseImport('INTU,1,650\nMRVL,abc,85').errors[0]).toMatch(/MRVL/);
    const json = parseImport(JSON.stringify([{ symbol: 'aioz', shares: 1500, price: 0.62, pie: 'crypto' }, { symbol: 'BTC', tranches: [{ shares: 0.01, price: 90000, date: '2025-01-01' }] }]));
    expect(json.rows.map((r) => r.symbol)).toEqual(['AIOZ', 'BTC']);
  });

  it('real lots replace test lots; a priced row replaces a "cost unknown" placeholder; buying moves a name off the watchlist', () => {
    const seeded = seedPortfolio();
    const { data: next } = mergeRows(seeded, parseImport('SCHG,5,30\nAMZN,3,180\nADBE,2,350').rows);
    const by = (s: string) => next.positions.find((p) => p.symbol === s)!;
    expect(by('SCHG').sample).toBe(false);
    expect(by('SCHG').tranches.map((t) => [t.shares, t.price])).toEqual([[5, 30]]);
    expect(by('AMZN').tranches.map((t) => [t.shares, t.price])).toEqual([[3, 180]]);
    expect(by('ADBE').watch).toBe(false);
    expect(parseImport('EAT,50').rows[0]).toMatchObject({ symbol: 'EAT', shares: 50, price: null, date: '' });
  });

  it('snapshots round-trip, and normalising drops junk and impossible values', () => {
    const d = seedPortfolio();
    const back = parseSnapshot(serializeSnapshot(d));
    expect(back.ok && back.data.positions.length).toBe(d.positions.length);
    expect(parseSnapshot('{"kind":"something-else"}').ok).toBe(false);
    const clean = normalisePortfolio({
      positions: [{ symbol: 'x!y', pie: 'stocks', role: 'CRYPTO_ANCHOR', tranches: [{ shares: -1, price: 5 }, { shares: 2, price: 5 }], hacked: true }],
      guardrails: { coreTargetPct: 500, singleCapPct: 4 },
    });
    expect(clean.positions[0].symbol).toBe('XY');
    expect(clean.positions[0].role).toBe('LEGACY_HOLD');
    expect(clean.positions[0].tranches).toHaveLength(1);
    expect((clean.positions[0] as unknown as Record<string, unknown>).hacked).toBeUndefined();
    expect(clean.guardrails.coreTargetPct).toBe(75);
    expect(clean.guardrails.singleCapPct).toBe(4);
  });
});
