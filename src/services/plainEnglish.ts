// Deterministic, metric-driven plain-English templates. Same inputs → same words, so the
// app explains itself without any AI key. The optional Claude pass (aiEnhancer.ts) only
// rephrases these facts; it never adds new ones.
import { formatPrice, shortDate } from '../lib/format';
import { DAY_MS, startOfDay } from '../lib/stats';
import type { AssetMeta, AssetSnapshot, Badge, EarningsCheck, FearGreed, Moat } from '../types';

export interface VerdictContext {
  meta: AssetMeta;
  snapshot: AssetSnapshot;
  fearGreed: FearGreed | null;
  badge: Badge;
  badgeSource: 'auto' | 'dream';
  qualityCapped: boolean;
  discountPct: number | null;
  sma200: number | null;
  drawdownPct: number | null;
  dreamEntryPrice: number | null;
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;
const r1 = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(1));

function trimHeadline(h: string, max = 90): string {
  const clean = h.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function valueFacts(ctx: VerdictContext): string[] {
  const { snapshot: s, sma200, drawdownPct } = ctx;
  const facts: string[] = [];
  const f = s.fundamentals;
  if (s.kind === 'stock' && f?.pe && f.peMedian5y) {
    const rel = f.pe / f.peMedian5y - 1;
    if (Math.abs(rel) < 0.05) {
      facts.push(`trades at about ${r1(f.pe)}× earnings, right in line with its ~${r1(f.peMedian5y)}× five-year norm`);
    } else {
      facts.push(
        `costs ${r1(f.pe)}× earnings versus its usual ~${r1(f.peMedian5y)}× (about ${pct(rel)} ${rel < 0 ? 'cheaper' : 'pricier'} than normal)`,
      );
    }
  }
  if (sma200) {
    const gap = s.price / sma200 - 1;
    facts.push(
      Math.abs(gap) < 0.03
        ? 'sits right on its 200-day average'
        : `sits ${pct(gap)} ${gap < 0 ? 'below' : 'above'} its 200-day average`,
    );
  }
  if (drawdownPct != null) {
    if (drawdownPct >= 0.1) facts.push(`is ${pct(drawdownPct)} off its 52-week high`);
    else if (drawdownPct < 0.03) facts.push('is trading near its 52-week high');
  }
  return facts;
}

/** 2 sentences: WHY the price is attractive, fair, or stretched — then what that means. */
export function priceVerdict(ctx: VerdictContext): string {
  const { meta, snapshot: s, fearGreed, badge, badgeSource, qualityCapped, discountPct, dreamEntryPrice } = ctx;
  const sym = meta.symbol;
  const facts = valueFacts(ctx);
  const fngClause =
    s.kind === 'crypto' && fearGreed ? `, while crypto sentiment reads “${fearGreed.label}” (${fearGreed.value}/100)` : '';

  let first: string;
  if (badgeSource === 'dream' && dreamEntryPrice) {
    const gap = s.price / dreamEntryPrice - 1;
    const where =
      Math.abs(gap) < 0.005 ? 'right at' : `${pct(gap)} ${gap < 0 ? 'below' : 'above'}`;
    first = `${sym} is at ${formatPrice(s.price)}, ${where} your Dream Entry of ${formatPrice(dreamEntryPrice)}${
      facts[0] ? `, and ${facts[0]}` : ''
    }.`;
  } else if (facts.length) {
    first = `${sym} ${facts[0]}${facts[1] ? `, and ${facts[1]}` : ''}${fngClause}.`;
  } else {
    return `We don't have enough price history to judge ${sym} yet. Treat it as watch-only until more data comes in.`;
  }

  const thing = s.kind === 'stock' ? 'business' : 'network';
  let second: string;
  if (badge === 'BLUE_RIBBON') {
    second =
      badgeSource === 'dream'
        ? 'You set that as your dream price and it’s here — a calm moment to put spare cash to work.'
        : `That’s a rare, capitulation-level discount on a proven ${thing} — a Blue Ribbon entry worth risking it for.`;
  } else if (badge === 'GOLDEN_BISCUIT') {
    if (badgeSource === 'dream') {
      second = 'That’s within a whisker of your Dream Entry — a strong spot to add if you have spare cash.';
    } else if (qualityCapped) {
      second = 'A deep discount, but the business isn’t proven enough for a Blue Ribbon — still a strong entry.';
    } else {
      second = `That’s a genuine discount on a proven ${thing} — the kind of fat pitch Buffett waits for.`;
    }
  } else if (badge === 'WARM_BISCUIT') {
    if (badgeSource === 'dream') {
      second = 'Still above your Dream Entry — fine for a small routine add while you wait for your price.';
    } else if (qualityCapped) {
      second = 'The price looks cheap, but the quality isn’t proven enough to call it golden — small, steady adds only.';
    } else if ((discountPct ?? 0) > 0.02) {
      second = 'That’s a modest discount — fine for a regular DCA add, but not a reason to throw extra cash at it.';
    } else {
      second = 'That’s roughly fair value — fine for a scheduled add, with no reason to rush extra cash in.';
    }
  } else {
    second =
      badgeSource === 'dream'
        ? 'Still well above your Dream Entry — let the price come to you.'
        : 'It’s still baking at a premium price; patience usually pays more than chasing, so new cash likely works harder elsewhere.';
  }
  return `${first} ${second}`;
}

const MOAT_LABEL: Record<Moat, string> = { FORTRESS: 'Fortress moat', WIDE: 'Wide moat', NARROW: 'Narrow moat' };

/** Short, factual "ingredients" for a shareable recipe card (max 4). Same facts as the verdict. */
export function ingredientLines(input: {
  snapshot: AssetSnapshot;
  sma200: number | null;
  drawdownPct: number | null;
  qualityScore: number;
  moat: Moat;
  fearGreed: FearGreed | null;
}): string[] {
  const { snapshot: s, sma200, drawdownPct, qualityScore, moat, fearGreed } = input;
  const out: string[] = [];
  const f = s.fundamentals;
  if (s.kind === 'stock' && f?.pe && f.peMedian5y) out.push(`P/E ${r1(f.pe)}× vs its usual ${r1(f.peMedian5y)}×`);
  if (sma200) {
    const gap = s.price / sma200 - 1;
    out.push(Math.abs(gap) < 0.03 ? 'Right on its 200-day average' : `${pct(gap)} ${gap < 0 ? 'below' : 'above'} its 200-day average`);
  }
  if (drawdownPct != null && drawdownPct >= 0.1) out.push(`${pct(drawdownPct)} off its 52-week high`);
  if (s.kind === 'crypto' && fearGreed) out.push(`Crypto mood: ${fearGreed.label} (${fearGreed.value})`);
  out.push(`Quality ${qualityScore}/100 · ${MOAT_LABEL[moat]}`);
  return out.slice(0, 4);
}

/** 1 sentence for any >4% daily or >10% weekly move. Null when nothing unusual happened. */
export function catalystLine(ctx: VerdictContext, now = Date.now()): string | null {
  const { meta, snapshot: s, fearGreed } = ctx;
  const d1 = s.change1dPct;
  const d7 = s.change7dPct;
  let move: { pct: number; window: 'today' | 'this week' } | null = null;
  if (d1 != null && Math.abs(d1) >= 4) move = { pct: d1, window: 'today' };
  else if (d7 != null && Math.abs(d7) >= 10) move = { pct: d7, window: 'this week' };
  if (!move) return null;

  const dir = move.pct > 0 ? 'Up' : 'Down';
  const size = `${Math.abs(move.pct).toFixed(1)}%`;
  const lookback = move.window === 'today' ? 2 * DAY_MS : 8 * DAY_MS;
  const news = (s.news ?? [])
    .filter((n) => now - n.datetime <= lookback)
    .sort((a, b) => b.datetime - a.datetime)[0];
  const today = startOfDay(now);
  const recentEarnings = (s.earnings ?? []).find((e) => {
    const t = Date.parse(`${e.date}T12:00:00`);
    return t <= now && today - startOfDay(t) <= 4 * DAY_MS;
  });

  if (news) {
    return `${dir} ${size} ${move.window} — likely tied to: “${trimHeadline(news.headline)}” (${news.source}).`;
  }
  if (recentEarnings) {
    return `${dir} ${size} ${move.window}, right after its ${shortDate(recentEarnings.date)} earnings — the market is re-pricing one quarter, so check whether the long-term story actually changed.`;
  }
  if (s.kind === 'crypto' && fearGreed) {
    return `${dir} ${size} ${move.window} with no single headline — with crypto sentiment at “${fearGreed.label}” (${fearGreed.value}), this looks like market-wide mood, not ${meta.name}-specific news.`;
  }
  return `${dir} ${size} ${move.window} with no company-specific headline — likely broad market or sector movement.`;
}

function hourLabel(hour?: string): string {
  if (hour === 'bmo') return ', before the open';
  if (hour === 'amc') return ', after the close';
  return '';
}

/** Pre-earnings "What Matters" (≤7 days out) and post-earnings overreaction check (≤7 days after). */
export function earningsCheck(ctx: VerdictContext, now = Date.now()): EarningsCheck | null {
  const { snapshot: s } = ctx;
  if (s.kind !== 'stock' || !s.earnings?.length) return null;
  const today = startOfDay(now);
  const withT = s.earnings
    .map((e) => ({ e, t: startOfDay(Date.parse(`${e.date}T12:00:00`)) }))
    .filter((x) => Number.isFinite(x.t));

  const upcoming = withT
    .filter((x) => x.t >= today && x.t - today <= 7 * DAY_MS && x.e.epsActual == null)
    .sort((a, b) => a.t - b.t)[0];
  if (upcoming) {
    const daysAway = Math.round((upcoming.t - today) / DAY_MS);
    const f = s.fundamentals;
    const bullets: string[] = [];
    if (f?.revenueGrowth != null) {
      bullets.push(
        `Revenue is growing about ${Math.round(f.revenueGrowth)}% a year — the real question is whether that pace holds, not this quarter’s penny.`,
      );
    }
    if (f?.operatingMargin != null) {
      bullets.push(`Operating margin is ${Math.round(f.operatingMargin)}% — watch for any squeeze from costs, pricing or competition.`);
    }
    if (upcoming.e.epsEstimate != null) {
      bullets.push(
        `Analysts expect about $${upcoming.e.epsEstimate.toFixed(2)} per share. One quarter’s beat or miss rarely changes a 10-year thesis.`,
      );
    }
    bullets.push('Listen for anything that weakens the moat: pricing power, customer loyalty or market share.');
    const when = daysAway === 0 ? 'Earnings today' : `Earnings in ${daysAway} day${daysAway === 1 ? '' : 's'}`;
    return {
      phase: 'pre',
      date: upcoming.e.date,
      daysAway,
      headline: `${when} (${shortDate(upcoming.e.date)}${hourLabel(upcoming.e.hour)}) — what actually matters`,
      bullets: bullets.slice(0, 4),
      overreaction: false,
    };
  }

  const past = withT
    .filter((x) => x.t < today + DAY_MS && today - x.t <= 7 * DAY_MS && (x.t < today || x.e.epsActual != null))
    .sort((a, b) => b.t - a.t)[0];
  if (!past) return null;

  const daysSince = Math.round((today - past.t) / DAY_MS);
  // Last close before the market could react to the report.
  const cutoff = past.e.hour === 'amc' ? past.t + DAY_MS : past.t;
  const before = [...s.history].reverse().find((p) => p.t < cutoff);
  const move = before ? s.price / before.close - 1 : null;
  const { epsActual, epsEstimate, revenueActual, revenueEstimate } = past.e;
  const epsSurprise =
    epsActual != null && epsEstimate != null && epsEstimate !== 0 ? (epsActual - epsEstimate) / Math.abs(epsEstimate) : null;

  const bullets: string[] = [];
  if (epsSurprise != null && epsActual != null && epsEstimate != null) {
    bullets.push(
      `EPS came in at $${epsActual.toFixed(2)} vs $${epsEstimate.toFixed(2)} expected — a ${pct(epsSurprise)} ${epsSurprise >= 0 ? 'beat' : 'miss'}.`,
    );
  }
  if (revenueActual != null && revenueEstimate != null && revenueEstimate > 0) {
    const rs = revenueActual / revenueEstimate - 1;
    bullets.push(`Revenue ${rs >= 0 ? 'beat' : 'missed'} expectations by ${pct(rs)}.`);
  }
  if (move != null) bullets.push(`The stock has moved ${move >= 0 ? '+' : '−'}${pct(move)} since the report.`);

  const beatButDown = epsSurprise != null && epsSurprise > 0 && move != null && move <= -0.05;
  const bigSwing = move != null && Math.abs(move) >= 0.12;
  const overreaction = beatButDown || bigSwing;
  if (beatButDown) {
    bullets.push('Looks like an overreaction: the business beat expectations but the price fell. If the thesis holds, that’s a gift for patient buyers.');
  } else if (bigSwing) {
    bullets.push('That’s a big swing for one quarter — re-read the thesis; if it still holds, price noise isn’t a reason to act.');
  } else {
    bullets.push('The reaction looks proportionate — nothing here a long-term holder needs to act on.');
  }

  return {
    phase: 'post',
    date: past.e.date,
    daysAway: -daysSince,
    headline:
      daysSince === 0
        ? `Reported today (${shortDate(past.e.date)})`
        : `Reported ${daysSince} day${daysSince === 1 ? '' : 's'} ago (${shortDate(past.e.date)})`,
    bullets,
    overreaction,
  };
}
