// The Buffett lens, computed from data — never chosen by hand.
//
//   moatCheck()  — How durable is the competitive advantage? Fortress · Wide · Narrow, with the
//                  evidence behind it and whether the call is clear or borderline.
//   buffettFit() — Does this pass Buffett's tests at all? Fits · Toss-up · Outside the playbook,
//                  with the bullet-point case for and against.
//
// Both are deterministic: same data, same verdict, same words. Thresholds live in BUFFETT.
import { clamp } from '../lib/stats';
import type { AssetMeta, AssetSnapshot, BuffettFit, Evidence, FitVerdict, Moat, MoatCheckResult, MoatSource } from '../types';

export const BUFFETT = {
  /** Moat score (share of points) needed for each level */
  fortressAt: 0.88,
  wideAt: 0.55,
  /** Within this of a boundary the call is "borderline" */
  borderline: 0.06,
  /** ROE Buffett considers a sign of a wonderful business */
  roeBar: 15,
  /** Insurers and lenders carry big equity cushions — ~10% on equity is already solid */
  roeBarFinancial: 10,
  /** Gross margin that signals pricing power (Buffett's rule of thumb: 40%+, consistently) */
  pricingPowerGM: 40,
  /** Operating-margin range ÷ average above this = margins swing with the cycle */
  cyclicalSwing: 0.8,
  /** Stocks: years in business for full / partial track-record credit */
  trackStrong: 50,
  trackOk: 20,
  /** Annualised volatility above which crypto "swings too hard" */
  cryptoWildVol: 70,
} as const;

export const MOAT_LABEL: Record<Moat, string> = { FORTRESS: 'Fortress', WIDE: 'Wide', NARROW: 'Narrow' };

/** What each level means, in Buffett's terms. */
export const MOAT_MEANING: Record<Moat, { short: string; long: string }> = {
  FORTRESS: {
    short: 'Near-unbreachable — built over decades',
    long: 'Buffett’s “economic castle” at its strongest: an edge so entrenched that even a rich, determined rival couldn’t realistically break it for decades. Expect pricing power and high returns year after year. These are the businesses he is happy to hold forever.',
  },
  WIDE: {
    short: 'Durable edge — likely 10–20 years',
    long: 'A real competitive advantage that should keep returns above average for a decade or two. Rivals can chip at the edges, so it’s worth re-checking the evidence each year, but the castle stands.',
  },
  NARROW: {
    short: 'Real but shallow — could erode within a decade',
    long: 'Some advantage, but competitors or new technology could wear it down. Buffett would want a bigger discount (margin of safety) before buying, and would keep the position smaller.',
  },
};

export const SOURCE_LABEL: Record<MoatSource, string> = {
  brand: 'Brand people pay more for',
  network: 'Network effect — more users make it more valuable',
  switching: 'Painful to switch away from',
  cost: 'Lowest-cost operator',
  intangibles: 'Patents, licences or rare know-how',
  scale: 'Scale rivals can’t match',
};

/** How much each source of advantage counts (max 2 points in total). */
const SOURCE_WEIGHT: Record<MoatSource, number> = { network: 1.2, switching: 1, intangibles: 1, brand: 0.9, cost: 0.7, scale: 0.5 };

export const FIT_LABEL: Record<FitVerdict, string> = { FITS: 'Fits the playbook', TOSS_UP: 'Toss-up', OUTSIDE: 'Outside the playbook' };

const pct = (v: number, d = 0) => `${v.toFixed(d)}%`;
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const toneOf = (points: number, max = 2): Evidence['tone'] => (points >= max - 0.4 ? 'for' : points < 0.75 ? 'against' : 'mixed');
const roeBarOf = (meta: AssetMeta) => (meta.financial ? BUFFETT.roeBarFinancial : BUFFETT.roeBar);

export function yearsSince(since: number, now = Date.now()): number {
  return Math.max(0, new Date(now).getFullYear() - since);
}

