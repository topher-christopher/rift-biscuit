// Pies — the dollar-aware portfolio restructuring view ("Buffett Core + Capped Calculated Risk").
//
// Unlike the rest of the app (bags, never balances), the Pies tab DOES keep share counts and
// lot prices, because rebalancing, drift trims and GTC limit-order quantities need them. It is
// still private by construction: everything lives in this phone's localStorage
// (`rift:portfolio:v2`) and in snapshot files you export yourself. Nothing here is ever sent to
// Supabase, Claude, or put on a share card.

/** The three isolated pies. */
export type PieId = 'core' | 'stocks' | 'crypto';
export const PIE_ORDER: PieId[] = ['core', 'stocks', 'crypto'];

export type Account = 'TAXABLE' | 'ROTH' | 'CRYPTO';

/** Pie 1 buckets: Taxable growth (SCHG) 45% · Roth equities (VT + SWPPX) 45% · Roth Treasury buffer (SCHO) 10%. */
export type CoreBucket = 'GROWTH' | 'ROTH_EQUITY' | 'TREASURY';
export const CORE_BUCKETS: CoreBucket[] = ['GROWTH', 'ROTH_EQUITY', 'TREASURY'];

export type StockRole = 'TURNAROUND_VALUE' | 'AI_GROWTH' | 'LEGACY_HOLD' | 'FALLING_KNIFE';
export type CryptoRole = 'CRYPTO_ANCHOR' | 'ASYMMETRIC_BET' | 'FALLING_KNIFE_ALT';
export type RoleTag = 'CORE_INDEX' | StockRole | CryptoRole;
export const STOCK_ROLES: StockRole[] = ['TURNAROUND_VALUE', 'AI_GROWTH', 'LEGACY_HOLD', 'FALLING_KNIFE'];
export const CRYPTO_ROLES: CryptoRole[] = ['CRYPTO_ANCHOR', 'ASYMMETRIC_BET', 'FALLING_KNIFE_ALT'];

/** One lot. BUY lots set the blended cost; SELL lots reduce shares (average-cost method). */
export interface Tranche {
  id: string;
  /** YYYY-MM-DD, or '' when you don't know it yet */
  date: string;
  /** Shares or coins, always positive */
  shares: number;
  /** Price per share / coin, in dollars. null = you haven't entered your cost yet (weights still work). */
  price: number | null;
  side: 'BUY' | 'SELL';
}

/** The three boxes that unlock a capped DCA on a flagged position. */
export interface Conviction {
  growing: boolean;
  balanceSheet: boolean;
  catalyst: boolean;
}

export interface Position {
  id: string;
  /** Display ticker, e.g. SCHG, ADBE, RENDER */
  symbol: string;
  name: string;
  pie: PieId;
  account: Account;
  role: RoleTag;
  /** Pie 1 only */
  coreBucket?: CoreBucket | null;
  /** Crypto only: CoinGecko coin id for live prices (resolved automatically when empty) */
  coingeckoId?: string | null;
  tranches: Tranche[];
  /** On your watchlist: not bought yet — monitored for an entry and eligible for spare cash */
  watch?: boolean;
  /** Target weight inside its pie, percent. null = an equal share of whatever the other targets leave. (Pie 1 uses its 45/45/10 buckets.) */
  targetPct?: number | null;
  /** Rough dollars held, until you enter real lots (e.g. "≈ $800 of BTC") */
  valueEstimate?: number | null;
  /** How many DCA tranches you plan for this position (progress dots), 1–6. Default 3. */
  plannedTranches: number;
  /** Optional dollar size you're building toward (e.g. RENDER $300) */
  targetAmount?: number | null;
  /** Fallback quote you type in, used when no live price is available (e.g. mutual funds offline) */
  manualPrice?: number | null;
  /** GTC rungs you've told the app are placed at your broker (rung index → true) */
  gtcPlaced?: number[];
  conviction?: Conviction;
  /** Part of the starter sample — replace with your real lots */
  sample?: boolean;
  /** Sample positions only: a fixed demo price, so the sample tells a steady story whatever the market does */
  samplePrice?: number | null;
  addedAt: string;
}

export interface Guardrails {
  /** Pie 1 share of the whole portfolio, percent (default 75 → 25% calculated-risk cap) */
  coreTargetPct: number;
  /** Pie 3 share of the whole portfolio, percent (default 10). Pie 2 gets the rest of the risk sleeve. */
  cryptoTargetPct: number;
  /** A slice this many percentage points off its target counts as drifted (default 5) */
  driftBandPct: number;
  /** Your taxable broker lets you buy fractional shares of stocks (default off → whole shares) */
  fractionalStocks: boolean;
  /** Max for any single stock or non-anchor altcoin, percent of total (default 5) */
  singleCapPct: number;
  /** Max for all non-anchor altcoins together, percent of total (default 10) */
  altCapPct: number;
  /** Optional: your usual monthly deposit, for "months to catch up" */
  monthlyDeposit: number | null;
}

export interface PortfolioData {
  version: 1;
  positions: Position[];
  guardrails: Guardrails;
}

/** Where a position's current price came from. */
export type PriceSource = 'live' | 'cached' | 'manual' | 'demo' | 'cost' | 'none';

export interface PriceQuote {
  price: number;
  source: PriceSource;
  /** ms epoch the quote was fetched (live/cached) */
  at?: number;
}
