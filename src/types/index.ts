// Domain types for Risk It for the Biscuit.
// No quantities and no dollar balances anywhere: we never know how much money anyone holds.
// The only "how much" signal is a bag size (watchlist / small bag / fat bag). For profit-taking
// help a hold may carry an OPTIONAL average price paid per share and a first-buy date — those
// give gains in percent and the long-term tax clock, never a dollar figure.

export type AssetKind = 'stock' | 'crypto';

/** The 4-tier valuation scale, best entry first. */
export type Badge = 'BLUE_RIBBON' | 'GOLDEN_BISCUIT' | 'WARM_BISCUIT' | 'STILL_BAKING';
export const BADGE_ORDER: Badge[] = ['BLUE_RIBBON', 'GOLDEN_BISCUIT', 'WARM_BISCUIT', 'STILL_BAKING'];

/** How much of a position you have — without a single dollar figure. */
export type BagSize = 'WATCHLIST' | 'SMALL_BAG' | 'FAT_BAG';
export const BAG_ORDER: BagSize[] = ['FAT_BAG', 'SMALL_BAG', 'WATCHLIST'];

/** Durability of the competitive advantage, measured by the Buffett Moat Check. */
export type Moat = 'FORTRESS' | 'WIDE' | 'NARROW';
export type MoatSource = 'brand' | 'network' | 'switching' | 'cost' | 'intangibles' | 'scale';
/** Does the business pass Buffett's tests? Computed from data, never chosen. */
export type FitVerdict = 'FITS' | 'TOSS_UP' | 'OUTSIDE';

export type DataSource = 'mock' | 'cache' | 'live';
/** Curated tier. `speculative` caps the Buffett fit at a toss-up and costs quality points. */
export type Conviction = 'core' | 'quality' | 'speculative';

export interface AssetMeta {
  /** Display ticker, e.g. BTC, AAPL, BRK.B */
  symbol: string;
  name: string;
  kind: AssetKind;
  /** CoinGecko coin id (crypto only), e.g. "bitcoin" */
  coingeckoId?: string;
  sector?: string;
  conviction: Conviction;
  /** Curated moat read — used when there's too little data to measure, and as a tie-breaker */
  defaultMoat: Moat;
  /** Where the advantage comes from (curated) */
  moatSources: MoatSource[];
  /** Year founded (crypto: network launch) — the track-record test */
  since: number;
  /** Banks/insurers/card lenders: leverage and gross margin aren't meaningful tests */
  financial?: boolean;
  /** The moat in plain words: three curated bullets */
  defaultThesis: string[];
  /** On the curated quality list (shown on the Warming Tray) */
  inDiscovery: boolean;
}

export interface PricePoint {
  /** ms epoch, start of the trading day */
  t: number;
  close: number;
}

export interface EarningsEvent {
  date: string; // YYYY-MM-DD
  hour?: string; // bmo | amc | dmh | ''
  epsEstimate?: number | null;
  epsActual?: number | null;
  revenueEstimate?: number | null;
  revenueActual?: number | null;
  quarter?: number;
  year?: number;
}

export interface NewsItem {
  headline: string;
  source: string;
  url: string;
  /** ms epoch */
  datetime: number;
}

/** All ratios in percent (e.g. 45.2), except debtToEquity (a ratio) and P/E. */
export interface Fundamentals {
  pe?: number | null;
  /** Median annual P/E over the last ~5 fiscal years */
  peMedian5y?: number | null;
  grossMargin?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  roe?: number | null;
  roe5y?: number | null;
  revenueGrowth?: number | null; // YoY
  revenueGrowth5y?: number | null; // per year
  epsGrowth5y?: number | null; // per year
  debtToEquity?: number | null;
  /** Free cash flow ÷ market cap ("owner earnings yield") */
  fcfYield?: number | null;
  dividendYield?: number | null;
  /** Annual history, NEWEST first (percent) */
  roeHistory?: number[];
  grossMarginHistory?: number[];
  operatingMarginHistory?: number[];
}

export interface AssetSnapshot {
  symbol: string;
  kind: AssetKind;
  price: number;
  change1dPct: number | null;
  change7dPct: number | null;
  high52w: number | null;
  low52w: number | null;
  /** Daily closes, oldest → newest, up to ~1 year */
  history: PricePoint[];
  /** True when history was reconstructed from return anchors (no daily candles available) */
  historyApprox?: boolean;
  historyFetchedAt?: number;
  fundamentals?: Fundamentals;
  fundamentalsFetchedAt?: number;
  earnings?: EarningsEvent[];
  news?: NewsItem[];
  newsFetchedAt?: number;
  fetchedAt: number;
  source: DataSource;
}

export interface FearGreed {
  value: number;
  label: string;
  updatedAt: number;
}