function trackRecord(meta: AssetMeta, now: number): { points: number; e: Evidence } {
  const years = yearsSince(meta.since, now);
  const crypto = meta.kind === 'crypto';
  const [strong, ok] = crypto ? [12, 8] : [BUFFETT.trackStrong, BUFFETT.trackOk];
  const points = years >= strong ? 2 : years >= ok ? 1 : 0;
  const text = crypto
    ? points === 2
      ? `Running since ${meta.since} (${years} years) and has recovered from several 70%+ crashes.`
      : points === 1
        ? `Running since ${meta.since} (${years} years) — a real record, but shorter than the leaders’.`
        : `Launched in ${meta.since} — only ${years} years old, so it hasn’t been tested by many full cycles.`
    : points === 2
      ? `In business since ${meta.since} — ${years} years of surviving recessions, rivals and fads.`
      : points === 1
        ? `In business since ${meta.since} (${years} years) — proven, though not yet through many decades.`
        : `Founded in ${meta.since} — only ${years} years old; the advantage is still being proven.`;
  return { points, e: { tone: toneOf(points), label: 'Track record', text } };
}

function sourcesEvidence(sources: MoatSource[]): { points: number; e: Evidence } {
  const points = Math.min(2, sources.reduce((sum, src) => sum + SOURCE_WEIGHT[src], 0));
  const text = sources.length
    ? `${sources.map((s) => SOURCE_LABEL[s]).join(' · ')}.`
    : 'No clear, lasting source of advantage — mostly competing on product or hype.';
  return { points, e: { tone: toneOf(points), label: 'Where the edge comes from', text } };
}

// ---------------- Moat Check ----------------

