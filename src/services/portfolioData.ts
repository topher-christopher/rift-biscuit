// Private Pies data: positions, lots (tranches) and guardrails. Lives ONLY in this phone's
// localStorage (`rift:portfolio:v2`) and in snapshot files you export yourself.
import { defaultsFor, seedPortfolio, STARTER_SYMBOLS } from '../data/portfolioSeed';
import { mergeRows, normalisePortfolio, parseSnapshot, serializeSnapshot, type ImportRow, type MergeResult } from '../engine/portfolioImport';
import { lotMath } from '../engine/restructureEngine';
import type { PlanLine } from '../engine/cashPlanner';
import { isoDate, uid } from '../lib/format';
import { readLocal, writeLocal } from '../lib/storage';
import { Store } from '../lib/store';
import type { AddLog } from '../types';
import type { Conviction, Guardrails, Position, PortfolioData, Tranche } from '../types/portfolio';
import { syncHoldsFromPies } from './userData';

const KEY = 'portfolio:v2';

function load(): PortfolioData {
  const saved = readLocal<PortfolioData>(KEY)?.value;
  if (saved) return normalisePortfolio(saved);
  // v1 only ever held the pre-release sample portfolio; start from your real starter setup instead.
  try {
    localStorage.removeItem('rift:portfolio:v1');
  } catch {
    /* ignore */
  }
  return seedPortfolio();
}

export const portfolioStore = new Store<{ data: PortfolioData }>({ data: load() });

/** Stocks and coins in the pies also live in My Holds (so research, bags and best plays see them). */
function syncHolds(d: PortfolioData): void {
  syncHoldsFromPies(
    d.positions
      .filter((p) => p.pie !== 'core')
      .map((p) => {
        const lots = lotMath(p.tranches);
        const dates = p.tranches.filter((t) => t.side !== 'SELL' && t.date).map((t) => t.date).sort();
        return {
          symbol: p.symbol,
          name: p.name,
          kind: p.pie === 'crypto' ? ('crypto' as const) : ('stock' as const),
          coingeckoId: p.coingeckoId,
          held: !p.watch,
          avgCost: p.sample ? null : lots.avgCost,
          firstBuy: p.sample ? null : dates[0] ?? null,
        };
      }),
  );
}
syncHolds(portfolioStore.getState().data);

/** Re-add every Pies ticker to My Holds (e.g. after the research data is reset). */
export function resyncHolds(): void {
  syncHolds(portfolioStore.getState().data);
}

function commit(mutator: (d: PortfolioData) => PortfolioData): void {
  const data = mutator(portfolioStore.getState().data);
  writeLocal(KEY, data);
  portfolioStore.setState({ data });
  syncHolds(data);
}

const mapPos = (d: PortfolioData, id: string, fn: (p: Position) => Position): PortfolioData => ({
  ...d,
  positions: d.positions.map((p) => (p.id === id ? fn(p) : p)),
});

// ---------------- positions ----------------

/** Insert or replace a whole position (the editor saves through this). */
export function savePosition(position: Position): void {
  commit((d) => {
    const exists = d.positions.some((p) => p.id === position.id);
    return { ...d, positions: exists ? d.positions.map((p) => (p.id === position.id ? position : p)) : [...d.positions, position] };
  });
}

export function removePosition(id: string): void {
  commit((d) => ({ ...d, positions: d.positions.filter((p) => p.id !== id) }));
}

export function addTranche(id: string, t: Omit<Tranche, 'id'>): void {
  commit((d) => mapPos(d, id, (p) => ({ ...p, tranches: [...p.tranches, { ...t, id: uid() }] })));
}

export function togglePlaced(id: string, rung: number): void {
  commit((d) =>
    mapPos(d, id, (p) => {
      const placed = new Set(p.gtcPlaced ?? []);
      if (placed.has(rung)) placed.delete(rung);
      else placed.add(rung);
      return { ...p, gtcPlaced: [...placed].sort() };
    }),
  );
}

export function setConviction(id: string, patch: Partial<Conviction>): void {
  commit((d) =>
    mapPos(d, id, (p) => ({
      ...p,
      conviction: { growing: false, balanceSheet: false, catalyst: false, ...p.conviction, ...patch },
    })),
  );
}

/** "Log SWPPX spare-change sweep": a dollar amount becomes a fractional BUY lot at today's price. */
export function logSweep(id: string, dollars: number, price: number): void {
  if (!(dollars > 0) || !(price > 0)) return;
  commit((d) =>
    mapPos(d, id, (p) => ({
      ...p,
      sample: false,
      samplePrice: null,
      tranches: [
        ...(p.sample ? [] : p.tranches),
        { id: uid(), date: isoDate(new Date()), shares: Math.round((dollars / price) * 1e6) / 1e6, price, side: 'BUY' },
      ],
    })),
  );
}

