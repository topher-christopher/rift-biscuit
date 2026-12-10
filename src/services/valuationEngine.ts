// Valuation engine — the 4-tier scale.
//
// Every asset gets ONE badge, best entry first:
//   BLUE_RIBBON     – Dream Entry: at/below YOUR Dream Entry price, or an extreme discount
//                     (capitulation-level) on a high-quality business
//   GOLDEN_BISCUIT  – Amazing Entry: a strong discount to its fair-price anchor
//   WARM_BISCUIT    – DCA Only: roughly fair — fine for routine adds, no reason to rush
//   STILL_BAKING    – Look Elsewhere: priced at a premium; new cash likely works harder elsewhere
//
// Fair-price anchor
//   Stocks: 60% "P/E mean reversion" (price × 5-yr median P/E ÷ current P/E) + 40% 200-day SMA.
//   Crypto: the 200-day SMA (Mayer Multiple = 1.0). No earnings, so confidence tops out at medium.
//   Fallback for either: a point 60% of the way up the 52-week range (low confidence).
//
// Discount = (fair − price) ÷ fair. Thresholds live in ENGINE below and are documented in CLAUDE.md.
import { buyZoneWinRate, clamp, sma } from '../lib/stats';
import type {
  AssetMeta,
  AssetSettings,
  AssetSnapshot,
  Badge,
  Evaluation,
  FearGreed,
  Fundamentals,
  Moat,
} from '../types';
import { buffettFit, MOAT_SCORE, moatCheck } from './buffett';
import { catalystLine, earningsCheck, priceVerdict, type VerdictContext } from './plainEnglish';

export { MOAT_SCORE };

export const ENGINE = {
  stock: { ribbon: 0.25, golden: 0.12, warm: -0.05, zoneDrop: 0.12 },
  crypto: { ribbon: 0.35, golden: 0.2, warm: -0.1, zoneDrop: 0.2 },
  /** Price within this band ABOVE your Dream Entry counts as Golden */
  dreamGoldenBand: 0.08,
  /** Minimum quality for each tier; below it the badge is capped one tier down */
  qualityGate: { golden: 40, ribbon: 60 },
  /** Extreme fear (≤25) lowers crypto thresholds by this much; extreme greed (≥75) raises them */
  sentimentShift: 0.05,
  peWeight: 0.6,
  smaWeight: 0.4,
  buyZoneHorizonDays: 60,
} as const;
/** Curated speculative names lose this many quality points (keeps them out of the top tiers). */
export const SPECULATIVE_PENALTY = 15;

const TIER_RANK: Record<Badge, number> = { STILL_BAKING: 0, WARM_BISCUIT: 1, GOLDEN_BISCUIT: 2, BLUE_RIBBON: 3 };
const RANK_TIER: Badge[] = ['STILL_BAKING', 'WARM_BISCUIT', 'GOLDEN_BISCUIT', 'BLUE_RIBBON'];
export const tierRank = (b: Badge) => TIER_RANK[b];
const minTier = (a: Badge, b: Badge): Badge => RANK_TIER[Math.min(TIER_RANK[a], TIER_RANK[b])];

/** 0..100 business-quality score: 70% fundamentals + 30% moat (from the Moat Check), or moat alone without fundamentals. */
export function computeQuality(meta: AssetMeta, f?: Fundamentals, moat: Moat = meta.defaultMoat): number {
  const moatScore = MOAT_SCORE[moat] - (meta.conviction === 'speculative' ? SPECULATIVE_PENALTY : 0);
  if (meta.kind === 'crypto' || !f) return clamp(moatScore, 0, 100);
  const parts: Array<[number | null | undefined, (v: number) => number]> = [
    [f.roe, (v) => (v >= 20 ? 100 : v >= 12 ? 70 : v >= 5 ? 40 : 10)],
    [f.operatingMargin, (v) => (v >= 25 ? 100 : v >= 15 ? 75 : v >= 5 ? 45 : 15)],
    [f.netMargin, (v) => (v >= 15 ? 100 : v >= 8 ? 70 : v >= 2 ? 45 : 10)],
    [f.revenueGrowth, (v) => (v >= 10 ? 100 : v >= 3 ? 70 : v >= 0 ? 45 : 15)],
    [f.debtToEquity, (v) => (v <= 0.5 ? 100 : v <= 1.5 ? 70 : v <= 3 ? 40 : 15)],
  ];
  const scored = parts.filter(([v]) => v != null && Number.isFinite(v)).map(([v, fn]) => fn(v as number));
  if (scored.length < 2) return clamp(moatScore, 0, 100);
  const metric = scored.reduce((a, b) => a + b, 0) / scored.length;
  return Math.round(clamp(metric * 0.7 + moatScore * 0.3, 0, 100));
}

