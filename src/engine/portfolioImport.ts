// Pies data in and out: cleaning anything loaded, bulk import (CSV or JSON rows), and JSON
// snapshot export / import. Pure — no localStorage — so it is easy to test.
import { defaultsFor } from '../data/portfolioSeed';
import { isoDate, uid } from '../lib/format';
import type {
  Account,
  Conviction,
  CoreBucket,
  Guardrails,
  PieId,
  Position,
  PortfolioData,
  RoleTag,
  Tranche,
} from '../types/portfolio';
import { CORE_BUCKETS, CRYPTO_ROLES, STOCK_ROLES } from '../types/portfolio';
import { DEFAULT_GUARDRAILS } from './restructureEngine';

export const SNAPSHOT_KIND = 'rift-biscuit-pies';

// ---------------------------------------------------------------- tolerant parsers

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : null);

export const cleanSymbol = (v: unknown): string | null => {
  const s = str(v, 20)?.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
  return s ? s : null;
};

/** "$1,234.50" → 1234.5. Positive numbers only. */
export function positiveNumber(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** YYYY-MM-DD, M/D/YYYY or M/D/YY → YYYY-MM-DD. */
export function dayOf(v: unknown, fallback: string): string {
  const s = str(v, 40)?.trim();
  if (!s) return fallback;
  if (s === '?' || s.toLowerCase() === 'unknown') return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? isoDate(new Date(t)) : fallback;
}

export function pieOf(v: unknown): PieId | null {
  const s = str(v, 20)?.trim().toLowerCase();
  if (!s) return null;
  if (['core', '1', 'pie1', 'pie 1', 'index', 'etf'].includes(s)) return 'core';
  if (['stocks', 'stock', '2', 'pie2', 'pie 2', 'equity'].includes(s)) return 'stocks';
  if (['crypto', 'coin', 'coins', '3', 'pie3', 'pie 3', 'alt', 'alts'].includes(s)) return 'crypto';
  return null;
}

export function accountOf(v: unknown): Account | null {
  const s = str(v, 20)?.trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith('tax') || s === 'brokerage' || s === 'individual') return 'TAXABLE';
  if (s.startsWith('roth') || s === 'ira') return 'ROTH';
  if (s.startsWith('crypto') || s === 'exchange' || s === 'wallet') return 'CRYPTO';
  return null;
}

const ROLE_WORDS: Array<[RegExp, RoleTag]> = [
  [/^core[_ ]?index$/, 'CORE_INDEX'],
  [/turnaround|value/, 'TURNAROUND_VALUE'],
  [/^ai|growth/, 'AI_GROWTH'],
  [/legacy|hold/, 'LEGACY_HOLD'],
  [/anchor/, 'CRYPTO_ANCHOR'],
  [/asym|bet/, 'ASYMMETRIC_BET'],
  [/knife|underwater/, 'FALLING_KNIFE'],
];

/** Free-text role → a role that fits the pie (a falling knife in crypto is FALLING_KNIFE_ALT). */
export function roleOf(v: unknown, pie: PieId): RoleTag | null {
  const s = str(v, 40)?.trim().toLowerCase();
  if (!s) return null;
  const exact = s.toUpperCase() as RoleTag;
  let role: RoleTag | null = [...STOCK_ROLES, ...CRYPTO_ROLES, 'CORE_INDEX'].includes(exact) ? exact : null;
  if (!role) role = ROLE_WORDS.find(([re]) => re.test(s))?.[1] ?? null;
  if (!role) return null;
  return fitRole(role, pie);
}

/** Keep a role inside its pie's vocabulary. */
export function fitRole(role: RoleTag, pie: PieId): RoleTag {
  if (pie === 'core') return 'CORE_INDEX';
  if (pie === 'crypto') {
    if (role === 'FALLING_KNIFE') return 'FALLING_KNIFE_ALT';
    return (CRYPTO_ROLES as RoleTag[]).includes(role) ? role : 'ASYMMETRIC_BET';
  }
  if (role === 'FALLING_KNIFE_ALT') return 'FALLING_KNIFE';
  return (STOCK_ROLES as RoleTag[]).includes(role) ? role : 'LEGACY_HOLD';
}