export function moatCheck(meta: AssetMeta, s: AssetSnapshot, now = Date.now()): MoatCheckResult {
  const f = s.fundamentals;
  const sources = meta.moatSources;
  const measurable = meta.kind === 'stock' && f != null && (f.roe != null || f.grossMargin != null || (f.roeHistory?.length ?? 0) > 0);

  if (!measurable) {
    const evidence = [trackRecord(meta, now).e, sourcesEvidence(sources).e];
    evidence.push(
      meta.kind === 'crypto'
        ? {
            tone: 'mixed',
            label: 'No financial statements',
            text: 'Crypto has no profits or margins to measure, so this is a judgment call on network strength and track record — not a measurement.',
          }
        : { tone: 'mixed', label: 'Limited data', text: 'Not enough financial history loaded to measure the moat yet.' },
    );
    return {
      verdict: meta.defaultMoat,
      clarity: 'curated',
      leaning: null,
      score: null,
      evidence,
      sources,
      summary: `Curated read: ${MOAT_LABEL[meta.defaultMoat]}. There are no financials to measure, so treat it as a judgment call.`,
    };
  }

  let points = 0;
  let max = 0;
  const evidence: Evidence[] = [];
  const add = (p: number, m: number, e: Evidence) => {
    points += p;
    max += m;
    evidence.push(e);
  };

  // 1. Pricing power — high, steady gross margins mean customers pay up. Low-cost operators
  //    (Costco, Home Depot) win the other way: judge them on how steady their thin margin is.
  const gm = f!.grossMargin;
  const gmHist = f!.grossMarginHistory ?? [];
  const gmRange = gmHist.length >= 5 ? Math.max(...gmHist) - Math.min(...gmHist) : null;
  const lowCostModel = sources.includes('cost') && gm != null && gm < 35;
  if (!meta.financial && gm != null && lowCostModel) {
    const p = gmRange == null ? 1 : gmRange <= 3 ? 2 : gmRange <= 6 ? 1 : 0;
    const steady = gmRange != null ? `, within ${gmRange.toFixed(1)} pts for ${gmHist.length} years` : '';
    add(p, 2, {
      tone: toneOf(p),
      label: 'Low prices are the moat',
      text: `Gross margin is only ${pct(gm)}${steady} — by design: customers come back because it’s cheapest, and rivals can’t undercut that ${p === 2 ? 'reliably' : 'easily'}.`,
    });
  } else if (!meta.financial && gm != null) {
    const p = gm >= BUFFETT.pricingPowerGM ? 2 : gm >= 20 ? 1 : 0;
    const steady = gmRange != null && gmRange <= 6 ? `, within ${gmRange.toFixed(0)} pts for ${gmHist.length} years` : '';
    const meaning =
      p === 2 ? 'customers pay up for what it sells' : p === 1 ? `below Buffett’s ${BUFFETT.pricingPowerGM}% rule of thumb — real competition` : 'thin margins in a crowded market';
    add(p, 2, { tone: toneOf(p), label: 'Pricing power', text: `Gross margin ${pct(gm)}${steady} — ${meaning}.` });
  }

  // 2. Returns on capital, year after year — the clearest fingerprint of a moat.
  const roeHist = f!.roeHistory ?? [];
  const bar = roeBarOf(meta);
  if (roeHist.length >= 4) {
    const good = roeHist.filter((v) => v >= bar).length;
    const share = good / roeHist.length;
    const mean = avg(roeHist);
    const p = share >= 0.9 && mean >= bar + 5 ? 2 : share >= 0.6 ? 1 : 0;
    const meaning = p === 2 ? 'rivals haven’t been able to compete it away' : p === 1 ? 'good, with some soft years' : 'returns haven’t been protected';
    add(p, 2, {
      tone: toneOf(p),
      label: 'High returns, year after year',
      text: `Return on equity above ${bar}%${meta.financial ? ' (the bar for a financial company)' : ''} in ${good} of the last ${roeHist.length} years (average ${pct(mean)}) — ${meaning}.`,
    });
  } else {
    const r = f!.roe5y ?? f!.roe;
    if (r != null) {
      const p = r >= bar + 10 ? 2 : r >= bar ? 1 : 0;
      add(p, 2, { tone: toneOf(p), label: 'Returns on capital', text: `Return on equity ${pct(r)} (multi-year history not available).` });
    }
  }

  // 3. Margin durability — is the edge holding, widening, eroding, or just riding a cycle?
  const om = f!.operatingMarginHistory ?? [];
  if (om.length >= 6) {
    const recent = avg(om.slice(0, 3));
    const early = avg(om.slice(-3));
    const delta = recent - early;
    const swing = (Math.max(...om) - Math.min(...om)) / Math.max(Math.abs(avg(om)), 1);
    let p: number;
    let meaning: string;
    if (swing > BUFFETT.cyclicalSwing) {
      p = 0;
      meaning = `it has swung between ${pct(Math.min(...om))} and ${pct(Math.max(...om))} — profits follow a cycle (like commodity prices), not a moat`;
    } else if (sources.includes('cost')) {
      p = delta >= 0 && recent > 0 ? 2 : delta >= -2 ? 1 : 0;
      meaning = p === 2 ? 'a low-cost edge that’s holding' : p === 1 ? 'roughly steady' : 'the cost edge is narrowing';
    } else {
      p = recent >= 25 && delta >= -2 ? 2 : recent >= 15 && delta >= -5 ? 1 : 0;
      meaning =
        p === 2
          ? 'the edge is holding or widening'
          : p === 1
            ? 'solid, worth watching'
            : delta < -5
              ? 'competition is squeezing it'
              : 'steady but modest — not much room for error';
    }
    add(p, 2, {
      tone: toneOf(p),
      label: 'Is the edge holding?',
      text: `Operating margin ${delta >= 0 ? 'up' : 'down'} from ${pct(early)} to ${pct(recent)} over ${om.length} years — ${meaning}.`,
    });
  } else if (f!.operatingMargin != null) {
    const p = f!.operatingMargin >= 25 ? 2 : f!.operatingMargin >= 12 ? 1 : 0;
    add(p, 2, { tone: toneOf(p), label: 'Operating margin', text: `Operating margin ${pct(f!.operatingMargin)} today (no multi-year trend available).` });
  }

  const tr = trackRecord(meta, now);
  add(tr.points, 2, tr.e);
  const src = sourcesEvidence(sources);
  add(src.points, 2, src.e);

  const score = max ? points / max : 0;
  let verdict: Moat = score >= BUFFETT.fortressAt ? 'FORTRESS' : score >= BUFFETT.wideAt ? 'WIDE' : 'NARROW';
  let clarity: MoatCheckResult['clarity'] = 'clear';
  let leaning: Moat | null = null;
  if (Math.abs(score - BUFFETT.fortressAt) < BUFFETT.borderline) {
    clarity = 'borderline';
    leaning = verdict === 'FORTRESS' ? 'WIDE' : 'FORTRESS';
  } else if (Math.abs(score - BUFFETT.wideAt) < BUFFETT.borderline) {
    clarity = 'borderline';
    leaning = verdict === 'WIDE' ? 'NARROW' : 'WIDE';
  }
  // On a borderline call, the long-run curated read breaks the tie.
  if (clarity === 'borderline' && leaning === meta.defaultMoat) [verdict, leaning] = [leaning, verdict];

  const strong = evidence.filter((e) => e.tone === 'for').map((e) => e.label.toLowerCase());
  const weak = evidence.filter((e) => e.tone !== 'for').map((e) => e.label.toLowerCase());
  const summary =
    clarity === 'clear'
      ? verdict === 'NARROW'
        ? `Clearly Narrow — the data doesn’t show a durable edge${weak.length ? ` (weak on ${weak.slice(0, 2).join(' and ')})` : ''}.`
        : `Clearly ${MOAT_LABEL[verdict]} — ${strong.length >= 4 ? 'the numbers and the business model agree' : `strong on ${strong.slice(0, 2).join(' and ')}`}.`
      : `Borderline ${MOAT_LABEL[verdict]} / ${MOAT_LABEL[leaning!]} — ${strong.length ? `strong on ${strong.slice(0, 2).join(' and ')}` : 'mixed evidence'}${weak.length ? `, softer on ${weak.slice(0, 2).join(' and ')}` : ''}.`;

  return { verdict, clarity, leaning, score: Math.round(score * 100) / 100, evidence, sources, summary };
}