export interface FairPrice {
  fair: number | null;
  anchor: string;
  confidence: 'high' | 'medium' | 'low';
}

export function computeFairPrice(s: AssetSnapshot, sma200: number | null): FairPrice {
  const f = s.fundamentals;
  if (s.kind === 'stock') {
    let peAnchor: number | null = null;
    if (f?.pe && f.peMedian5y && f.pe > 0 && f.peMedian5y > 0) {
      peAnchor = s.price * clamp(f.peMedian5y / f.pe, 0.5, 2);
    }
    if (peAnchor && sma200) {
      return {
        fair: ENGINE.peWeight * peAnchor + ENGINE.smaWeight * sma200,
        anchor: 'its own 5-year P/E history plus its 200-day average',
        confidence: 'high',
      };
    }
    if (peAnchor) return { fair: peAnchor, anchor: 'its own 5-year P/E history', confidence: 'medium' };
    if (sma200) return { fair: sma200, anchor: 'its 200-day average', confidence: 'medium' };
  } else if (sma200) {
    return { fair: sma200, anchor: 'its 200-day average (Mayer Multiple 1.0)', confidence: 'medium' };
  }
  if (s.high52w && s.low52w && s.high52w > s.low52w) {
    return {
      fair: s.low52w + 0.6 * (s.high52w - s.low52w),
      anchor: 'its 52-week trading range',
      confidence: 'low',
    };
  }
  return { fair: null, anchor: 'not enough data', confidence: 'low' };
}

export function thresholdsFor(kind: AssetMeta['kind'], fearGreed: FearGreed | null) {
  const base = ENGINE[kind];
  let shift = 0;
  if (kind === 'crypto' && fearGreed) {
    if (fearGreed.value <= 25) shift = -ENGINE.sentimentShift;
    else if (fearGreed.value >= 75) shift = ENGINE.sentimentShift;
  }
  return { ribbon: base.ribbon + shift, golden: base.golden + shift, warm: base.warm + shift, zoneDrop: base.zoneDrop };
}

/**
 * Doneness Gauge position (0..1). Four equal zones — Still Baking · Warm · Golden · Blue Ribbon —
 * with entryStrength mapped piecewise-linearly into each.
 */
export function donenessOf(strength: number, ribbonStrength: number): number {
  if (strength < 0) return 0.25 * clamp(1 + strength / 1.5, 0, 1);
  if (strength < 1) return 0.25 + 0.25 * strength;
  if (strength < ribbonStrength) return 0.5 + (0.25 * (strength - 1)) / Math.max(ribbonStrength - 1, 0.01);
  return 0.75 + 0.25 * clamp(strength - ribbonStrength, 0, 1);
}

export interface EvaluateInput {
  meta: AssetMeta;
  snapshot: AssetSnapshot;
  fearGreed: FearGreed | null;
  settings?: AssetSettings | null;
  now?: number;
}

