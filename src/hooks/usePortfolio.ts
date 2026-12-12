import { useCallback, useEffect, useMemo } from 'react';
import { QUOTE_TTL_MS } from '../config/env';
import { DEMO_PRICE_HINTS, hasDemoPrice, isCuratedDemo } from '../data/mockData';
import type { EntryRead } from '../engine/cashPlanner';
import { evaluatePortfolio, resolveQuote, type PortfolioReport } from '../engine/restructureEngine';
import { formatPct } from '../lib/format';
import { isFresh } from '../lib/storage';
import { useStore } from '../lib/store';
import { pieQuoteStore, quoteKey, refreshPieQuotes } from '../services/pieQuotes';
import { portfolioStore } from '../services/portfolioData';
import type { Badge, Evaluation } from '../types';
import type { PortfolioData, PriceQuote } from '../types/portfolio';
import { useAppModel } from './useAppModel';

export interface PortfolioModel {
  data: PortfolioData;
  report: PortfolioReport;
  /** Buffett entry read per ticker, only from real (or curated demo) data */
  entries: Record<string, EntryRead>;
  refreshing: boolean;
  issues: string[];
  /** Stock prices are demo data (no Finnhub key yet) */
  stocksDemo: boolean;
  refresh: (force?: boolean) => void;
}

const TIER_WORD: Record<Badge, string> = { GOLDEN_BISCUIT: 'Golden', WARM_BISCUIT: 'Warm', STILL_BAKING: 'Still baking' };

export function entryLabel(ev: Pick<Evaluation, 'badge' | 'discountPct'>): string {
  const d = ev.discountPct;
  const where = d == null ? 'no fair price yet' : Math.abs(d) < 0.01 ? 'about fair' : `${formatPct(Math.abs(d) * 100, 0, false)} ${d > 0 ? 'below' : 'above'} fair`;
  return `${TIER_WORD[ev.badge]} · ${where}`;
}

/**
 * Pies data + prices → the restructure report. Prices come from the quality-list feed when it
 * covers a ticker (BTC, ETH, NVDA…), else the Pies quote cache, else your manual price, demo
 * data, or your average cost.
 */
export function usePortfolio(): PortfolioModel {
  const { data } = useStore(portfolioStore);
  const pq = useStore(pieQuoteStore);
  const { market, user, evaluations, refresh: refreshMarket } = useAppModel();
  const { taxShortPct, taxLongPct } = user.data.profile;

  const { quotes, covered } = useMemo(() => {
    const out: Record<string, PriceQuote> = {};
    const cov = new Set<string>();
    const now = Date.now();
    for (const p of data.positions) {
      const snap = market.snapshots[p.symbol];
      const sameKind = snap && (snap.kind === 'crypto') === (p.pie === 'crypto');
      let live: PriceQuote | null = null;
      let demo: number | null = DEMO_PRICE_HINTS[p.symbol] ?? null;
      if (snap && sameKind) {
        if (snap.source === 'mock') demo = hasDemoPrice(p.symbol) ? snap.price : demo;
        else {
          live = { price: snap.price, source: isFresh(snap.fetchedAt, QUOTE_TTL_MS, now) ? 'live' : 'cached', at: snap.fetchedAt };
          cov.add(quoteKey(p));
        }
      }
      const q = pq.quotes[quoteKey(p)];
      if (q && (!live || (live.at ?? 0) < q.at)) {
        live = { price: q.price, source: isFresh(q.at, QUOTE_TTL_MS, now) ? 'live' : 'cached', at: q.at };
      }
      out[p.id] = resolveQuote(p, { live, demo });
    }
    return { quotes: out, covered: cov };
  }, [data.positions, market.snapshots, pq.quotes]);

  const report = useMemo(() => evaluatePortfolio(data, quotes, { taxRatePct: taxShortPct, taxLongPct }), [data, quotes, taxShortPct, taxLongPct]);

  // Entry reads: trust live data, or the curated demo set — never a generic demo walk.
  const entries = useMemo(() => {
    const out: Record<string, EntryRead> = {};
    for (const p of data.positions) {
      if (p.pie === 'core') continue;
      const ev = evaluations[p.symbol];
      const snap = market.snapshots[p.symbol];
      if (!ev || !snap || ((snap.kind === 'crypto') !== (p.pie === 'crypto'))) continue;
      if (snap.source === 'mock' && !isCuratedDemo(p.symbol)) continue;
      out[p.symbol] = {
        badge: ev.badge,
        entryStrength: ev.entryStrength,
        discountPct: ev.discountPct,
        label: entryLabel(ev),
        warmPrice: ev.dcaEntryPrice,
        goldenPrice: ev.idealEntryPrice,
      };
    }
    return out;
  }, [data.positions, evaluations, market.snapshots]);

  const stocksDemo = useMemo(
    () => data.positions.some((p) => p.pie === 'stocks' && market.snapshots[p.symbol]?.source === 'mock'),
    [data.positions, market.snapshots],
  );

  const symbolsKey = data.positions.map((p) => quoteKey(p)).join(',');
  useEffect(() => {
    void refreshPieQuotes(portfolioStore.getState().data.positions, covered);
  }, [symbolsKey]);

  const refresh = useCallback(
    (force = false) => {
      refreshMarket(force);
      void refreshPieQuotes(portfolioStore.getState().data.positions, covered, { force });
    },
    [refreshMarket, covered],
  );

  return { data, report, entries, refreshing: pq.refreshing || market.refreshing, issues: pq.issues, stocksDemo, refresh };
}
