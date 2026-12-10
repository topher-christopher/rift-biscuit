// Pure helpers for the private, per-phone data file: empty state, migrations (v1 shared → v2
// plates → v3 bags), and backup export/import validation. Kept free of localStorage so it is easy
// to test. Unknown fields are always dropped, so a backup can never smuggle in balances.
import type { AddLog, AssetSettings, BagSize, Hold, Note, Profile, UserData } from '../types';

export const BACKUP_KIND = 'rift-biscuit-backup';
export const DEFAULT_TAX = { short: 24, long: 15 } as const;

const BAGS: BagSize[] = ['WATCHLIST', 'SMALL_BAG', 'FAT_BAG'];
/** v2 plate names → v3 bag sizes */
const PLATE_TO_BAG: Record<string, BagSize> = { HUNTING: 'WATCHLIST', NIBBLING: 'SMALL_BAG', FULL_PLATE: 'FAT_BAG' };

export function emptyData(): UserData {
  return {
    version: 3,
    onboarded: false,
    holds: [],
    settings: {},
    addLogs: [],
    notes: [],
    profile: { chefName: '', taxShortPct: DEFAULT_TAX.short, taxLongPct: DEFAULT_TAX.long },
  };
}

const str = (v: unknown, max = 1000): string | null => (typeof v === 'string' ? v.slice(0, max) : null);
const isoOr = (v: unknown, fallback: string): string => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : fallback);
const positive = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};
const dayOrNull = (v: unknown): string | null => {
  const s = str(v, 40);
  if (!s || !Number.isFinite(Date.parse(s))) return null;
  return s.slice(0, 10);
};
const symbolOf = (v: unknown): string | null => {
  const s = str(v, 20)?.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
  return s ? s : null;
};
const pctIn = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 60 ? n : fallback;
};

function bagOf(h: any): BagSize {
  if (BAGS.includes(h?.bag)) return h.bag;
  if (typeof h?.plate === 'string' && PLATE_TO_BAG[h.plate]) return PLATE_TO_BAG[h.plate];
  return 'SMALL_BAG';
}

function cleanHold(h: any, now: string): Hold | null {
  const symbol = symbolOf(h?.symbol);
  if (!symbol || (h.kind !== 'stock' && h.kind !== 'crypto')) return null;
  return {
    symbol,
    name: str(h.name, 80) || symbol,
    kind: h.kind,
    coingeckoId: str(h.coingeckoId ?? h.coingecko_id, 80),
    addedAt: isoOr(h.addedAt, now),
    bag: bagOf(h),
    entryPrice: positive(h.entryPrice),
    boughtAt: dayOrNull(h.boughtAt),
    forever: h.forever === true,
  };
}

function cleanSettings(s: any): AssetSettings | null {
  const symbol = symbolOf(s?.symbol);
  if (!symbol) return null;
  return { symbol, dreamEntryPrice: positive(s.dreamEntryPrice), updatedAt: str(s.updatedAt, 40) ?? undefined };
}

function cleanLog(l: any, now: string): AddLog | null {
  const symbol = symbolOf(l?.symbol);
  const id = str(l?.id, 64);
  if (!symbol || !id) return null;
  return { id, symbol, at: isoOr(l.at ?? l.loggedAt, now) };
}

function cleanNote(n: any, now: string): Note | null {
  const symbol = symbolOf(n?.symbol);
  const id = str(n?.id, 64);
  const body = str(n?.body, 1000)?.trim();
  if (!symbol || !id || !body) return null;
  return { id, symbol, body, url: str(n.url, 500), createdAt: isoOr(n.createdAt, now) };
}

/** Old free-text fields that no longer have a home become private notes, so nothing is lost. */
function migratedNotes(raw: any, now: string): Note[] {
  const out: Note[] = [];
  for (const h of Array.isArray(raw.holds) ? raw.holds : []) {
    const symbol = symbolOf(h?.symbol);
    const note = str(h?.offStrategyNote, 240)?.trim();
    if (symbol && note) out.push({ id: `m-why-${symbol}`, symbol, body: `Why I hold it: ${note}`, url: null, createdAt: now });
  }
  const settings = raw.settings && typeof raw.settings === 'object' ? Object.values(raw.settings) : [];
  for (const s of settings as any[]) {
    const symbol = symbolOf(s?.symbol);
    const thesis = Array.isArray(s?.thesis) ? s.thesis.map((b: unknown) => str(b, 180)?.trim()).filter(Boolean).slice(0, 3) : [];
    if (symbol && thesis.length) {
      out.push({ id: `m-thesis-${symbol}`, symbol, body: `My thesis:\n• ${thesis.join('\n• ')}`, url: null, createdAt: now });
    }
  }
  return out;
}

function cleanProfile(p: any): Profile {
  return {
    chefName: str(p?.chefName, 24)?.trim() ?? '',
    taxShortPct: pctIn(p?.taxShortPct, DEFAULT_TAX.short),
    taxLongPct: pctIn(p?.taxLongPct, DEFAULT_TAX.long),
  };
}

/** Normalise anything shaped roughly like UserData (v1 shared data, v2, v3, or a backup file). */
export function normaliseData(raw: any, now = new Date().toISOString()): UserData {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') return base;
  const holds = (Array.isArray(raw.holds) ? raw.holds : []).map((h: unknown) => cleanHold(h, now)).filter(Boolean) as Hold[];
  const settingsList = raw.settings && typeof raw.settings === 'object' ? Object.values(raw.settings) : [];
  const settings: Record<string, AssetSettings> = {};
  for (const s of settingsList) {
    const c = cleanSettings(s);
    if (c) settings[c.symbol] = c;
  }
  const notes = [
    ...migratedNotes(raw, now),
    ...((Array.isArray(raw.notes) ? raw.notes : []).map((n: unknown) => cleanNote(n, now)).filter(Boolean) as Note[]),
  ];
  const seenHold = new Set<string>();
  const seenNote = new Set<string>();
  return {
    version: 3,
    onboarded: raw.onboarded === true || holds.length > 0,
    holds: holds.filter((h) => (seenHold.has(h.symbol) ? false : (seenHold.add(h.symbol), true))),
    settings,
    addLogs: (Array.isArray(raw.addLogs) ? raw.addLogs : []).map((l: unknown) => cleanLog(l, now)).filter(Boolean) as AddLog[],
    notes: notes.filter((n) => (seenNote.has(n.id) ? false : (seenNote.add(n.id), true))),
    profile: cleanProfile(raw.profile),
  };
}

export function serializeBackup(data: UserData, now = new Date()): string {
  return JSON.stringify({ kind: BACKUP_KIND, exportedAt: now.toISOString(), data }, null, 2);
}

export type ParsedBackup = { ok: true; data: UserData } | { ok: false; error: string };

export function parseBackup(text: string): ParsedBackup {
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file isn’t a Risk It for the Biscuit backup (not valid JSON).' };
  }
  if (json?.kind !== BACKUP_KIND || !json.data) {
    return { ok: false, error: 'That file isn’t a Risk It for the Biscuit backup.' };
  }
  const data = normaliseData(json.data);
  return { ok: true, data: { ...data, onboarded: true } };
}
