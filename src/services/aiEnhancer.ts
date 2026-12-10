// Optional Claude polish for the plain-English summaries.
// The Anthropic key NEVER ships to the browser: this calls the `explain` Supabase Edge
// Function, which holds ANTHROPIC_API_KEY as a server secret and caches results for 20 min.
// If anything fails, the deterministic template text simply stays.
// Privacy: your holdings, bag sizes and entry prices are never sent. Verdicts driven by YOUR Dream Entry
// price are personal, so those are never sent either — they keep the on-device template.
import { config, hasSupabase, QUOTE_TTL_MS } from '../config/env';
import { isFresh, readLocal, writeLocal } from '../lib/storage';
import { Store } from '../lib/store';
import { getSupabase } from '../lib/supabase';
import type { AssetMeta, AssetSnapshot, Evaluation, FearGreed } from '../types';

export interface EnhancedText {
  factsHash: string;
  priceVerdictPlainEnglish: string;
  catalystLine: string | null;
}

export const aiEnabled = Boolean(config.aiEnhance && hasSupabase);

export const aiStore = new Store<Record<string, EnhancedText>>({});

function fnv(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function buildFacts(meta: AssetMeta, ev: Evaluation, snap: AssetSnapshot, fng: FearGreed | null) {
  const round = (n: number | null | undefined, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);
  return {
    symbol: meta.symbol,
    name: meta.name,
    kind: meta.kind,
    price: round(snap.price),
    badge: ev.badge,
    badgeSource: ev.badgeSource,
    qualityCapped: ev.qualityCapped,
    discountToFairPct: round((ev.discountPct ?? 0) * 100, 1),
    fairAnchor: ev.fairAnchor,
    pe: round(snap.fundamentals?.pe, 1),
    peMedian5y: round(snap.fundamentals?.peMedian5y, 1),
    sma200: round(ev.sma200),
    drawdownFrom52wHighPct: round((ev.drawdownPct ?? 0) * 100, 1),
    change1dPct: round(snap.change1dPct, 1),
    change7dPct: round(snap.change7dPct, 1),
    fearGreed: meta.kind === 'crypto' && fng ? `${fng.label} (${fng.value})` : null,
    recentHeadlines: (snap.news ?? []).slice(0, 3).map((n) => `${n.headline} (${n.source})`),
  };
}

function draftOf(ev: Evaluation) {
  return {
    priceVerdictPlainEnglish: ev.explanations.priceVerdictPlainEnglish,
    catalystLine: ev.explanations.catalystLine,
  };
}

/** Polished text is only shown while the facts it was written from are still current. */
export function factsHashFor(meta: AssetMeta, ev: Evaluation, snap: AssetSnapshot, fng: FearGreed | null): string {
  return fnv(JSON.stringify({ facts: buildFacts(meta, ev, snap, fng), draft: draftOf(ev) }));
}

export async function enhance(meta: AssetMeta, ev: Evaluation, snap: AssetSnapshot, fng: FearGreed | null): Promise<void> {
  if (!aiEnabled || ev.badgeSource === 'dream') return;
  const facts = buildFacts(meta, ev, snap, fng);
  const draft = draftOf(ev);
  const factsHash = factsHashFor(meta, ev, snap, fng);
  const key = `ai:${meta.symbol}`;
  const cached = readLocal<EnhancedText>(key);
  if (cached && cached.value.factsHash === factsHash && isFresh(cached.savedAt, QUOTE_TTL_MS)) {
    aiStore.setState({ [meta.symbol]: cached.value });
    return;
  }
  try {
    const supabase = await getSupabase();
    if (!supabase) return;
    const { data, error } = await supabase.functions.invoke('explain', {
      body: { symbol: meta.symbol, factsHash, facts, draft },
    });
    if (error || !data?.priceVerdictPlainEnglish) return;
    const result: EnhancedText = {
      // The server may return a cached polish written from older facts; keep ITS hash so the
      // UI only shows text that matches what's on screen.
      factsHash: typeof data.factsHash === 'string' ? data.factsHash : factsHash,
      priceVerdictPlainEnglish: String(data.priceVerdictPlainEnglish),
      catalystLine: draft.catalystLine ? String(data.catalystLine || draft.catalystLine) : null,
    };
    writeLocal(key, result);
    aiStore.setState({ [meta.symbol]: result });
  } catch {
    /* keep deterministic text */
  }
}
