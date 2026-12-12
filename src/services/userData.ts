// Private, per-phone data: your holds (watchlist / small bag / fat bag, optional entry price and
// buy date), Dream Entry prices, "Secured the Biscuit" logs, notes and tax estimates. It lives
// ONLY in this phone's localStorage — nothing about what you hold is ever sent anywhere.
import { KNOWN_COINGECKO_IDS, UNIVERSE_BY_SYMBOL, holdFromMeta } from '../data/universe';
import { extractUrl, uid } from '../lib/format';
import { readLocal, writeLocal } from '../lib/storage';
import { Store } from '../lib/store';
import type { AddLog, AssetSettings, BagSize, Hold, Note, UserData } from '../types';
import { emptyData, normaliseData, parseBackup, serializeBackup } from './backup';

const KEY = 'userdata:v3';
/** Older builds — migrated once on first launch (v2 private plates, v1 shared two-player). */
const LEGACY_KEYS = ['userdata:v2', 'userdata:v1'];

function load(): UserData {
  const current = readLocal<UserData>(KEY)?.value;
  if (current) return normaliseData(current);
  for (const key of LEGACY_KEYS) {
    const legacy = readLocal<unknown>(key)?.value;
    if (legacy) {
      const migrated = normaliseData(legacy);
      writeLocal(KEY, migrated);
      return migrated;
    }
  }
  return emptyData();
}

export interface UserDataState {
  data: UserData;
}

export const userStore = new Store<UserDataState>({ data: load() });

function commit(mutator: (d: UserData) => UserData): void {
  const data = mutator(userStore.getState().data);
  writeLocal(KEY, data);
  userStore.setState({ data });
}

// ---------------- holds ----------------

export function addHold(hold: Hold): void {
  commit((d) => ({ ...d, onboarded: true, holds: [...d.holds.filter((h) => h.symbol !== hold.symbol), hold] }));
}

export type HoldPatch = Partial<Pick<Hold, 'bag' | 'entryPrice' | 'boughtAt' | 'forever'>>;

export function updateHold(symbol: string, patch: HoldPatch): void {
  commit((d) => ({ ...d, holds: d.holds.map((h) => (h.symbol === symbol ? { ...h, ...patch } : h)) }));
}

export function setBag(symbol: string, bag: BagSize): void {
  updateHold(symbol, { bag });
}

export function removeHold(symbol: string): void {
  commit((d) => ({ ...d, holds: d.holds.filter((h) => h.symbol !== symbol) }));
}

/** First-run "What do you already own?" — everything starts as a small bag. */
export function completeOnboarding(symbols: string[]): void {
  commit((d) => {
    const have = new Set(d.holds.map((h) => h.symbol));
    const add = symbols
      .filter((s) => !have.has(s) && UNIVERSE_BY_SYMBOL[s])
      .map((s) => holdFromMeta(UNIVERSE_BY_SYMBOL[s], 'SMALL_BAG'));
    return { ...d, onboarded: true, holds: [...d.holds, ...add] };
  });
}

/**
 * Keep My Holds in step with the Pies tab: every stock / coin in a pie becomes a hold (watchlist
 * names as Watchlist, the rest as a Small bag) so it gets a Buffett read, a detail sheet and a place
 * in your best plays. Only ever adds or upgrades — never removes, never downgrades a bag — and only
 * fills an entry price / buy date you haven't set yourself.
 */
export function syncHoldsFromPies(
  items: Array<{ symbol: string; name: string; kind: Hold['kind']; coingeckoId?: string | null; held: boolean; avgCost: number | null; firstBuy: string | null }>,
): void {
  const d = userStore.getState().data;
  const holds = [...d.holds];
  let changed = false;
  for (const it of items) {
    const i = holds.findIndex((h) => h.symbol === it.symbol);
    const bag: BagSize = it.held ? 'SMALL_BAG' : 'WATCHLIST';
    if (i < 0) {
      const meta = UNIVERSE_BY_SYMBOL[it.symbol];
      const hold: Hold = meta
        ? holdFromMeta(meta, bag)
        : {
            symbol: it.symbol,
            name: it.name,
            kind: it.kind,
            coingeckoId: it.coingeckoId ?? KNOWN_COINGECKO_IDS[it.symbol] ?? null,
            addedAt: new Date().toISOString(),
            bag,
            entryPrice: null,
            boughtAt: null,
            forever: false,
          };
      holds.push({ ...hold, entryPrice: it.avgCost, boughtAt: it.firstBuy });
      changed = true;
      continue;
    }
    const h = holds[i];
    const next = { ...h };
    if (it.held && h.bag === 'WATCHLIST') next.bag = 'SMALL_BAG';
    if (h.entryPrice == null && it.avgCost) next.entryPrice = it.avgCost;
    if (h.boughtAt == null && it.firstBuy) next.boughtAt = it.firstBuy;
    if (next.bag !== h.bag || next.entryPrice !== h.entryPrice || next.boughtAt !== h.boughtAt) {
      holds[i] = next;
      changed = true;
    }
  }
  if (changed || !d.onboarded) commit((x) => ({ ...x, onboarded: true, holds }));
}

// ---------------- per-asset settings ----------------

export function setDreamEntry(symbol: string, price: number | null): void {
  commit((d) => {
    const next: AssetSettings = { symbol, dreamEntryPrice: price && price > 0 ? price : null, updatedAt: new Date().toISOString() };
    return { ...d, settings: { ...d.settings, [symbol]: next } };
  });
}

// ---------------- Secured the Biscuit ----------------

export function secureBiscuit(symbol: string): AddLog {
  const log: AddLog = { id: uid(), symbol, at: new Date().toISOString() };
  commit((d) => ({ ...d, addLogs: [log, ...d.addLogs] }));
  return log;
}

export function undoSecure(id: string): void {
  commit((d) => ({ ...d, addLogs: d.addLogs.filter((l) => l.id !== id) }));
}

// ---------------- notes ----------------

export function addNote(symbol: string, body: string): void {
  const text = body.trim();
  if (!text) return;
  const note: Note = { id: uid(), symbol, body: text.slice(0, 1000), url: extractUrl(text), createdAt: new Date().toISOString() };
  commit((d) => ({ ...d, notes: [note, ...d.notes] }));
}

export function deleteNote(id: string): void {
  commit((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) }));
}

// ---------------- profile, backup, reset ----------------

export function setChefName(name: string): void {
  commit((d) => ({ ...d, profile: { ...d.profile, chefName: name.trim().slice(0, 24) } }));
}

export function setTaxRates(shortPct: number, longPct: number): void {
  const clean = (v: number, fallback: number) => (Number.isFinite(v) && v >= 0 && v <= 60 ? v : fallback);
  commit((d) => ({
    ...d,
    profile: { ...d.profile, taxShortPct: clean(shortPct, d.profile.taxShortPct), taxLongPct: clean(longPct, d.profile.taxLongPct) },
  }));
}

export function exportBackup(): string {
  return serializeBackup(userStore.getState().data);
}

export function importBackup(text: string): { ok: true } | { ok: false; error: string } {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  commit(() => parsed.data);
  return { ok: true };
}

export function resetAllData(): void {
  commit(() => emptyData());
}