export interface FearGreedPoint {
  /** ms epoch (day) */
  t: number;
  value: number;
}

export interface EarningsCheck {
  phase: 'pre' | 'post';
  date: string;
  /** Positive = days until; negative = days since */
  daysAway: number;
  headline: string;
  bullets: string[];
  overreaction: boolean;
}

export interface BuyZoneStats {
  /** 0..1 share of buy-zone days that were higher `horizonDays` later */
  rate: number;
  samples: number;
  horizonDays: number;
  zoneDropPct: number;
}

/** One fact-based argument, for or against. */
export interface Evidence {
  tone: 'for' | 'against' | 'mixed';
  label: string;
  text: string;
}

export interface MoatCheckResult {
  verdict: Moat;
  /** clear = data agrees · borderline = sits near a boundary · curated = too little data to measure */
  clarity: 'clear' | 'borderline' | 'curated';
  /** For borderline results: the level on the other side of the boundary */
  leaning: Moat | null;
  /** 0..1 share of moat points earned (null when curated) */
  score: number | null;
  evidence: Evidence[];
  sources: MoatSource[];
  summary: string;
}

export interface BuffettFit {
  verdict: FitVerdict;
  evidence: Evidence[];
  summary: string;
}

export interface Explanations {
  priceVerdictPlainEnglish: string;
  catalystLine: string | null;
  /** The moat in plain words (curated) */
  longTermThesis: string[];
  earningsCheck: EarningsCheck | null;
}

export interface Evaluation {
  symbol: string;
  kind: AssetKind;
  price: number;
  badge: Badge;
  /** What the automated engine says, ignoring any Dream Entry override */
  autoBadge: Badge;
  badgeSource: 'auto' | 'dream';
  /** Engine downgraded a tier because quality is unproven */
  qualityCapped: boolean;
  fairPrice: number | null;
  fairAnchor: string;
  confidence: 'high' | 'medium' | 'low';
  /** + = trading below fair price (a discount), − = premium */
  discountPct: number | null;
  /** Normalised entry depth: <0 still baking, 0..1 warm, ≥1 golden, ≥ ribbonStrength blue ribbon. Sort key. */
  entryStrength: number;
  /** entryStrength at which this asset earns a Blue Ribbon (depends on its thresholds) */
  ribbonStrength: number;
  /** 0..1 position on the Doneness Gauge: four equal zones, Still Baking → Blue Ribbon */
  doneness: number;
  /** 0..100 display score */
  valueScore: number;
  /** Golden line: Dream Entry if set, else fair × (1 − golden threshold) */
  idealEntryPrice: number | null;
  /** Blue Ribbon line: Dream Entry if set, else fair × (1 − ribbon threshold) */
  ribbonEntryPrice: number | null;
  /** Price at which it turns Warm (fine for routine adds) */
  dcaEntryPrice: number | null;
  dreamEntryPrice: number | null;
  qualityScore: number;
  moat: Moat;
  moatCheck: MoatCheckResult;
  fit: BuffettFit;
  sma200: number | null;
  mayerMultiple: number | null;
  drawdownPct: number | null;
  rangePosition: number | null;
  buyZone: BuyZoneStats | null;
  explanations: Explanations;
  enhanced: boolean;
}

// ---------- Private, per-phone data (localStorage only) ----------

export interface Hold {
  symbol: string;
  name: string;
  kind: AssetKind;
  coingeckoId?: string | null;
  addedAt: string;
  /** WATCHLIST = you own none yet */
  bag: BagSize;
  /** Optional average price paid PER SHARE/COIN — for gains in % and profit levels. Never a quantity. */
  entryPrice?: number | null;
  /** Optional first-buy date (YYYY-MM-DD) — starts the long-term tax clock */
  boughtAt?: string | null;
  /** "Forever hold": never suggest trims */
  forever?: boolean;
}

export interface AssetSettings {
  symbol: string;
  dreamEntryPrice: number | null;
  updatedAt?: string;
}

/** "Secured the Biscuit": WHEN you added. Never how much. */
export interface AddLog {
  id: string;
  symbol: string;
  at: string;
}

export interface Note {
  id: string;
  symbol: string;
  body: string;
  url?: string | null;
  createdAt: string;
}

export interface Profile {
  /** Optional name or initial printed on share cards ("Baked by …") */
  chefName: string;
  /** Your estimated tax rates on gains (percent) — only used for the sell-now-vs-wait math */
  taxShortPct: number;
  taxLongPct: number;
}

export interface UserData {
  version: 3;
  onboarded: boolean;
  holds: Hold[];
  settings: Record<string, AssetSettings>;
  addLogs: AddLog[];
  notes: Note[];
  profile: Profile;
}
