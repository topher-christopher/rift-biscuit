// Taking profits, Buffett-style: let wonderful businesses compound, trim only when the price runs
// well past fair value, take your original stake off the table when you can, and respect the
// one-year long-term tax line unless something has truly rocketed.
//
// Inputs are prices only — an optional average price paid PER SHARE and a first-buy date. No
// quantities, so every output is a percent or a per-share price, never a dollar balance.
import { clamp } from '../lib/stats';
import type { Evaluation, Hold, Moat } from '../types';

export const PROFIT = {
  /** Stocks: trim levels as a premium over the fair-price anchor, by moat — better moats get more room */
  stockRungs: { FORTRESS: [0.35, 0.7], WIDE: [0.25, 0.5], NARROW: [0.15, 0.35] } as Record<Moat, [number, number]>,
  /** Crypto: premium over the 200-day average (Mayer Multiple 1.6 / 2.4 = historically hot / overheated) */
  cryptoRungs: { FORTRESS: [0.6, 1.4], WIDE: [0.6, 1.4], NARROW: [0.4, 1.0] } as Record<Moat, [number, number]>,
  trimSizes: ['Trim about 15–20%', 'Trim another 20–25%'] as const,
  /** Price ÷ entry at which selling about half returns your whole original stake */
  houseMoneyMultiple: 2,
  /** US rule: held MORE than one year → long-term rates */
  longTermDays: 366,
  /** This close to long-term, always wait */
  alwaysWaitWithinDays: 30,
  /** Short-term + overheated: trimming beats waiting when a pullback of this size would erase the tax saving */
  shortTermTrimMaxBreakEven: 0.25,
} as const;

export type ProfitStatus =
  | 'FOREVER' // you marked it a forever hold
  | 'NO_ENTRY' // no entry price — valuation-only guidance
  | 'UNDERWATER' // below your entry
  | 'RIDE' // not stretched — let it compound
  | 'TRIM' // stretched and long-term (or no date) — partial profits make sense
  | 'WAIT_LONG_TERM' // stretched, but short-term — waiting keeps more after tax
  | 'TRIM_SHORT_OK'; // overheated enough that trimming now beats waiting even after tax

export interface ProfitRung {
  key: 'stretched' | 'overheated' | 'house';
  label: string;
  price: number;
  action: string;
  reached: boolean;
  note: string;
}

export interface TaxMath {
  /** Extra tax from selling now vs at long-term rates, as a share of what you sell */
  extraTaxShare: number;
  /** How far the price would have to fall before the long-term date for selling now to come out ahead */
  breakEvenDrop: number;
}

export interface ProfitPlan {
  status: ProfitStatus;
  headline: string;
  /** Short status label for cards */
  tag: string;
  gainPct: number | null;
  daysHeld: number | null;
  longTermOn: string | null;
  daysToLongTerm: number | null;
  /** Share of your position to sell now to take out your original stake (only when in profit) */
  houseMoneyShare: number | null;
  rungs: ProfitRung[];
  tax: TaxMath | null;
  bullets: string[];
}

export function taxMath(price: number, entry: number, shortPct: number, longPct: number): TaxMath | null {
  const gain = price - entry;
  if (gain <= 0 || price <= 0) return null;
  const s = clamp(shortPct, 0, 60) / 100;
  const l = clamp(longPct, 0, 60) / 100;
  // Net per share selling now = P − s(P − E). Waiting until long-term at price P' nets P' − l(P' − E).
  // Break-even P' solves P'(1 − l) + lE = P(1 − s) + sE.
  const breakEvenPrice = (price * (1 - s) + (s - l) * entry) / (1 - l);
  return { extraTaxShare: ((s - l) * gain) / price, breakEvenDrop: Math.max(0, 1 - breakEvenPrice / price) };
}