// ---------------------------------------------------------------- cleaning stored / imported data

function cleanTranche(t: any, today: string): Tranche | null {
  const shares = positiveNumber(t?.shares ?? t?.qty ?? t?.quantity);
  const price = positiveNumber(t?.price ?? t?.cost);
  if (!shares) return null;
  const side = String(t?.side ?? '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  if (!price && side === 'SELL') return null; // a sell needs its price
  return {
    id: str(t?.id, 64) || uid(),
    date: t?.date === '' ? '' : dayOf(t?.date, today),
    shares,
    price: price ?? null,
    side,
  };
}

function cleanPosition(p: any, now: string): Position | null {
  const symbol = cleanSymbol(p?.symbol);
  if (!symbol) return null;
  const pie = pieOf(p?.pie) ?? defaultsFor(symbol).pie;
  const d = defaultsFor(symbol, pie);
  const today = now.slice(0, 10);
  const conviction = p?.conviction && typeof p.conviction === 'object' ? (p.conviction as Partial<Conviction>) : null;
  const planned = Math.round(Number(p?.plannedTranches));
  return {
    id: str(p?.id, 64) || uid(),
    symbol,
    name: str(p?.name, 80)?.trim() || d.name,
    pie,
    account: accountOf(p?.account) ?? d.account,
    role: fitRole((roleOf(p?.role, pie) ?? d.role) as RoleTag, pie),
    coreBucket: pie === 'core' ? (CORE_BUCKETS.includes(p?.coreBucket) ? (p.coreBucket as CoreBucket) : d.coreBucket) : null,
    coingeckoId: pie === 'crypto' ? str(p?.coingeckoId, 80)?.trim() || d.coingeckoId : null,
    tranches: (Array.isArray(p?.tranches) ? p.tranches : []).map((t: unknown) => cleanTranche(t, today)).filter(Boolean) as Tranche[],
    plannedTranches: Number.isFinite(planned) && planned >= 1 && planned <= 6 ? planned : 3,
    watch: p?.watch === true,
    targetPct: pie !== 'core' && Number.isFinite(Number(p?.targetPct)) && p?.targetPct !== null && p?.targetPct !== '' && Number(p.targetPct) >= 0 && Number(p.targetPct) <= 100 ? Number(p.targetPct) : null,
    valueEstimate: positiveNumber(p?.valueEstimate),
    targetAmount: positiveNumber(p?.targetAmount),
    manualPrice: positiveNumber(p?.manualPrice),
    gtcPlaced: Array.isArray(p?.gtcPlaced) ? [...new Set<number>(p.gtcPlaced.filter((i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < 3))] : [],
    conviction: conviction
      ? { growing: conviction.growing === true, balanceSheet: conviction.balanceSheet === true, catalyst: conviction.catalyst === true }
      : undefined,
    sample: p?.sample === true,
    samplePrice: p?.sample === true ? positiveNumber(p?.samplePrice) : null,
    addedAt: typeof p?.addedAt === 'string' && Number.isFinite(Date.parse(p.addedAt)) ? p.addedAt : now,
  };
}

function cleanGuardrails(g: any): Guardrails {
  const pct = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
  };
  const coreTargetPct = pct(g?.coreTargetPct, 0, 100, DEFAULT_GUARDRAILS.coreTargetPct);
  return {
    coreTargetPct,
    cryptoTargetPct: Math.min(100 - coreTargetPct, pct(g?.cryptoTargetPct, 0, 100, DEFAULT_GUARDRAILS.cryptoTargetPct)),
    singleCapPct: pct(g?.singleCapPct, 0.5, 100, DEFAULT_GUARDRAILS.singleCapPct),
    altCapPct: pct(g?.altCapPct, 0, 100, DEFAULT_GUARDRAILS.altCapPct),
    driftBandPct: pct(g?.driftBandPct, 1, 50, DEFAULT_GUARDRAILS.driftBandPct),
    fractionalStocks: g?.fractionalStocks === true,
    monthlyDeposit: positiveNumber(g?.monthlyDeposit),
  };
}

/** Normalise anything shaped roughly like PortfolioData. Unknown fields are dropped. */
export function normalisePortfolio(raw: any, now = new Date().toISOString()): PortfolioData {
  const positions = (Array.isArray(raw?.positions) ? raw.positions : []).map((p: unknown) => cleanPosition(p, now)).filter(Boolean) as Position[];
  const seen = new Set<string>();
  return {
    version: 1,
    guardrails: cleanGuardrails(raw?.guardrails),
    positions: positions.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))),
  };
}