export function evaluateAsset({ meta, snapshot: s, fearGreed, settings, now = Date.now() }: EvaluateInput): Evaluation {
  const closes = s.history.map((p) => p.close);
  const sma200 = s.historyApprox ? null : sma(closes, 200);
  const high = s.high52w ?? (closes.length ? Math.max(...closes) : null);
  const low = s.low52w ?? (closes.length ? Math.min(...closes) : null);
  const drawdownPct = high ? Math.max(0, (high - s.price) / high) : null;
  const rangePosition = high && low && high > low ? clamp((s.price - low) / (high - low), 0, 1) : null;
  const mayerMultiple = sma200 ? s.price / sma200 : null;

  const mc = moatCheck(meta, s, now);
  const moat = mc.verdict;
  const fit = buffettFit(meta, s, mc, now);
  const qualityScore = computeQuality(meta, s.fundamentals, moat);
  const fair = computeFairPrice({ ...s, high52w: high, low52w: low }, sma200);
  const th = thresholdsFor(meta.kind, fearGreed);
  const discountPct = fair.fair ? (fair.fair - s.price) / fair.fair : null;
  const span = th.golden - th.warm;
  const autoRibbonStrength = (th.ribbon - th.warm) / span;

  // ---- automated badge ----
  let autoBadge: Badge = 'STILL_BAKING';
  let autoStrength = -1;
  let qualityCapped = false;
  if (discountPct != null) {
    autoStrength = (discountPct - th.warm) / span;
    if (discountPct >= th.ribbon) autoBadge = 'BLUE_RIBBON';
    else if (discountPct >= th.golden) autoBadge = 'GOLDEN_BISCUIT';
    else if (discountPct >= th.warm) autoBadge = 'WARM_BISCUIT';
    if (autoBadge === 'BLUE_RIBBON' && qualityScore < ENGINE.qualityGate.ribbon) {
      autoBadge = 'GOLDEN_BISCUIT';
      qualityCapped = true;
      autoStrength = Math.min(autoStrength, autoRibbonStrength - 0.01);
    }
    if (autoBadge === 'GOLDEN_BISCUIT' && qualityScore < ENGINE.qualityGate.golden) {
      autoBadge = 'WARM_BISCUIT';
      qualityCapped = true;
      autoStrength = Math.min(autoStrength, 0.95);
    }
  }

  // ---- manual Dream Entry override (your personal Blue Ribbon price) ----
  const dream = settings?.dreamEntryPrice && settings.dreamEntryPrice > 0 ? settings.dreamEntryPrice : null;
  let badge = autoBadge;
  let entryStrength = autoStrength;
  let ribbonStrength = autoRibbonStrength;
  let badgeSource: 'auto' | 'dream' = 'auto';
  if (dream) {
    badgeSource = 'dream';
    ribbonStrength = 2;
    const upper = dream * (1 + ENGINE.dreamGoldenBand);
    if (s.price <= upper) {
      // Golden at 1..2 (upper band → dream), Blue Ribbon ≥ 2 (at or below dream)
      entryStrength = 1 + (upper - s.price) / (upper - dream);
      badge = s.price <= dream ? 'BLUE_RIBBON' : 'GOLDEN_BISCUIT';
    } else {
      // Above your Dream band: the engine's view, but never better than Warm — you said you'd wait.
      badge = minTier(autoBadge, 'WARM_BISCUIT');
      entryStrength = Math.min(autoStrength, 0.99);
    }
  }

  const idealEntryPrice = dream ?? (fair.fair ? fair.fair * (1 - th.golden) : null);
  const ribbonEntryPrice = dream ?? (fair.fair ? fair.fair * (1 - th.ribbon) : null);
  const dcaEntryPrice = fair.fair ? fair.fair * (1 - th.warm) : null;
  const buyZone = s.historyApprox
    ? null
    : buyZoneWinRate(s.history, th.zoneDrop, ENGINE.buyZoneHorizonDays);

  const ctx: VerdictContext = {
    meta,
    snapshot: s,
    fearGreed,
    badge,
    badgeSource,
    qualityCapped: badgeSource === 'auto' && qualityCapped,
    discountPct,
    sma200,
    drawdownPct,
    dreamEntryPrice: dream,
  };

  return {
    symbol: meta.symbol,
    kind: meta.kind,
    price: s.price,
    badge,
    autoBadge,
    badgeSource,
    qualityCapped,
    fairPrice: fair.fair,
    fairAnchor: fair.anchor,
    confidence: fair.confidence,
    discountPct,
    entryStrength,
    ribbonStrength,
    doneness: donenessOf(entryStrength, ribbonStrength),
    valueScore: Math.round(clamp(35 + entryStrength * 30, 0, 100)),
    idealEntryPrice,
    ribbonEntryPrice,
    dcaEntryPrice,
    dreamEntryPrice: dream,
    qualityScore,
    moat,
    moatCheck: mc,
    fit,
    sma200,
    mayerMultiple,
    drawdownPct,
    rangePosition,
    buyZone,
    explanations: {
      priceVerdictPlainEnglish: priceVerdict(ctx),
      catalystLine: catalystLine(ctx, now),
      longTermThesis: meta.defaultThesis,
      earningsCheck: earningsCheck(ctx, now),
    },
    enhanced: false,
  };
}

/** Sort for the Warming Tray and Holds: deepest entry (relative to its own thresholds) first. */
export function byDiscountDepth(a: Evaluation, b: Evaluation): number {
  return tierRank(b.badge) - tierRank(a.badge) || b.entryStrength - a.entryStrength;
}

export const isOnTray = (b: Badge) => b !== 'STILL_BAKING';
