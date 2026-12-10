import { useMemo, useState } from 'react';
import { AssetCard } from '../components/AssetCard';
import { TrayHero } from '../components/TrayHero';
import { holdFromMeta, QUALITY_LIST_SIZE } from '../data/universe';
import { useAppModel } from '../hooks/useAppModel';
import { addHold } from '../services/userData';
import { byDiscountDepth, isOnTray } from '../services/valuationEngine';

type Filter = 'all' | 'stock' | 'crypto';

/**
 * Tab 2 — The Warming Tray: the curated quality list, showing only names priced as Blue Ribbon,
 * Golden or Warm, best entry first. The same for everyone; the Invest tab is the personal view.
 */
export function TrayScreen({ onOpen }: { onOpen: (symbol: string) => void }) {
  const { metas, evaluations, market, holdBySymbol } = useAppModel();
  const [filter, setFilter] = useState<Filter>('all');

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
  const heldOnTray = all.filter((r) => isOnTray(r.ev.badge) && holdBySymbol[r.meta.symbol]).length;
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
            Anyone using the app sees the same tray. Your <span className="text-paper-200">Invest</span> tab is the personal view: it re-ranks
            everything using your bags, watchlist and Buffett fit. Anything you add to My Holds is checked by exactly the same rules.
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
              bag={holdBySymbol[meta.symbol]?.bag ?? null}
              onOpen={() => onOpen(meta.symbol)}
              onAdd={(bag) => addHold(holdFromMeta(meta, bag))}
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
    </div>
  );
}