// ---------------- Buffett Fit ----------------

export function annualVolatility(s: AssetSnapshot): number | null {
  if (s.historyApprox || s.history.length < 60) return null;
  const rets: number[] = [];
  for (let i = 1; i < s.history.length; i++) rets.push(Math.log(s.history[i].close / s.history[i - 1].close));
  const mean = avg(rets);
  const sd = Math.sqrt(avg(rets.map((r) => (r - mean) ** 2)));
  return sd * Math.sqrt(s.kind === 'crypto' ? 365 : 252) * 100;
}

function verdictFrom(evidence: Evidence[], cap: FitVerdict | null): FitVerdict {
  const fors = evidence.filter((e) => e.tone === 'for').length;
  const against = evidence.filter((e) => e.tone === 'against').length;
  let v: FitVerdict = fors >= 4 && against <= 1 ? 'FITS' : against >= 3 || fors <= 1 ? 'OUTSIDE' : 'TOSS_UP';
  if (cap === 'TOSS_UP' && v === 'FITS') v = 'TOSS_UP';
  return v;
}

function fitSummary(v: FitVerdict, evidence: Evidence[], crypto: boolean): string {
  const fors = evidence.filter((e) => e.tone === 'for').length;
  if (v === 'FITS') return `Fits the playbook — passes ${fors} of ${evidence.length} Buffett tests.`;
  if (v === 'TOSS_UP')
    return crypto
      ? 'A toss-up — strong network and track record, but it fails Buffett’s core test (no cash flows). Weigh both sides.'
      : 'A toss-up — real strengths and real question marks. Weigh both sides below.';
  return 'Outside the Buffett playbook — fine as a small, deliberate bet, not a core long-term hold.';
}

