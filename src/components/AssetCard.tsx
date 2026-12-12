import { formatPct, formatPrice } from '../lib/format';
import type { AssetMeta, AssetSnapshot, Evaluation } from '../types';
import { BadgePill, badgeTextColor } from './BadgePill';
import { FitChip } from './BuffettLens';
import { DonenessGauge } from './DonenessGauge';
import { MOAT_LABEL } from '../services/buffett';

export function discountText(ev: Evaluation): string {
  if (ev.badgeSource === 'dream' && ev.dreamEntryPrice) {
    const gap = ev.price / ev.dreamEntryPrice - 1;
    return Math.abs(gap) < 0.005 ? 'at your dream price' : `${formatPct(gap * 100, 0, false)} ${gap < 0 ? 'under' : 'over'} your dream`;
  }
  if (ev.discountPct == null) return '';
  const d = ev.discountPct;
  if (Math.abs(d) < 0.01) return 'at fair value';
  return `${formatPct(d * 100, 0, false)} ${d > 0 ? 'below' : 'above'} fair`;
}

interface Props {
  meta: AssetMeta;
  ev: Evaluation;
  snap: AssetSnapshot;
  /** Where it sits in your pies: held, on the watchlist, or not there yet */
  inPies: 'held' | 'watch' | null;
  index?: number;
  onOpen: () => void;
  onWatch: () => void;
}

/** Warming Tray card: tier, Buffett fit, Doneness Gauge, the one-sentence why, and a one-tap watchlist add. */
export function AssetCard({ meta, ev, snap, inPies, index = 0, onOpen, onWatch }: Props) {
  return (
    <article className="card rise-in overflow-hidden" style={{ ['--i' as string]: Math.min(index, 8) }}>
      <button type="button" onClick={onOpen} className="block w-full px-4 pb-3 pt-4 text-left active:bg-ink-800/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-[17px] font-bold text-paper-50">{meta.symbol}</span>
              <span className="truncate text-[13px] text-paper-400">{meta.name}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <BadgePill badge={ev.badge} dream={ev.badgeSource === 'dream'} />
              <FitChip verdict={ev.fit.verdict} />
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[17px] font-semibold tabular-nums text-paper-50">{formatPrice(snap.price)}</div>
            <div className={`text-[12px] font-medium ${badgeTextColor(ev.badge)}`}>{discountText(ev)}</div>
          </div>
        </div>
        <div className="mt-3.5">
          <DonenessGauge doneness={ev.doneness} badge={ev.badge} />
        </div>
        <p className="mt-3 line-clamp-2 text-[13.5px] leading-snug text-paper-300">{ev.explanations.priceVerdictPlainEnglish}</p>
      </button>
      <div className="flex items-center justify-between gap-2 border-t border-ink-700/70 px-4 py-2.5">
        <span className="min-w-0 truncate text-[12px] text-paper-500">
          {MOAT_LABEL[ev.moat]} moat · {meta.kind === 'crypto' ? 'Crypto' : meta.sector ?? 'Stock'}
          {ev.idealEntryPrice ? ` · golden ≤ ${formatPrice(ev.idealEntryPrice)}` : ''}
        </span>
        {inPies ? (
          <span className="chip shrink-0 whitespace-nowrap border-ink-600 bg-ink-800 text-paper-300">✓ {inPies === 'held' ? 'In your pies' : 'Watching'}</span>
        ) : (
          <button type="button" onClick={onWatch} className="chip shrink-0 whitespace-nowrap border-frost-600/60 bg-frost-900 text-frost-100 active:scale-95">
            + Watchlist
          </button>
        )}
      </div>
    </article>
  );
}
