import { daysSince, formatPct, formatPrice, isoDate } from '../lib/format';
import type { ProfitPlan } from '../services/profitPlan';
import { setBag, updateHold } from '../services/userData';
import type { AssetMeta, AssetSnapshot, Evaluation, Hold } from '../types';
import { discountText } from './AssetCard';
import { BadgePill, badgeTextColor } from './BadgePill';
import { BagPicker } from './BagPicker';
import { FitChip } from './BuffettLens';
import { DonenessGauge } from './DonenessGauge';
import { PROFIT_TAG_STYLE } from './ProfitPlanCard';
import { SecureButton } from './SecureButton';
import { Sparkline } from './Sparkline';

interface Props {
  hold: Hold;
  meta: AssetMeta;
  ev: Evaluation;
  snap: AssetSnapshot;
  lastSecuredAt: string | null;
  securedThisYear: number;
  plan?: ProfitPlan;
  index?: number;
  onOpen: () => void;
}

function ago(days: number | null): string {
  if (days == null) return 'not yet';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export function HoldCard({ hold, meta, ev, snap, lastSecuredAt, securedThisYear, plan, index = 0, onOpen }: Props) {
  const d1 = snap.change1dPct;
  const watching = hold.bag === 'WATCHLIST';
  const days = daysSince(lastSecuredAt);

  return (
    <article className="card rise-in overflow-hidden" style={{ ['--i' as string]: Math.min(index, 8) }}>
      <button type="button" onClick={onOpen} className="block w-full px-4 pb-3 pt-4 text-left active:bg-ink-800/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-[17px] font-bold text-paper-50">{hold.symbol}</span>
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
            {d1 != null && <div className="text-[11px] tabular-nums text-paper-500">{formatPct(d1)} today</div>}
          </div>
        </div>
        <div className="mt-3 flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <Sparkline history={snap.history} ideal={ev.idealEntryPrice} approx={snap.historyApprox} label={hold.symbol} height={36} />
          </div>
          {ev.idealEntryPrice && (
            <div className="shrink-0 pb-0.5 text-right text-[11px] leading-tight text-paper-400">
              <div className="flex items-center justify-end gap-1">
                <span className="inline-block w-3 border-t border-dashed border-tier-golden" aria-hidden="true" />
                {ev.badgeSource === 'dream' ? 'Dream' : 'Golden'}
              </div>
              <div className="font-semibold tabular-nums text-sage-300">≤ {formatPrice(ev.idealEntryPrice)}</div>
            </div>
          )}
        </div>
        <div className="mt-3">
          <DonenessGauge doneness={ev.doneness} badge={ev.badge} />
        </div>
        {plan && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span className={`rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${PROFIT_TAG_STYLE[plan.status]}`}>{plan.tag}</span>
            {plan.gainPct != null && plan.status !== 'UNDERWATER' && (
              <span className="font-semibold tabular-nums text-paper-100">{formatPct(plan.gainPct * 100, 0)} vs entry</span>
            )}
            {plan.daysToLongTerm != null && plan.daysToLongTerm > 0 && (
              <span className="text-paper-400">· long-term in {plan.daysToLongTerm}d</span>
            )}
            {plan.status === 'NO_ENTRY' && <span className="text-paper-500">· add entry for a profit plan</span>}
          </div>
        )}
      </button>
      <div className="space-y-2.5 border-t border-ink-700/70 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 text-[12px] leading-tight text-paper-400">
            {watching ? (
              <div>Bought your first shares? Tap to move it to a small bag.</div>
            ) : (
              <>
                <div>
                  Last secured <span className="font-semibold text-paper-100">{ago(days)}</span>
                </div>
                {securedThisYear > 0 && <div className="text-paper-500">{securedThisYear}× in the last 12 months</div>}
              </>
            )}
          </div>
          <SecureButton
            symbol={hold.symbol}
            onSecure={watching ? () => updateHold(hold.symbol, { bag: 'SMALL_BAG', boughtAt: hold.boughtAt ?? isoDate(new Date()) }) : undefined}
            onUndo={watching ? () => updateHold(hold.symbol, { bag: 'WATCHLIST', boughtAt: hold.boughtAt ?? null }) : undefined}
          />
        </div>
        <BagPicker value={hold.bag} onChange={(b) => setBag(hold.symbol, b)} label={`Your bag for ${hold.symbol}`} />
      </div>
    </article>
  );
}
