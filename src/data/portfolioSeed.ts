// Starter state for the Pies tab — your actual setup (Dec 2026):
//  • Pie 1 core 90/10 (SCHG / VT + SWPPX sweep / SCHO): NOT funded yet, so it carries clearly
//    marked TEST lots at fixed demo prices. "Clear test lots" empties it, ready for real buys.
//  • Pie 2 taxable stocks: your real share counts. Average costs aren't entered yet, so weights
//    work now and gains / sell ladders appear once you add your cost in Edit.
//  • Pie 3 crypto: BTC ≈ $800 and ETH ≈ $250 as estimates until you enter coins; AIOZ and AVAX
//    held, waiting for coin counts.
//  • Watchlist: INTU, ADBE, MRVL and RENDER — monitored for entries and eligible for spare cash.
// Roles on the stocks are first guesses; retag them in Edit.
import { UNIVERSE_BY_SYMBOL } from './universe';
import type { Account, CoreBucket, PieId, Position, PortfolioData, RoleTag, Tranche } from '../types/portfolio';
import { DEFAULT_GUARDRAILS } from '../engine/restructureEngine';

/** Pie 1 tickers and where each belongs. */
export const CORE_DEFAULTS: Record<string, { bucket: CoreBucket; account: Account; name: string }> = {
  SCHG: { bucket: 'GROWTH', account: 'TAXABLE', name: 'Schwab U.S. Large-Cap Growth ETF' },
  VT: { bucket: 'ROTH_EQUITY', account: 'ROTH', name: 'Vanguard Total World Stock ETF' },
  SWPPX: { bucket: 'ROTH_EQUITY', account: 'ROTH', name: 'Schwab S&P 500 Index Fund (spare-change sweep)' },
  SCHO: { bucket: 'TREASURY', account: 'ROTH', name: 'Schwab Short-Term U.S. Treasury ETF (1–3 yr)' },
};

/** Common coins → CoinGecko ids (anything else is looked up by symbol on first refresh). */
export const KNOWN_COINS: Record<string, { id: string; name: string }> = {
  BTC: { id: 'bitcoin', name: 'Bitcoin' },
  ETH: { id: 'ethereum', name: 'Ethereum' },
  RENDER: { id: 'render-token', name: 'Render' },
  MANA: { id: 'decentraland', name: 'Decentraland' },
  AVAX: { id: 'avalanche-2', name: 'Avalanche' },
  AIOZ: { id: 'aioz-network', name: 'AIOZ Network' },
  SOL: { id: 'solana', name: 'Solana' },
  ADA: { id: 'cardano', name: 'Cardano' },
  DOT: { id: 'polkadot', name: 'Polkadot' },
  LINK: { id: 'chainlink', name: 'Chainlink' },
  XRP: { id: 'ripple', name: 'XRP' },
  DOGE: { id: 'dogecoin', name: 'Dogecoin' },
  LTC: { id: 'litecoin', name: 'Litecoin' },
  ATOM: { id: 'cosmos', name: 'Cosmos Hub' },
  NEAR: { id: 'near', name: 'NEAR Protocol' },
  SAND: { id: 'the-sandbox', name: 'The Sandbox' },
  GRT: { id: 'the-graph', name: 'The Graph' },
  FET: { id: 'fetch-ai', name: 'Fetch.ai' },
  ARB: { id: 'arbitrum', name: 'Arbitrum' },
  OP: { id: 'optimism', name: 'Optimism' },
  SUI: { id: 'sui', name: 'Sui' },
  APT: { id: 'aptos', name: 'Aptos' },
  TAO: { id: 'bittensor', name: 'Bittensor' },
  HBAR: { id: 'hedera-hashgraph', name: 'Hedera' },
  ALGO: { id: 'algorand', name: 'Algorand' },
  XLM: { id: 'stellar', name: 'Stellar' },
  FIL: { id: 'filecoin', name: 'Filecoin' },
  ICP: { id: 'internet-computer', name: 'Internet Computer' },
  IMX: { id: 'immutable-x', name: 'Immutable' },
  AXS: { id: 'axie-infinity', name: 'Axie Infinity' },
  SHIB: { id: 'shiba-inu', name: 'Shiba Inu' },
  PEPE: { id: 'pepe', name: 'Pepe' },
  INJ: { id: 'injective-protocol', name: 'Injective' },
  HNT: { id: 'helium', name: 'Helium' },
  AKT: { id: 'akash-network', name: 'Akash Network' },
  ONDO: { id: 'ondo-finance', name: 'Ondo' },
  POL: { id: 'polygon-ecosystem-token', name: 'Polygon' },
  MATIC: { id: 'matic-network', name: 'Polygon (MATIC)' },
};

const STOCK_NAMES: Record<string, string> = {
  INTU: 'Intuit',
  MRVL: 'Marvell Technology',
  BA: 'Boeing',
  DECK: 'Deckers Outdoor',
  DRI: 'Darden Restaurants',
  EAT: 'Brinker International',
  IOVA: 'Iovance Biotherapeutics',
  NOW: 'ServiceNow',
  RCL: 'Royal Caribbean',
  UBER: 'Uber',
};

export function nameFor(symbol: string): string {
  return CORE_DEFAULTS[symbol]?.name ?? UNIVERSE_BY_SYMBOL[symbol]?.name ?? KNOWN_COINS[symbol]?.name ?? STOCK_NAMES[symbol] ?? symbol;
}

export const isKnownCoin = (symbol: string) => Boolean(KNOWN_COINS[symbol] || UNIVERSE_BY_SYMBOL[symbol]?.kind === 'crypto');