const cleanPct = (pct: number | null) => (pct == null || !Number.isFinite(pct) ? null : Math.min(100, Math.max(0, pct)));

/** Target weight inside its pie (percent), or null for "an equal share of the rest". */
export function setTargetPct(id: string, pct: number | null): void {
  commit((d) => mapPos(d, id, (p) => ({ ...p, targetPct: cleanPct(pct) })));
}

/** Several slice targets at once (the Edit targets sheet). */
export function setTargets(targets: Record<string, number | null>): void {
  commit((d) => ({ ...d, positions: d.positions.map((p) => (p.id in targets ? { ...p, targetPct: cleanPct(targets[p.id]) } : p)) }));
}

/**
 * "I bought these": the spare-cash plan becomes real lots at the planned prices. A watchlist name
 * becomes a holding; a rough dollar estimate is first turned into coins at today's price; test lots
 * on a core fund make way for the real buy.
 */
export function logBuys(lines: Array<Pick<PlanLine, 'positionId' | 'qty' | 'price'>>): void {
  const today = isoDate(new Date());
  commit((d) => ({
    ...d,
    positions: d.positions.map((p) => {
      const line = lines.find((l) => l.positionId === p.id);
      if (!line || !(line.qty > 0) || !(line.price > 0)) return p;
      let tranches = p.sample ? [] : [...p.tranches];
      if (!tranches.length && p.valueEstimate && p.valueEstimate > 0) {
        tranches = [{ id: uid(), date: '', shares: Math.round((p.valueEstimate / line.price) * 1e8) / 1e8, price: null, side: 'BUY' }];
      }
      tranches.push({ id: uid(), date: today, shares: line.qty, price: line.price, side: 'BUY' });
      return { ...p, tranches, watch: false, sample: false, samplePrice: null, valueEstimate: null };
    }),
  }));
}

/** One tap from the tray or a detail sheet: put a ticker on your Pies watchlist. Returns its id. */
export function addToWatchlist(symbol: string, kind: 'stock' | 'crypto', name?: string, coingeckoId?: string | null): string {
  const existing = portfolioStore.getState().data.positions.find((p) => p.symbol === symbol && (p.pie === 'crypto') === (kind === 'crypto'));
  if (existing) return existing.id;
  const d = defaultsFor(symbol, kind === 'crypto' ? 'crypto' : 'stocks');
  const position: Position = {
    id: uid(),
    symbol,
    ...d,
    name: name || d.name,
    coingeckoId: kind === 'crypto' ? coingeckoId ?? d.coingeckoId : null,
    tranches: [],
    watch: true,
    targetPct: null,
    plannedTranches: 3,
    targetAmount: null,
    manualPrice: null,
    gtcPlaced: [],
    addedAt: new Date().toISOString(),
  };
  savePosition(position);
  return position.id;
}

/** Your real Pies buys as dated events (the Bake Report's "secured" counts). Test lots don't count. */
export function pieBuyEvents(positions: Position[]): AddLog[] {
  const out: AddLog[] = [];
  for (const p of positions) {
    if (p.sample) continue;
    for (const t of p.tranches) {
      if (t.side === 'SELL' || !t.date) continue;
      out.push({ id: `pie-${t.id}`, symbol: p.symbol, at: new Date(`${t.date}T12:00:00`).toISOString() });
    }
  }
  return out;
}

// ---------------- guardrails ----------------

export function setGuardrails(patch: Partial<Guardrails>): void {
  commit((d) => normalisePortfolio({ ...d, guardrails: { ...d.guardrails, ...patch } }));
}

// ---------------- samples, import, snapshots ----------------

/** Keep the starter tickers (empty, ready for your lots), drop every sample number. */
export function clearSamples(): void {
  commit((d) => ({
    ...d,
    positions: d.positions
      .filter((p) => !p.sample || STARTER_SYMBOLS.includes(p.symbol))
      .map((p) => (p.sample ? { ...p, sample: false, samplePrice: null, tranches: [], gtcPlaced: [], conviction: undefined } : p)),
  }));
}

export function importRows(rows: ImportRow[]): MergeResult {
  const result = mergeRows(portfolioStore.getState().data, rows);
  commit(() => result.data);
  return result;
}

export function exportSnapshot(): string {
  return serializeSnapshot(portfolioStore.getState().data);
}

export function restoreSnapshot(text: string): { ok: true; count: number } | { ok: false; error: string } {
  const parsed = parseSnapshot(text);
  if (!parsed.ok) return parsed;
  commit(() => parsed.data);
  return { ok: true, count: parsed.data.positions.length };
}

export function resetToSample(): void {
  commit(() => seedPortfolio());
}
