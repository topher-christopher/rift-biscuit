import type { EntryRead } from '../engine/cashPlanner';
import { PIE_LABEL, type PortfolioReport, type PositionView } from '../engine/restructureEngine';
import { formatPct, formatPrice } from '../lib/format';
import type { Badge } from '../types';
import { TIER, TierGlyph } from './BadgePill';

const RANK: Record<Badge, number> = { GOLDEN_BISCUIT: 2, WARM_BISCUIT: 1, STILL_BAKING: 0 };

function distance(price: number, line: number | null): string | null {
  if (!line || !(price > 0)) return null;
  const d = line / price - 1;
  return d >= 0 ? 'already there' : `${formatPct(d * 100, 0)} away`;
}

/**
 * Entry radar: your watchlist sorted by how good today's price is, with how far each sits from
 * its Warm (routine add) and Golden (strong entry) lines — plus any of your holdings on sale now.
 */
export function WatchlistRadar({
  report,
  entries,
  onResearch,
  onShow,
}: {
  report: PortfolioReport;
  entries: Record<string, EntryRead>;
  onResearch: (symbol: string) => void;
  onShow: (positionId: string) => void;
}) {
  const score = (v: PositionView) => {
    const e = entries[v.p.symbol];
    return e ? RANK[e.badge] * 10 + e.entryStrength : -100;
  };
  const watch = [...report.watchlist].sort((a, b) => score(b) - score(a));
  const onSale = report.views
    .filter((v) => !v.watch && v.p.pie !== 'core' && v.value > 0 && entries[v.p.symbol]?.badge === 'GOLDEN_BISCUIT')
    .sort((a, b) => score(b) - score(a));

  return (
    <section className="card p-4" aria-label="Entry radar">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[17px] font-bold text-paper-50">Entry radar</h3>
        <span className="text-[12px] text-paper-500">{watch.length} watching</span>
      </div>
      <p className="mt-0.5 text-[13px] leading-snug text-paper-400">Your watchlist, best entry first. Tap a name for the full Buffett case.</p>
      {watch.length === 0 ? (
        <p className="mt-3 text-[13px] text-paper-400">Nothing on your watchlist. Add a ticker and tick “watchlist” to track its entry.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink-700/60">
          {watch.map((v) => {
            const e = entries[v.p.symbol];
            return (
              <li key={v.p.id} className="flex items-center gap-3 py-2.5">
                <button type="button" onClick={() => onResearch(v.p.symbol)} className="min-w-0 flex-1 text-left">
                  <span className="flex items-baseline gap-2">
                    <span className="text-[15.5px] font-bold text-paper-50">{v.p.symbol}</span>
                    <span className="truncate text-[12px] text-paper-500">{PIE_LABEL[v.p.pie].short} · target {Math.round((v.targetShare ?? 0) * 100)}%</span>
                  </span>
                  {e ? (
                    <span className="mt-0.5 block text-[12px] leading-snug text-paper-400">
                      <span className={`mr-1 inline-flex items-center gap-1 font-semibold ${TIER[e.badge].text}`}>
                        <TierGlyph badge={e.badge} className="h-2.5 w-2.5" />
                        {e.label}
                      </span>
                      {e.badge !== 'GOLDEN_BISCUIT' && e.goldenPrice ? `· Golden below ${formatPrice(e.goldenPrice)} (${distance(v.price, e.goldenPrice)})` : ''}
                      {e.badge === 'STILL_BAKING' && e.warmPrice ? ` · Warm below ${formatPrice(e.warmPrice)} (${distance(v.price, e.warmPrice)})` : ''}
                    </span>
                  ) : (
                    <span className="mt-0.5 block text-[12px] text-paper-500">No price read yet — needs live data (Finnhub key) for stocks.</span>
                  )}
                </button>
                <span className="shrink-0 text-right">
                  <span className="block text-[14px] font-semibold tabular-nums text-paper-50">{v.price > 0 ? formatPrice(v.price) : '—'}</span>
                  <button type="button" onClick={() => onShow(v.p.id)} className="text-[11.5px] font-semibold text-frost-200">
                    Details
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {onSale.length > 0 && (
        <p className="mt-2 rounded-2xl border border-sage-800 bg-sage-900/40 px-3.5 py-2.5 text-[12.5px] leading-snug text-sage-100">
          <span className="font-semibold">On sale in your holdings: </span>
          {onSale.map((v) => `${v.p.symbol} (${entries[v.p.symbol]?.label.replace('Golden · ', '')})`).join(' · ')}
        </p>
      )}
    </section>
  );
}
