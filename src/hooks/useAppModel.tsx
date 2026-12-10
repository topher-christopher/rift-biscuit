import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { QUOTE_TTL_MS } from '../config/env';
import { metaForHold, UNIVERSE } from '../data/universe';
import { daysSince } from '../lib/format';
import { useStore } from '../lib/store';
import { aiEnabled, aiStore, enhance, factsHashFor } from '../services/aiEnhancer';
import type { PlayCandidate } from '../services/bestPlays';
import { hydrate, marketStore, refreshMarket, registerEvaluator, type MarketState } from '../services/marketData';
import { userStore, type UserDataState } from '../services/userData';
import { profitPlan, type ProfitPlan } from '../services/profitPlan';
import { evaluateAsset } from '../services/valuationEngine';
import type { AssetMeta, Evaluation, Hold } from '../types';

interface AppModel {
  market: MarketState;
  user: UserDataState;
  metas: AssetMeta[];
  metaBySymbol: Record<string, AssetMeta>;
  holdBySymbol: Record<string, Hold>;
  evaluations: Record<string, Evaluation>;
  /** Everything Invest / Compare needs per asset, including your bag size */
  candidates: Record<string, PlayCandidate>;
  /** Profit plan for every non-watchlist hold */
  profitPlans: Record<string, ProfitPlan>;
  /** Most recent "Secured the Biscuit" per symbol (ISO) */
  lastSecured: Record<string, string>;
  refresh: (force?: boolean) => void;
  /** Ask Claude (via the Edge Function) to polish one asset's summary — no-op unless enabled. */
  requestEnhance: (symbol: string) => void;
}

const Ctx = createContext<AppModel | null>(null);

export function AppModelProvider({ children }: { children: ReactNode }) {
  const market = useStore(marketStore);
  const user = useStore(userStore);
  const ai = useStore(aiStore);
  const { holds, settings, addLogs, profile } = user.data;

  const metas = useMemo(() => {
    const map = new Map<string, AssetMeta>(UNIVERSE.map((m) => [m.symbol, m]));
    for (const h of holds) if (!map.has(h.symbol)) map.set(h.symbol, metaForHold(h));
    return [...map.values()];
  }, [holds]);

  const metaBySymbol = useMemo(() => Object.fromEntries(metas.map((m) => [m.symbol, m])), [metas]);
  const holdBySymbol = useMemo(() => Object.fromEntries(holds.map((h) => [h.symbol, h])), [holds]);

  // Raw engine output (deterministic templates) — also what the AI polish is keyed on.
  const rawEvaluations = useMemo(() => {
    const out: Record<string, Evaluation> = {};
    for (const meta of metas) {
      const snapshot = market.snapshots[meta.symbol];
      if (!snapshot) continue;
      out[meta.symbol] = evaluateAsset({ meta, snapshot, fearGreed: market.fearGreed, settings: settings[meta.symbol] });
    }
    return out;
  }, [metas, market.snapshots, market.fearGreed, settings]);

  const evaluations = useMemo(() => {
    if (!aiEnabled) return rawEvaluations;
    const out: Record<string, Evaluation> = { ...rawEvaluations };
    for (const [symbol, ev] of Object.entries(rawEvaluations)) {
      const polished = ai[symbol];
      const meta = metaBySymbol[symbol];
      const snapshot = market.snapshots[symbol];
      if (!polished || !meta || !snapshot) continue;
      if (polished.factsHash !== factsHashFor(meta, ev, snapshot, market.fearGreed)) continue;
      out[symbol] = {
        ...ev,
        enhanced: true,
        explanations: {
          ...ev.explanations,
          priceVerdictPlainEnglish: polished.priceVerdictPlainEnglish,
          catalystLine: ev.explanations.catalystLine ? polished.catalystLine : null,
        },
      };
    }
    return out;
  }, [rawEvaluations, ai, metaBySymbol, market.snapshots, market.fearGreed]);

  const lastSecured = useMemo(() => {
    const out: Record<string, string> = {};
    for (const l of addLogs) if (!out[l.symbol] || l.at > out[l.symbol]) out[l.symbol] = l.at;
    return out;
  }, [addLogs]);

  const candidates = useMemo(() => {
    const out: Record<string, PlayCandidate> = {};
    for (const meta of metas) {
      const ev = rawEvaluations[meta.symbol];
      if (!ev) continue;
      const hold = holdBySymbol[meta.symbol];
      out[meta.symbol] = {
        symbol: meta.symbol,
        name: meta.name,
        badge: ev.badge,
        badgeSource: ev.badgeSource,
        entryStrength: ev.entryStrength,
        qualityScore: ev.qualityScore,
        discountPct: ev.discountPct,
        moat: ev.moat,
        fit: ev.fit.verdict,
        confidence: ev.confidence,
        bag: hold?.bag ?? null,
        daysSinceSecured: hold && hold.bag !== 'WATCHLIST' ? daysSince(lastSecured[meta.symbol]) : null,
      };
    }
    return out;
  }, [metas, rawEvaluations, holdBySymbol, lastSecured]);

  const profitPlans = useMemo(() => {
    const out: Record<string, ProfitPlan> = {};
    for (const h of holds) {
      const ev = rawEvaluations[h.symbol];
      if (!ev || h.bag === 'WATCHLIST') continue;
      out[h.symbol] = profitPlan({ hold: h, ev, taxShortPct: profile.taxShortPct, taxLongPct: profile.taxLongPct });
    }
    return out;
  }, [holds, rawEvaluations, profile.taxShortPct, profile.taxLongPct]);

  const requestEnhance = useCallback(
    (symbol: string) => {
      const meta = metaBySymbol[symbol];
      const ev = rawEvaluations[symbol];
      const snapshot = marketStore.getState().snapshots[symbol];
      if (meta && ev && snapshot) void enhance(meta, ev, snapshot, marketStore.getState().fearGreed);
    },
    [metaBySymbol, rawEvaluations],
  );

  // Let the optional shared market cache store the engine's generic score + summary.
  // Deliberately WITHOUT your settings, so nothing personal (Dream Entry, holds) leaves the phone.
  useEffect(() => {
    registerEvaluator((s) => {
      const meta = metaBySymbol[s.symbol];
      if (!meta) return null;
      return evaluateAsset({ meta, snapshot: s, fearGreed: marketStore.getState().fearGreed });
    });
  }, [metaBySymbol]);

  // Paint instantly, then revalidate. New custom holds trigger a fetch for just themselves.
  const symbolsKey = metas.map((m) => m.symbol).join(',');
  useEffect(() => {
    hydrate(metas);
    void refreshMarket(metas);
  }, [symbolsKey]);

  // Calm by design: no polling. Re-check only when the app comes back to the foreground
  // and the cache is older than the TTL.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const last = marketStore.getState().lastCheckedAt ?? 0;
      if (Date.now() - last > QUOTE_TTL_MS) void refreshMarket(metas);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [metas]);

  const value: AppModel = {
    market,
    user,
    metas,
    metaBySymbol,
    holdBySymbol,
    evaluations,
    candidates,
    profitPlans,
    lastSecured,
    refresh: (force = false) => void refreshMarket(metas, { force }),
    requestEnhance,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppModel(): AppModel {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppModel must be used inside <AppModelProvider>');
  return v;
}