export function coingeckoIdFor(symbol: string): string | null {
  return KNOWN_COINS[symbol]?.id ?? UNIVERSE_BY_SYMBOL[symbol]?.coingeckoId ?? null;
}

/** Sensible defaults for a new ticker. A pie you name wins; otherwise core tickers → Pie 1, coins → Pie 3. */
export function defaultsFor(symbol: string, pieHint?: PieId | null): Pick<Position, 'pie' | 'account' | 'role' | 'coreBucket' | 'coingeckoId' | 'name'> {
  const name = nameFor(symbol);
  const pie: PieId = pieHint ?? (CORE_DEFAULTS[symbol] ? 'core' : isKnownCoin(symbol) ? 'crypto' : 'stocks');
  if (pie === 'core') {
    const d = CORE_DEFAULTS[symbol];
    return { pie, name, account: d?.account ?? 'TAXABLE', role: 'CORE_INDEX', coreBucket: d?.bucket ?? 'GROWTH', coingeckoId: null };
  }
  if (pie === 'crypto') {
    const role: RoleTag = symbol === 'BTC' || symbol === 'ETH' ? 'CRYPTO_ANCHOR' : 'ASYMMETRIC_BET';
    return { pie, name, account: 'CRYPTO', role, coreBucket: null, coingeckoId: coingeckoIdFor(symbol) };
  }
  return { pie, name, account: 'TAXABLE', role: 'LEGACY_HOLD', coreBucket: null, coingeckoId: null };
}

let n = 0;
const lot = (date: string, shares: number, price: number | null, side: Tranche['side'] = 'BUY'): Tranche => ({
  id: `seed-lot-${++n}`,
  date,
  shares,
  price,
  side,
});

function seed(symbol: string, role: RoleTag, tranches: Tranche[], extra: Partial<Position> = {}): Position {
  const d = defaultsFor(symbol, extra.pie);
  return {
    id: `seed-${symbol.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    symbol,
    ...d,
    role,
    tranches,
    plannedTranches: 3,
    targetAmount: null,
    targetPct: null,
    manualPrice: null,
    gtcPlaced: [],
    addedAt: '2026-12-12T00:00:00.000Z',
    ...extra,
  };
}

/** Test lots for the unfunded core: fixed demo prices so the 90/10 pie can be tried out. */
const test = (samplePrice: number, tranches: Tranche[], extra: Partial<Position> = {}): Partial<Position> & { tranches: Tranche[] } => ({
  sample: true,
  samplePrice,
  tranches,
  ...extra,
});

/** You hold it — share count known, cost not entered yet. */
const held = (shares: number) => [lot('', shares, null)];

export function seedPortfolio(): PortfolioData {
  n = 0;
  const core = (symbol: string, t: ReturnType<typeof test>) => seed(symbol, 'CORE_INDEX', t.tranches, { ...t, plannedTranches: 6 });
  return {
    version: 1,
    guardrails: { ...DEFAULT_GUARDRAILS },
    positions: [
      // Pie 1 — core 90/10 (test data until you fund it)
      core('SCHG', test(31.5, [lot('2026-01-05', 100, 29.4), lot('2026-06-01', 40, 31.2)])),
      core('VT', test(136, [lot('2026-01-05', 22, 128), lot('2026-06-01', 8, 133)])),
      core('SWPPX', test(16.9, [lot('2026-06-01', 30, 16.5)])),
      core('SCHO', test(24.7, [lot('2026-01-05', 32, 24.6)])),
      // Pie 2 — taxable stocks you hold (real share counts; add your average cost in Edit)
      seed('AMZN', 'AI_GROWTH', held(3)),
      seed('BA', 'TURNAROUND_VALUE', held(8)),
      seed('BRK.B', 'LEGACY_HOLD', held(6)),
      seed('DECK', 'TURNAROUND_VALUE', held(7)),
      seed('DRI', 'LEGACY_HOLD', held(5)),
      seed('EAT', 'LEGACY_HOLD', held(50)),
      seed('GOOGL', 'AI_GROWTH', held(1)),
      seed('IOVA', 'LEGACY_HOLD', held(80)),
      seed('META', 'AI_GROWTH', held(1)),
      seed('NOW', 'AI_GROWTH', held(5)),
      seed('NVDA', 'AI_GROWTH', held(1)),
      seed('RCL', 'LEGACY_HOLD', held(5)),
      seed('UBER', 'AI_GROWTH', held(6)),
      // Pie 2 — watchlist: waiting for a good entry with spare cash
      seed('INTU', 'AI_GROWTH', [], { watch: true }),
      seed('ADBE', 'TURNAROUND_VALUE', [], { watch: true }),
      seed('MRVL', 'AI_GROWTH', [], { watch: true }),
      // Pie 3 — crypto
      seed('BTC', 'CRYPTO_ANCHOR', [], { valueEstimate: 800, targetPct: 55, plannedTranches: 3 }),
      seed('ETH', 'CRYPTO_ANCHOR', [], { valueEstimate: 250, targetPct: 20, plannedTranches: 3 }),
      seed('AIOZ', 'ASYMMETRIC_BET', [], { targetPct: 5 }),
      seed('AVAX', 'ASYMMETRIC_BET', [], { targetPct: 5 }),
      seed('RENDER', 'ASYMMETRIC_BET', [], { watch: true, targetPct: 15, targetAmount: 300 }),
    ],
  };
}

/** Test lots are only on the core; clearing them keeps the four core tickers, empty and ready. */
export const STARTER_SYMBOLS = ['SCHG', 'VT', 'SWPPX', 'SCHO'];