export function buffettFit(meta: AssetMeta, s: AssetSnapshot, moat: MoatCheckResult, now = Date.now()): BuffettFit {
  const evidence: Evidence[] = [];
  const moatTone: Evidence['tone'] = moat.verdict === 'NARROW' ? 'against' : moat.clarity === 'borderline' && moat.leaning === 'NARROW' ? 'mixed' : 'for';
  const moatText = `${MOAT_LABEL[moat.verdict]} moat${moat.clarity === 'borderline' ? ' (borderline)' : moat.clarity === 'curated' ? ' (curated read)' : ''} — ${MOAT_MEANING[moat.verdict].short.toLowerCase()}.`;

  if (meta.kind === 'crypto') {
    evidence.push({
      tone: 'against',
      label: 'No cash flows',
      text: 'Buffett values an asset by the cash it produces for owners. Crypto produces none, and he has said he wouldn’t own it.',
    });
    evidence.push(trackRecord(meta, now).e);
    const leader = meta.symbol === 'BTC' || meta.symbol === 'ETH';
    evidence.push(
      leader
        ? { tone: 'for', label: 'Network size', text: 'One of the two largest, most liquid networks — the hardest to displace.' }
        : { tone: 'against', label: 'Network size', text: 'A smaller network competing with bigger ones — easier to be displaced.' },
    );
    const vol = annualVolatility(s);
    if (vol != null) {
      const tone: Evidence['tone'] = vol > BUFFETT.cryptoWildVol ? 'against' : vol > 40 ? 'mixed' : 'for';
      evidence.push({
        tone,
        label: 'Price swings',
        text: `Swings about ${pct(vol)} a year${tone === 'against' ? ' — patience gets very hard at that volatility' : tone === 'mixed' ? ' — wild by stock standards, calm for crypto' : ''}.`,
      });
    }
    evidence.push({ tone: moatTone, label: 'Moat', text: moatText });
    const verdict = verdictFrom(evidence, 'TOSS_UP');
    return { verdict, evidence, summary: fitSummary(verdict, evidence, true) };
  }

  const f = s.fundamentals ?? {};
  evidence.push({ tone: moatTone, label: 'Durable moat', text: moatText });

  // Consistent profitability on owners' money
  const roeHist = f.roeHistory ?? [];
  const bar = roeBarOf(meta);
  if (roeHist.length >= 4) {
    const good = roeHist.filter((v) => v >= bar).length;
    const share = good / roeHist.length;
    evidence.push({
      tone: share >= 0.8 ? 'for' : share >= 0.5 ? 'mixed' : 'against',
      label: 'Consistent profitability',
      text: `Earned over ${bar}% on shareholders’ money in ${good} of ${roeHist.length} years${meta.financial ? ' (the bar for a financial company)' : ''}.`,
    });
  } else if (f.roe != null) {
    evidence.push({
      tone: f.roe >= bar ? 'for' : f.roe >= 8 ? 'mixed' : 'against',
      label: 'Profitability',
      text: `Return on equity ${pct(f.roe)} today.`,
    });
  }

  // Conservative debt
  if (meta.financial) {
    evidence.push({
      tone: 'mixed',
      label: 'Debt',
      text: 'A financial company — borrowing is part of the business model, so judge it on underwriting and credit quality instead.',
    });
  } else if (f.debtToEquity != null) {
    const de = f.debtToEquity;
    const covered = (f.fcfYield ?? 0) >= 3;
    const tone: Evidence['tone'] = de <= 0.5 ? 'for' : de <= 1.5 || covered ? 'mixed' : 'against';
    const text =
      de <= 0.5
        ? `Debt is just ${de.toFixed(1)}× equity — a conservative balance sheet.`
        : tone === 'mixed'
          ? `Debt is ${de.toFixed(1)}× equity${de > 1.5 ? ', but strong cash flow covers it (often from buybacks)' : ' — manageable'}.`
          : `Debt is ${de.toFixed(1)}× equity — more leverage than Buffett usually likes.`;
    evidence.push({ tone, label: 'Debt', text });
  }

  // Growing earnings
  const growth = f.epsGrowth5y ?? f.revenueGrowth5y ?? f.revenueGrowth;
  if (growth != null) {
    const what = f.epsGrowth5y != null ? 'Earnings per share' : 'Revenue';
    evidence.push({
      tone: growth >= 7 ? 'for' : growth >= 2 ? 'mixed' : 'against',
      label: 'Growing earnings',
      text: `${what} ${growth >= 0 ? 'up' : 'down'} about ${pct(Math.abs(growth))} a year over 5 years${growth >= 7 ? '' : growth >= 2 ? ' — steady, not fast' : ' — not compounding'}.`,
    });
  }

  // Owner earnings (free cash flow)
  if (f.fcfYield != null) {
    evidence.push(
      f.fcfYield > 0
        ? { tone: 'for', label: 'Owner earnings', text: `Generates real free cash — ${pct(f.fcfYield, 1)} of its market value per year at today’s price.` }
        : { tone: 'against', label: 'Owner earnings', text: 'Free cash flow is negative — it consumes cash rather than producing it.' },
    );
  } else if (f.netMargin != null) {
    evidence.push({
      tone: f.netMargin > 5 ? 'for' : f.netMargin > 0 ? 'mixed' : 'against',
      label: 'Profit margin',
      text: `Keeps ${pct(f.netMargin)} of revenue as profit.`,
    });
  }

  // Buffett's own bar here is "a long record of consistent results" — 25+ years passes.
  const years = yearsSince(meta.since, now);
  evidence.push(
    years >= 25
      ? { tone: 'for', label: 'Track record', text: `In business since ${meta.since} — ${years} years of results through recessions and rivals.` }
      : years >= 10
        ? { tone: 'mixed', label: 'Track record', text: `In business since ${meta.since} (${years} years) — a real record, but young by Buffett’s standards.` }
        : { tone: 'against', label: 'Track record', text: `Founded in ${meta.since} — too young to know how it holds up through a full cycle.` },
  );

  const verdict = verdictFrom(evidence, meta.conviction === 'speculative' ? 'TOSS_UP' : null);
  return { verdict, evidence, summary: fitSummary(verdict, evidence, false) };
}

/** Moat level → score used in the quality blend. */
export const MOAT_SCORE: Record<Moat, number> = { FORTRESS: 85, WIDE: 65, NARROW: 45 };
export const moatScoreOf = (m: MoatCheckResult) => clamp(MOAT_SCORE[m.verdict], 0, 100);
