import { useEffect, useState } from 'react';
import { holdFromMeta } from '../data/universe';
import { useAppModel } from '../hooks/useAppModel';
import { formatPct, formatPrice, isoDate, relativeTime } from '../lib/format';
import { aiEnabled } from '../services/aiEnhancer';
import { MOAT_LABEL } from '../services/buffett';
import { ensureNews } from '../services/marketData';
import { addHold, addNote, removeHold, setBag, setDreamEntry, updateHold } from '../services/userData';
import type { BagSize, EarningsCheck } from '../types';
import { discountText } from './AssetCard';
import { BadgePill, badgeTextColor, TIER } from './BadgePill';
import { BottomSheet } from './BottomSheet';
import { DonenessGauge } from './DonenessGauge';
import { BAG, BagPicker } from './BagPicker';
import { BuffettFitCard, BuffettMoatCheck, FitChip } from './BuffettLens';
import { ByTheNumbers } from './ByTheNumbers';
import { NoteFeed } from './NoteFeed';
import { PriceChart } from './PriceChart';
import { EntryEditor, ProfitPlanCard } from './ProfitPlanCard';
import { SecureButton } from './SecureButton';
import { StatsDrawer } from './StatsDrawer';

function EarningsCard({ check }: { check: EarningsCheck }) {
  const tone =
    check.phase === 'pre'
      ? 'border-honey-800 bg-honey-900/50'
      : check.overreaction
        ? 'border-sage-700 bg-sage-900/60'
        : 'border-ink-700 bg-ink-800/70';
  return (
    <section className={`rounded-3xl border p-4 ${tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="label">{check.phase === 'pre' ? 'Earnings check' : 'Post-earnings check'}</span>
        {check.overreaction && (
          <span className="rounded-full bg-sage-300 px-2 py-0.5 text-[11px] font-bold text-ink-950">Possible overreaction</span>
        )}
      </div>
      <h3 className="mt-1 text-[14.5px] font-semibold text-paper-50">{check.headline}</h3>
      <ul className="mt-2 space-y-1.5">
        {check.bullets.map((b, i) => (
          <li key={i} className="flex gap-2 text-[13.5px] leading-snug text-paper-200">
            <span aria-hidden="true" className="text-paper-500">
              •
            </span>
            {b}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AssetDetailSheet({
  symbol,
  onClose,
  onShare,
  onCompare,
}: {
  symbol: string | null;
  onClose: () => void;
  onShare: (symbol: string) => void;
  onCompare: (symbol: string) => void;
}) {
  const { evaluations, metaBySymbol, holdBySymbol, market, user, profitPlans, requestEnhance } = useAppModel();
  const [noteDraft, setNoteDraft] = useState('');
  const [dreamDraft, setDreamDraft] = useState('');
  const [addBag, setAddBag] = useState<BagSize>('WATCHLIST');

  const meta = symbol ? metaBySymbol[symbol] : undefined;
  const ev = symbol ? evaluations[symbol] : undefined;
  const snap = symbol ? market.snapshots[symbol] : undefined;
  const hold = symbol ? holdBySymbol[symbol] : undefined;
  const settings = symbol ? user.data.settings[symbol] : undefined;
  const plan = symbol ? profitPlans[symbol] : undefined;

  useEffect(() => {
    setNoteDraft('');
    setAddBag('WATCHLIST');
    setDreamDraft(settings?.dreamEntryPrice ? String(settings.dreamEntryPrice) : '');
    if (!symbol) return;
    const m = metaBySymbol[symbol];
    if (m) void ensureNews(m);
    requestEnhance(symbol);
    // Runs only when a different asset opens (not on every price tick).
  }, [symbol]);

  const open = Boolean(symbol && meta && ev && snap);
  const notes = symbol ? user.data.notes.filter((n) => n.symbol === symbol) : [];

  const footer = open ? (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!symbol || !noteDraft.trim()) return;
        addNote(symbol, noteDraft);
        setNoteDraft('');
      }}
    >
      <textarea
        value={noteDraft}
        onChange={(e) => setNoteDraft(e.target.value)}
        rows={1}
        maxLength={1000}
        placeholder={`Private note or link on ${symbol}…`}
        className="field max-h-28 min-h-[48px] flex-1 resize-none py-3"
        aria-label="New private note or link"
      />
      <button type="submit" className="btn-primary min-h-[48px]" disabled={!noteDraft.trim()}>
        Save
      </button>
    </form>
  ) : undefined;

  return (
    <BottomSheet open={open} onClose={onClose} title={meta ? `${meta.symbol} details` : 'Details'} footer={footer} tall>
      {meta && ev && snap && (
        <div className="space-y-4">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="text-[26px] font-bold text-paper-50">{meta.symbol}</h2>
                <span className="truncate text-[14px] text-paper-400">{meta.name}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <BadgePill badge={ev.badge} size="md" showSub dream={ev.badgeSource === 'dream'} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <FitChip verdict={ev.fit.verdict} />
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-ink-600 px-2 py-0.5 text-[11.5px] font-semibold text-paper-200">
                  {MOAT_LABEL[ev.moat]} moat{ev.moatCheck.clarity === 'borderline' ? ' · borderline' : ''}
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[22px] font-semibold tabular-nums text-paper-50">{formatPrice(snap.price)}</div>
              <div className={`text-[13px] font-medium ${badgeTextColor(ev.badge)}`}>{discountText(ev)}</div>
              {snap.change1dPct != null && <div className="text-[12px] tabular-nums text-paper-500">{formatPct(snap.change1dPct)} today</div>}
            </div>
          </header>

          <DonenessGauge doneness={ev.doneness} badge={ev.badge} size="lg" />

          <section>
            <div className="flex items-center gap-2">
              <span className="label">Price verdict</span>
              {ev.enhanced && <span className="text-[11px] text-paper-500">· refined by Claude</span>}
              {!ev.enhanced && aiEnabled && <span className="text-[11px] text-paper-500">· plain-English engine</span>}
            </div>
            <p className="mt-1.5 text-[16px] leading-relaxed text-paper-50">{ev.explanations.priceVerdictPlainEnglish}</p>
          </section>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-quiet text-[14px]" onClick={() => onShare(meta.symbol)}>
              Share recipe
            </button>
            <button type="button" className="btn-quiet text-[14px]" onClick={() => onCompare(meta.symbol)}>
              Compare with…
            </button>
          </div>

          {ev.explanations.catalystLine && (
            <div className="flex gap-2.5 rounded-2xl border border-ink-600 bg-ink-800 px-3.5 py-3">
              <span aria-hidden="true" className="text-paper-400">
                ↕
              </span>
              <p className="text-[13.5px] leading-snug text-paper-200">
                <span className="font-semibold text-paper-50">Why it moved · </span>
                {ev.explanations.catalystLine}
              </p>
            </div>
          )}

          {ev.explanations.earningsCheck && <EarningsCard check={ev.explanations.earningsCheck} />}

          <section className="rounded-3xl border border-ink-700 bg-ink-800/40 p-4">
            <PriceChart
              history={snap.history}
              ideal={ev.idealEntryPrice}
              idealLabel={ev.badgeSource === 'dream' ? 'Dream' : 'Golden'}
              ribbon={ev.badgeSource === 'dream' ? null : ev.ribbonEntryPrice}
              approx={snap.historyApprox}
            />
          </section>

          <ByTheNumbers meta={meta} ev={ev} snap={snap} />

          <BuffettFitCard fit={ev.fit} />

          <BuffettMoatCheck check={ev.moatCheck} thesis={ev.explanations.longTermThesis} />

          {/* ---- your bag & profits ---- */}
          <section className="rounded-3xl border border-ink-700 p-4" aria-label="Your bag">
            <h3 className="text-[15px] font-bold text-paper-50">{hold ? 'Your bag & profits' : 'Add to My Holds'}</h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-paper-400">
              No amounts — just the size of your bag. Best plays favour small bags you’re building and skip fat bags unless it’s a Blue
              Ribbon.
            </p>
            <div className="mt-3">
              <BagPicker
                value={hold ? hold.bag : addBag}
                onChange={(b) => (hold ? setBag(hold.symbol, b) : setAddBag(b))}
                showHints
                label={`Your bag for ${meta.symbol}`}
              />
            </div>
            {hold ? (
              <>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[12.5px] text-paper-400">{hold.bag === 'WATCHLIST' ? 'Bought your first shares?' : 'Added today?'}</span>
                  <SecureButton
                    symbol={hold.symbol}
                    onSecure={
                      hold.bag === 'WATCHLIST'
                        ? () => updateHold(hold.symbol, { bag: 'SMALL_BAG', boughtAt: hold.boughtAt ?? isoDate(new Date()) })
                        : undefined
                    }
                    onUndo={hold.bag === 'WATCHLIST' ? () => updateHold(hold.symbol, { bag: 'WATCHLIST', boughtAt: hold.boughtAt ?? null }) : undefined}
                  />
                </div>
                {hold.bag !== 'WATCHLIST' && (
                  <>
                    <div className="label mt-5 mb-2">Your entry</div>
                    <EntryEditor hold={hold} />
                    {plan && (
                      <>
                        <div className="label mt-5 mb-2">Profit plan</div>
                        <ProfitPlanCard plan={plan} price={snap.price} />
                      </>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="btn-ghost mt-3 w-full text-[13px] text-paper-400"
                  onClick={() => {
                    if (window.confirm(`Remove ${hold.symbol} from My Holds? Your notes and Dream Entry are kept.`)) {
                      removeHold(hold.symbol);
                    }
                  }}
                >
                  Remove from My Holds
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => addHold(holdFromMeta(meta, addBag))}>
                + Add {meta.symbol} to {addBag === 'WATCHLIST' ? 'my watchlist' : `My Holds as a ${BAG[addBag].label.toLowerCase()}`}
              </button>
            )}
          </section>

          {/* ---- Dream Entry ---- */}
          <section className="rounded-3xl border border-frost-800/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-paper-50">Dream Entry</h3>
              {ev.dreamEntryPrice && <span className="text-[12px] text-frost-200">overrides the engine</span>}
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-paper-400">
              Your no-brainer price. At or below it the badge turns <span className={TIER.BLUE_RIBBON.text}>Blue Ribbon</span>;
              within 8% above it, <span className={TIER.GOLDEN_BISCUIT.text}>Golden</span>.
              {ev.idealEntryPrice && !ev.dreamEntryPrice && <> The engine’s golden line is {formatPrice(ev.idealEntryPrice)}.</>}
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Number(dreamDraft.replace(/[^0-9.]/g, ''));
                setDreamEntry(meta.symbol, v > 0 ? v : null);
                (document.activeElement as HTMLElement | null)?.blur();
              }}
            >
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-paper-400">$</span>
                <input
                  inputMode="decimal"
                  enterKeyHint="done"
                  value={dreamDraft}
                  onChange={(e) => setDreamDraft(e.target.value)}
                  placeholder={ev.ribbonEntryPrice ? ev.ribbonEntryPrice.toFixed(2) : 'e.g. 120'}
                  className="field pl-8 tabular-nums"
                  aria-label="Dream entry price"
                />
              </div>
              <button type="submit" className="btn-quiet">
                Save
              </button>
              {ev.dreamEntryPrice && (
                <button
                  type="button"
                  className="btn-ghost px-3"
                  onClick={() => {
                    setDreamEntry(meta.symbol, null);
                    setDreamDraft('');
                  }}
                >
                  Clear
                </button>
              )}
            </form>
            {ev.badgeSource === 'dream' && ev.autoBadge !== ev.badge && (
              <p className="mt-2 text-[12px] text-paper-400">
                Engine alone would say: <span className={badgeTextColor(ev.autoBadge)}>{TIER[ev.autoBadge].name}</span>
              </p>
            )}
          </section>

          <section>
            <h3 className="label mb-2">Your notes & links · {notes.length}</h3>
            <NoteFeed notes={notes} />
          </section>

          <StatsDrawer ev={ev} snap={snap} fearGreed={market.fearGreed} />

          <p className="pb-2 text-center text-[11.5px] leading-snug text-paper-500">
            {snap.source === 'mock' ? 'Demo prices' : `Prices as of ${relativeTime(snap.fetchedAt)}`} · Education, not financial advice.
            Tiers come from transparent rules — see “Under-the-Hood Stats”.
          </p>
        </div>
      )}
    </BottomSheet>
  );
}