// ---------------------------------------------------------------- snapshot files

export function serializeSnapshot(data: PortfolioData, now = new Date()): string {
  return JSON.stringify({ kind: SNAPSHOT_KIND, exportedAt: now.toISOString(), data }, null, 2);
}

export type ParsedSnapshot = { ok: true; data: PortfolioData } | { ok: false; error: string };

export function parseSnapshot(text: string): ParsedSnapshot {
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That isn’t a Pies snapshot (not valid JSON).' };
  }
  if (json?.kind !== SNAPSHOT_KIND || !json.data) return { ok: false, error: 'That isn’t a Pies snapshot.' };
  return { ok: true, data: normalisePortfolio(json.data) };
}

// ---------------------------------------------------------------- bulk import rows

export interface ImportRow {
  symbol: string;
  shares: number;
  /** null = cost not known yet */
  price: number | null;
  date: string;
  side: 'BUY' | 'SELL';
  pie: PieId | null;
  role: string | null;
  account: Account | null;
}

export interface ParsedRows {
  rows: ImportRow[];
  errors: string[];
}

const HEADER_ALIASES: Record<keyof Omit<ImportRow, 'role'> | 'role', string[]> = {
  symbol: ['symbol', 'ticker', 'coin', 'asset'],
  shares: ['shares', 'qty', 'quantity', 'coins', 'units', 'amount'],
  price: ['price', 'cost', 'avg', 'avg_cost', 'avgcost', 'average_cost', 'cost_basis_per_share', 'price_per_share'],
  date: ['date', 'bought', 'buy_date', 'trade_date'],
  side: ['side', 'type', 'action'],
  pie: ['pie', 'sleeve'],
  role: ['role', 'tag', 'roletag'],
  account: ['account', 'acct'],
};

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if ((ch === ',' || ch === '\t' || ch === ';') && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function rowFrom(rec: Record<string, unknown>, today: string, label: string, errors: string[]): ImportRow | null {
  const symbol = cleanSymbol(rec.symbol);
  const shares = positiveNumber(rec.shares);
  const price = positiveNumber(rec.price);
  if (!symbol) {
    errors.push(`${label}: no ticker`);
    return null;
  }
  const side = String(rec.side ?? '').trim().toUpperCase().startsWith('S') ? 'SELL' : 'BUY';
  if (!shares || (!price && side === 'SELL')) {
    errors.push(`${label} (${symbol}): needs a positive share count${side === 'SELL' ? ' and price' : ''}`);
    return null;
  }
  return {
    symbol,
    shares,
    price: price ?? null,
    date: rec.date == null || rec.date === '' ? (price ? today : '') : dayOf(rec.date, today),
    side,
    pie: pieOf(rec.pie),
    role: str(rec.role, 40)?.trim() || null,
    account: accountOf(rec.account),
  };
}

/**
 * Paste-friendly import. Accepts:
 *  • CSV / TSV with or without a header — default column order: symbol, shares, price, date, pie, role, account, side
 *  • a JSON array of rows ({ symbol, shares, price, date?, pie?, role?, account?, side? })
 *  • a JSON array of positions with tranches[] (or a Pies snapshot — use Restore for a full replace)
 */
export function parseImport(text: string, today = isoDate(new Date())): ParsedRows {
  const trimmed = text.trim();
  const errors: string[] = [];
  if (!trimmed) return { rows: [], errors };

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let json: any;
    try {
      json = JSON.parse(trimmed);
    } catch {
      return { rows: [], errors: ['That looks like JSON but doesn’t parse.'] };
    }
    const list: any[] = Array.isArray(json) ? json : Array.isArray(json?.positions) ? json.positions : Array.isArray(json?.data?.positions) ? json.data.positions : [json];
    const rows: ImportRow[] = [];
    list.forEach((item, i) => {
      if (Array.isArray(item?.tranches)) {
        item.tranches.forEach((t: any, j: number) => {
          const r = rowFrom({ ...t, symbol: item.symbol, pie: item.pie, role: item.role, account: item.account }, today, `Item ${i + 1}.${j + 1}`, errors);
          if (r) rows.push(r);
        });
      } else {
        const r = rowFrom(
          { symbol: item?.symbol ?? item?.ticker, shares: item?.shares ?? item?.qty ?? item?.quantity, price: item?.price ?? item?.cost, date: item?.date, pie: item?.pie, role: item?.role, account: item?.account, side: item?.side },
          today,
          `Item ${i + 1}`,
          errors,
        );
        if (r) rows.push(r);
      }
    });
    return { rows, errors };
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  let cols: Array<keyof typeof HEADER_ALIASES | null> = ['symbol', 'shares', 'price', 'date', 'pie', 'role', 'account', 'side'];
  const first = splitCsvLine(lines[0] ?? '').map((c) => c.toLowerCase().replace(/[^a-z_]/g, ''));
  const looksLikeHeader = first.some((c) => HEADER_ALIASES.symbol.includes(c)) && !first.some((c) => positiveNumber(c));
  if (looksLikeHeader) {
    cols = first.map((c) => (Object.keys(HEADER_ALIASES) as Array<keyof typeof HEADER_ALIASES>).find((k) => HEADER_ALIASES[k].includes(c)) ?? null);
    lines.shift();
  }
  const rows: ImportRow[] = [];
  lines.forEach((line, i) => {
    const cells = splitCsvLine(line);
    const rec: Record<string, unknown> = {};
    cols.forEach((c, j) => {
      if (c && cells[j] != null && cells[j] !== '') rec[c] = cells[j];
    });
    const r = rowFrom(rec, today, `Line ${i + 1 + (looksLikeHeader ? 1 : 0)}`, errors);
    if (r) rows.push(r);
  });
  return { rows, errors };
}

export interface MergeResult {
  data: PortfolioData;
  added: string[];
  updated: string[];
  lots: number;
}

/** Add imported lots: to an existing position with the same ticker (and pie), else a new position with sensible defaults. */
export function mergeRows(data: PortfolioData, rows: ImportRow[], now = new Date().toISOString()): MergeResult {
  const positions = data.positions.map((p) => ({ ...p, tranches: [...p.tranches] }));
  const added: string[] = [];
  const updated = new Set<string>();
  for (const r of rows) {
    let pos = positions.find((p) => p.symbol === r.symbol && (!r.pie || p.pie === r.pie));
    if (!pos) {
      const d = defaultsFor(r.symbol, r.pie);
      pos = {
        id: uid(),
        symbol: r.symbol,
        ...d,
        account: r.account ?? d.account,
        role: fitRole((roleOf(r.role, d.pie) ?? d.role) as RoleTag, d.pie),
        tranches: [],
        plannedTranches: 3,
        targetAmount: null,
        targetPct: null,
        manualPrice: null,
        gtcPlaced: [],
        addedAt: now,
      };
      positions.push(pos);
      added.push(r.symbol);
    } else {
      if (pos.sample) {
        // Real lots replace the test ones the first time you import into a starter ticker.
        pos.tranches = [];
        pos.sample = false;
        pos.samplePrice = null;
      }
      if (r.side === 'BUY') pos.watch = false;
      // A row with your cost replaces a "shares only, cost unknown" placeholder for the same shares.
      if (r.price && pos.tranches.length && pos.tranches.every((t) => t.price == null)) pos.tranches = [];
      pos.valueEstimate = null;
      if (r.role) pos.role = fitRole((roleOf(r.role, pos.pie) ?? pos.role) as RoleTag, pos.pie);
      if (r.account) pos.account = r.account;
      if (!added.includes(r.symbol)) updated.add(r.symbol);
    }
    pos.tranches.push({ id: uid(), date: r.date, shares: r.shares, price: r.price, side: r.side });
  }
  return { data: { ...data, positions }, added, updated: [...updated], lots: rows.length };
}
