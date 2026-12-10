// Cache layers for stale-while-revalidate:
//   1. localStorage  — per device, instant on open (also the offline copy)
//   2. Supabase      — optional shared MARKET cache (no personal data), so whichever phone
//                      opens the app first pays the API calls
//   3. live APIs     — only when both caches are older than the 20-minute TTL
import { getSupabase } from '../lib/supabase';
import { readLocal, writeLocal } from '../lib/storage';
import type { AssetSnapshot, Evaluation } from '../types';

const snapKey = (symbol: string) => `snap:${symbol}`;

export function readLocalSnapshot(symbol: string): AssetSnapshot | null {
  return readLocal<AssetSnapshot>(snapKey(symbol))?.value ?? null;
}

export function writeLocalSnapshot(snapshot: AssetSnapshot): void {
  writeLocal(snapKey(snapshot.symbol), snapshot);
}

interface AssetCacheRow {
  symbol: string;
  snapshot: AssetSnapshot;
  evaluation: Evaluation | null;
  updated_at: string;
}

export async function readRemoteSnapshots(symbols: string[]): Promise<AssetSnapshot[]> {
  if (!symbols.length) return [];
  const supabase = await getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('asset_cache')
    .select('symbol, snapshot, updated_at')
    .in('symbol', symbols);
  if (error) throw new Error(`Supabase cache read: ${error.message}`);
  return ((data ?? []) as Pick<AssetCacheRow, 'symbol' | 'snapshot'>[])
    .map((r) => r.snapshot)
    .filter((s): s is AssetSnapshot => Boolean(s && typeof s.price === 'number'));
}

/** Store fresh snapshots plus the engine's generic score & summary (computed WITHOUT any personal settings). */
export async function writeRemoteSnapshots(
  snapshots: AssetSnapshot[],
  evaluate?: (s: AssetSnapshot) => Evaluation | null,
): Promise<void> {
  if (!snapshots.length) return;
  const supabase = await getSupabase();
  if (!supabase) return;
  const rows: AssetCacheRow[] = snapshots.map((s) => ({
    symbol: s.symbol,
    snapshot: { ...s, source: 'live' },
    evaluation: evaluate ? evaluate(s) : null,
    updated_at: new Date(s.fetchedAt).toISOString(),
  }));
  const { error } = await supabase.from('asset_cache').upsert(rows, { onConflict: 'symbol' });
  if (error) throw new Error(`Supabase cache write: ${error.message}`);
}
