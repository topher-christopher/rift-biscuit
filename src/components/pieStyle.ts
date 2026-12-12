import type { CoreBucket, Position, RoleTag } from '../types/portfolio';
import { bucketOf } from '../engine/restructureEngine';

// Pie slice colours. Four hues stepped for the dark card surface (#16191b) and checked with the
// dataviz palette validator (lightness band, chroma, CVD + normal-vision separation, 3:1 contrast).
// Blue / green / orange pass every check; magenta sits in the CVD warn band, so every slice is
// also named in the legend list, the centre label and on each position card. Never red.
export const PIE_HUE = {
  blue: '#4f8be0',
  green: '#2fa37f',
  magenta: '#c76bb0',
  orange: '#d97a32',
  other: '#6b7a86',
} as const;

/** Role → slice colour. Growth/bets blue, value/anchors green, steady holds magenta, falling knives orange. */
export const ROLE_COLOR: Record<RoleTag, string> = {
  CORE_INDEX: PIE_HUE.blue,
  TURNAROUND_VALUE: PIE_HUE.green,
  AI_GROWTH: PIE_HUE.blue,
  LEGACY_HOLD: PIE_HUE.magenta,
  FALLING_KNIFE: PIE_HUE.orange,
  CRYPTO_ANCHOR: PIE_HUE.green,
  ASYMMETRIC_BET: PIE_HUE.blue,
  FALLING_KNIFE_ALT: PIE_HUE.orange,
};

/** Pie 1 buckets: taxable growth blue, Roth equities green, Treasury buffer magenta. */
export const BUCKET_COLOR: Record<CoreBucket, string> = {
  GROWTH: PIE_HUE.blue,
  ROTH_EQUITY: PIE_HUE.green,
  TREASURY: PIE_HUE.magenta,
};

export const colorFor = (p: Position) => (p.pie === 'core' ? BUCKET_COLOR[bucketOf(p)] : ROLE_COLOR[p.role]);

/** The two macro segments: the core foundation and the calculated-risk sleeve. */
export const MACRO_COLOR = { core: PIE_HUE.green, risk: PIE_HUE.blue };

/** Top-level slices (the pie of pies). */
export const PIE_COLOR: Record<'core' | 'stocks' | 'crypto', string> = { core: PIE_HUE.green, stocks: PIE_HUE.blue, crypto: PIE_HUE.magenta };

export const ACCOUNT_CHIP: Record<Position['account'], string> = {
  TAXABLE: 'border-frost-700 text-frost-200',
  ROTH: 'border-sage-700 text-sage-200',
  CRYPTO: 'border-cornflower-700 text-cornflower-200',
};