const money = (n: number) =>
  n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : `$${n.toFixed(n >= 100 ? 0 : 2)}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const DAY = 86_400_000;

function addDays(day: string, days: number): string {
  const t = Date.parse(`${day}T12:00:00Z`) + days * DAY;
  return new Date(t).toISOString().slice(0, 10);
}

export function longTermDate(boughtAt: string): string {
  return addDays(boughtAt, PROFIT.longTermDays);
}

export interface ProfitInput {
  hold: Pick<Hold, 'bag' | 'entryPrice' | 'boughtAt' | 'forever'>;
  ev: Pick<Evaluation, 'symbol' | 'kind' | 'price' | 'fairPrice' | 'moat'>;
  taxShortPct: number;
  taxLongPct: number;
  now?: number;
}

export function profitPlan({ hold, ev, taxShortPct, taxLongPct, now = Date.now() }: ProfitInput): ProfitPlan {
  const price = ev.price;
  const entry = hold.entryPrice && hold.entryPrice > 0 ? hold.entryPrice : null;
  const gainPct = entry ? price / entry - 1 : null;
  const bought = hold.boughtAt && Number.isFinite(Date.parse(hold.boughtAt)) ? hold.boughtAt : null;
  const daysHeld = bought ? Math.max(0, Math.floor((now - Date.parse(`${bought}T12:00:00Z`)) / DAY)) : null;
  const longTermOn = bought ? longTermDate(bought) : null;
  const daysToLongTerm = longTermOn ? Math.max(0, Math.ceil((Date.parse(`${longTermOn}T12:00:00Z`) - now) / DAY)) : null;
  const shortTerm = daysToLongTerm != null && daysToLongTerm > 0;

  // ---- the ladder ----
  const [r1, r2] = (ev.kind === 'crypto' ? PROFIT.cryptoRungs : PROFIT.stockRungs)[ev.moat];
  const basis = ev.kind === 'crypto' ? '200-day average' : 'fair price';
  const rungs: ProfitRung[] = [];
  if (ev.fairPrice) {
    const p1 = ev.fairPrice * (1 + r1);
    const p2 = ev.fairPrice * (1 + r2);
    rungs.push({ key: 'stretched', label: 'First trim', price: p1, action: PROFIT.trimSizes[0], reached: price >= p1, note: `${pct(r1)} over ${basis}` });
    rungs.push({ key: 'overheated', label: 'Second trim', price: p2, action: PROFIT.trimSizes[1], reached: price >= p2, note: `${pct(r2)} over ${basis}` });
  }
  if (entry) {
    const ph = entry * PROFIT.houseMoneyMultiple;
    rungs.push({
      key: 'house',
      label: 'House money',
      price: ph,
      action: 'Selling about half returns your original stake',
      reached: price >= ph,
      note: `${PROFIT.houseMoneyMultiple}× your entry`,
    });
  }
  rungs.sort((a, b) => a.price - b.price);

  const stretched = rungs.find((r) => r.key === 'stretched');
  const overheated = rungs.find((r) => r.key === 'overheated');
  const inTrimZone = Boolean(stretched?.reached);
  const isOverheated = Boolean(overheated?.reached);
  const houseMoneyShare = entry && price > entry ? entry / price : null;
  const tax = entry && shortTerm ? taxMath(price, entry, taxShortPct, taxLongPct) : null;
  const nextRung = rungs.find((r) => !r.reached);

  const bullets: string[] = [];
  if (gainPct != null) bullets.push(`${gainPct >= 0 ? 'Up' : 'Down'} ${pct(Math.abs(gainPct))} from your average entry of ${money(entry!)}.`);
  if (daysHeld != null) {
    bullets.push(
      shortTerm
        ? `Held ${daysHeld} days — long-term tax rates start ${longTermOn} (${daysToLongTerm} days).`
        : `Held over a year — gains qualify for long-term rates.`,
    );
  }
  if (houseMoneyShare != null && gainPct! >= 0.25) {
    bullets.push(`Selling about ${pct(houseMoneyShare)} of your position would take out your original stake — the rest rides on house money.`);
  }
  if (tax) {
    bullets.push(
      `Selling before ${longTermOn} costs about ${pct(tax.extraTaxShare)} of what you sell in extra tax (at your ${taxShortPct}% vs ${taxLongPct}% estimates). It only beats waiting if the price falls more than ${pct(tax.breakEvenDrop)} first.`,
    );
  }

  // ---- status ----
  let status: ProfitStatus;
  let headline: string;
  let tag: string;
  if (hold.forever) {
    status = 'FOREVER';
    tag = 'Forever hold';
    headline = 'You marked this a forever hold — no trim suggestions. Buffett’s favourite holding period for a wonderful business is forever.';
  } else if (!entry) {
    status = 'NO_ENTRY';
    tag = inTrimZone ? 'Trim zone' : 'Let it ride';
    headline = inTrimZone
      ? `Priced in the trim zone (above ${money(stretched!.price)}). Add your entry price and buy date to check gains and taxes.`
      : `Not stretched — nothing to trim.${stretched ? ` First trim level ${money(stretched.price)}.` : ''} Add your entry price to see a full profit plan.`;
  } else if (gainPct! <= 0) {
    status = 'UNDERWATER';
    tag = `${pct(gainPct!)} vs entry`;
    headline = 'Below your average entry — nothing to take. If the business is still sound, this is patience territory (or an add, if it’s on sale).';
  } else if (!inTrimZone) {
    status = 'RIDE';
    tag = 'Let it ride';
    headline = nextRung
      ? `Let it ride — not stretched yet. Next level: ${nextRung.label.toLowerCase()} at ${money(nextRung.price)} (+${pct(nextRung.price / price - 1)} from here).`
      : 'Let it ride — not stretched yet.';
  } else if (shortTerm && daysToLongTerm! <= PROFIT.alwaysWaitWithinDays) {
    status = 'WAIT_LONG_TERM';
    tag = `Long-term in ${daysToLongTerm}d`;
    headline = `In the trim zone, but only ${daysToLongTerm} days from long-term rates — waiting almost always keeps more after tax.`;
  } else if (shortTerm && !(isOverheated && tax && tax.breakEvenDrop <= PROFIT.shortTermTrimMaxBreakEven)) {
    status = 'WAIT_LONG_TERM';
    tag = 'Wait for long-term';
    headline = `Stretched, but held under a year. Waiting until ${longTermOn} keeps more after tax unless it falls more than ${pct(tax?.breakEvenDrop ?? 0)} first — let it ride for now.`;
  } else if (shortTerm) {
    status = 'TRIM_SHORT_OK';
    tag = 'Rocketed — trim ok';
    headline = `It has rocketed into overheated territory. Paying short-term tax on a partial trim costs less than a ${pct(tax!.breakEvenDrop)} pullback — and pullbacks that size are common from here.`;
  } else {
    status = 'TRIM';
    tag = 'Trim zone';
    headline = isOverheated
      ? `Overheated — ${overheated!.action.toLowerCase()} and let the rest ride.`
      : `In the trim zone — ${stretched!.action.toLowerCase()} and let the rest ride.`;
  }

  return { status, headline, tag, gainPct, daysHeld, longTermOn, daysToLongTerm, houseMoneyShare, rungs, tax, bullets };
}

/** Statuses worth surfacing on the Holds tab. */
export const needsAttention = (s: ProfitStatus) => s === 'TRIM' || s === 'TRIM_SHORT_OK';
