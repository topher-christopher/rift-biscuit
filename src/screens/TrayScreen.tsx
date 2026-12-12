import { useMemo, useState } from 'react';
import { AssetCard } from '../components/AssetCard';
import { ComparePlays } from '../components/ComparePlays';
import { TrayHero } from '../components/TrayHero';
import { QUALITY_LIST_SIZE } from '../data/universe';
import { useAppModel } from '../hooks/useAppModel';
import { useStore } from '../lib/store';
import { bakeReport } from '../services/bakeReport';
import { addToWatchlist, pieBuyEvents, portfolioStore } from '../services/portfolioData';
import { byDiscountDepth, isOnTray } from '../services/valuationEngine';

type Filter = 'all' | 'stock' | 'crypto';

/**
 * Tab 2 — The Warming Tray: the curated quality list, showing only names priced as Golden or
 * Warm, best entry first. The same for everyone; your pies are the personal view. Research lives
 * here too: Compare two plays and the monthly Bake Report.
 */
export function TrayScreen({
  onOpen,
  compareSeed,
  onReport,
}: {
  onOpen: (symbol: string) => void;
  compareSeed: { symbol: string; n: number } | null;
  onReport: () => void;
}) {
  const { metas, evaluations, market, user } = useAppModel();
  const { data: pies } = useStore(portfolioStore);
  const [filter, setFilter] = useState<Filter>('all');
  const inPies = useMemo(() => {
    const out: Record<string, 'held' | 'watch'> = {};
    for (const p of pies.positions) if (p.pie !== 'core') out[`${p.pie === 'crypto' ? 'c' : 's'}:${p.symbol}`] = p.watch ? 'watch' : 'held';
    return out;
  }, [pies.positions]);
  const pieStatus = (symbol: string, kind: 'stock' | 'crypto') => inPies[`${kind === 'crypto' ? 'c' : 's'}:${symbol}`] ?? null;
  const report = useMemo(
    () =>
      bakeReport({
        addLogs: [...user.data.addLogs, ...pieBuyEvents(pies.positions)],
        fearGreedHistory: market.fearGreedHistory,
        evaluations: Object.values(evaluations),
        traySymbols: new Set(metas.filter((m) => m.inDiscovery).map((m) => m.symbol)),
      }),
    [user.data.addLogs, pies.positions, market.fearGreedHistory, evaluations, metas],
  );

  const all = useMemo(
    () =>
      metas
        .filter((m) => m.inDiscovery && evaluations[m.symbol] && market.snapshots[m.symbol])
        .map((meta) => ({ meta, ev: evaluations[meta.symbol], snap: market.snapshots[meta.symbol] }))
        .sort((a, b) => byDiscountDepth(a.ev, b.ev)),
    [metas, evaluations, market.snapshots],
  );
  const rows = all.filter((r) => filter === 'all' || r.meta.kind === filter);
  const onSale = rows.filter((r) => isOnTray(r.ev.badge));
  const baking = rows.length - onSale.length;
  const heldOnTray = all.filter((r) => isOnTray(r.ev.badge) && pieStatus(r.meta.symbol, r.meta.kind) === 'held').length;
  const stocksDemo = Object.values(market.snapshots).some((s) => s.kind === 'stock' && s.source === 'mock');

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[24px] font-bold tracking-tight text-paper-50">The Warming Tray</h2>
        <p className="mt-0.5 text-[13.5px] italic text-paper-400">Only risk it for the biscuit when the moat is wide.</p>
      </div>

      <details className="group rounded-2xl border border-ink-700 bg-ink-850">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3.5 text-[13px] font-semibold text-paper-200">
          About this list
          <span className="text-paper-400 transition-transform group-open:rotate-180" aria-hidden="true">
            ⌄
          </span>
        </summary>
        <div className="space-y-2 px-3.5 pb-3.5 text-[12.5px] leading-snug text-paper-400">
          <p>
            The tray watches a fixed, hand-picked list of <span className="text-paper-200">{QUALITY_LIST_SIZE} names</span>: long-lived businesses
            with a recognisable Buffett-style edge (Berkshire’s own favourites, ratings agencies, payment networks, household brands and the
            best tech franchises), plus the largest crypto networks.
          </p>
          <p>
            <span className="text-paper-200">The names are the same every day — prices change.</span> When a name cools to a good entry it lands on the
            tray; when it runs hot it goes back to “still baking”. So the count moves daily, but the list doesn’t.
          </p>
          <p>
            Anyone using the app sees the same tray. <span className="text-paper-200">Pies</span> is the personal view: your holdings, targets and
            where spare cash works best. Tap <span className="text-paper-200">+ Watchlist</span> on any card to track it there — every name in your
            pies is checked by exactly the same rules.
          </p>
        </div>
      </details>

      <TrayHero evaluations={all.map((r) => r.ev)} heldCount={heldOnTray} onOpen={onOpen} />

      {stocksDemo && (
        <p className="rounded-2xl border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-[12.5px] leading-snug text-paper-400">
          Stock prices are <span className="text-paper-200">demo data</span> until a free Finnhub key is added (see{' '}
          <code className="text-paper-300">.env.example</code>). Crypto and market mood are live without keys.
        </p>
      )}

      <div className="flex gap-2" role="group" aria-label="Filter">
        {(['all', 'stock', 'crypto'] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`chip ${filter === f ? 'border-paper-300 bg-paper-100 text-ink-950' : 'border-ink-600 bg-ink-850 text-paper-300'}`}
          >
            {f === 'all' ? 'All' : f === 'stock' ? 'Stocks' : 'Crypto'}
          </button>
        ))}
      </div>

      {onSale.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-[15px] font-semibold text-paper-100">No biscuits today.</p>
          <p className="mt-1 text-[13.5px] leading-snug text-paper-400">Let the dough rise and keep your cash dry.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {onSale.map(({ meta, ev, snap }, i) => (
            <AssetCard
              key={meta.symbol}
              index={i}
              meta={meta}
              ev={ev}
              snap={snap}
              inPies={pieStatus(meta.symbol, meta.kind)}
              onOpen={() => onOpen(meta.symbol)}
              onWatch={() => addToWatchlist(meta.symbol, meta.kind, meta.name, meta.coingeckoId)}
            />
          ))}
        </div>
      )}

      {baking > 0 && (
        <p className="px-2 pb-2 text-center text-[13px] leading-snug text-paper-500">
          {baking} other {baking === 1 ? 'name on the list is' : 'names on the list are'} still baking — priced above fair right now.
          Patience; they’ll land on the tray when they cool.
        </p>
      )}

      <button type="button" onClick={onReport} className="card flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-ink-800">
        <span className="min-w-0">
          <span className="label !text-frost-300">Bake Report · {report.monthLabel}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-paper-300">
            {report.secured.total} {report.secured.total === 1 ? 'buy' : 'buys'} logged{report.mood ? ` · mood ${report.mood.label.toLowerCase()}` : ''} · a
            shareable monthly recap
          </span>
        </span>
        <span className="text-paper-500" aria-hidden="true">
          ›
        </span>
      </button>

      <ComparePlays onOpen={onOpen} seed={compareSeed} />
    </div>
  );
}
