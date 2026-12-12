import { useEffect, useState } from 'react';
import { useAppModel } from '../hooks/useAppModel';
import { formatMoney, formatPct, formatPrice, relativeTime } from '../lib/format';
import { aiEnabled } from '../services/aiEnhancer';
import { MOAT_LABEL } from '../services/buffett';
import { ensureNews } from '../services/marketData';
import { addNote, setDreamEntry } from '../services/userData';
import type { EarningsCheck } from '../types';
import { usePortfolio } from '../hooks/usePortfolio';
import { PIE_LABEL, ROLE_LABEL } from '../engine/restructureEngine';
import { addToWatchlist } from '../services/portfolioData';
import { discountText } from './AssetCard';
import { BadgePill, badgeTextColor, TIER } from './BadgePill';
import { BottomSheet } from './BottomSheet';
import { DonenessGauge } from './DonenessGauge';
import { BuffettFitCard, BuffettMoatCheck, FitChip } from './BuffettLens';
import { ByTheNumbers } from './ByTheNumbers';
import { NoteFeed } from './NoteFeed';
import { PriceChart } from './PriceChart';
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
  onShowInPies,
  onAddLots,
}: {
  symbol: string | null;
  onClose: () => void;
  onShare: (symbol: string) => void;
  onCompare: (symbol: string) => void;
  /** Jump to this ticker's card on the Pies tab */
  onShowInPies: (symbol: string) => void;
  /** Open the Pies add sheet with this ticker filled in */
  onAddLots: (symbol: string) => void;
}) {
  const { evaluations, metaBySymbol, market, user, requestEnhance } = useAppModel();
  const [noteDraft, setNoteDraft] = useState('');
  const [dreamDraft, setDreamDraft] = useState('');

  const meta = symbol ? metaBySymbol[symbol] : undefined;
  const ev = symbol ? evaluations[symbol] : undefined;
  const snap = symbol ? market.snapshots[symbol] : undefined;
  const settings = symbol ? user.data.settings[symbol] : undefined;

  useEffect(() => {
    setNoteDraft('');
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
              approx={snap.historyApprox}
            />
          </section>

          <ByTheNumbers meta={meta} ev={ev} snap={snap} />

          <BuffettFitCard fit={ev.fit} />

          <BuffettMoatCheck check={ev.moatCheck} thesis={ev.explanations.longTermThesis} />

          {/* ---- in your pies ---- */}
          <InYourPies symbol={meta.symbol} kind={meta.kind} name={meta.name} coingeckoId={meta.coingeckoId} onShow={onShowInPies} onAddLots={onAddLots} />

          {/* ---- Dream Entry ---- */}
          <section className="rounded-3xl border border-frost-800/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-paper-50">Dream Entry</h3>
              {ev.dreamEntryPrice && <span className="text-[12px] text-frost-200">overrides the engine</span>}
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-paper-400">
              Your no-brainer price. At or below it the badge turns <span className={TIER.GOLDEN_BISCUIT.text}>Golden</span>;
              within 8% above it, <span className={TIER.WARM_BISCUIT.text}>Warm</span>.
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
                  placeholder={ev.idealEntryPrice ? ev.idealEntryPrice.toFixed(2) : 'e.g. 120'}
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

/** Where this ticker sits in your pies — or one tap to start watching it. */
function InYourPies({
  symbol,
  kind,
  name,
  coingeckoId,
  onShow,
  onAddLots,
}: {
  symbol: string;
  kind: 'stock' | 'crypto';
  name: string;
  coingeckoId?: string;
  onShow: (symbol: string) => void;
  onAddLots: (symbol: string) => void;
}) {
  const { report } = usePortfolio();
  const v = report.views.find((x) => x.p.symbol === symbol && (x.p.pie === 'crypto') === (kind === 'crypto'));
  return (
    <section className="rounded-3xl border border-ink-700 p-4" aria-label="In your pies">
      <h3 className="text-[15px] font-bold text-paper-50">{v ? (v.watch ? 'On your watchlist' : 'In your pies') : 'Not in your pies yet'}</h3>
      {v ? (
        <>
          <p className="mt-1 text-[13px] leading-snug text-paper-300">
            {PIE_LABEL[v.p.pie].name} · {ROLE_LABEL[v.p.role]}
            {v.targetShare != null ? ` · target ${Math.round(v.targetShare * 100)}% of the pie` : ''}
          </p>
          {!v.watch && (
            <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
              <div>
                <dt className="text-paper-500">{kind === 'crypto' ? 'Coins' : 'Shares'}</dt>
                <dd className="font-semibold tabular-nums text-paper-50">{v.lots.shares > 0 ? v.lots.shares.toLocaleString('en-US', { maximumFractionDigits: 6 }) : '—'}</dd>
              </div>
              <div>
                <dt className="text-paper-500">Value</dt>
                <dd className="font-semibold tabular-nums text-paper-50">{v.value > 0 ? formatMoney(v.value) : '—'}</dd>
              </div>
              <div>
                <dt className="text-paper-500">Now / target</dt>
                <dd className="font-semibold tabular-nums text-paper-50">
                  {Math.round(v.pieWeight * 100)}%{v.targetShare != null ? ` / ${Math.round(v.targetShare * 100)}%` : ''}
                </dd>
              </div>
            </dl>
          )}
          <p className="mt-2 text-[12px] leading-snug text-paper-500">
            {v.watch
              ? 'Spare cash can go here when the price is right — the planner on Pies decides.'
              : v.lots.costKnown
                ? `Average cost ${formatPrice(v.lots.avgCost)} · ${v.multiple?.toFixed(2)}× — sell ladder and tax timing live on its Pies card.`
                : 'Add your average cost on its Pies card to unlock gains, the sell ladder and tax timing.'}
          </p>
          <button type="button" className="btn-quiet mt-3 w-full text-[14px]" onClick={() => onShow(symbol)}>
            Show in Pies
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 text-[13px] leading-snug text-paper-400">Watch it for a good entry, or add the lots you already own.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn-primary text-[14px]" onClick={() => addToWatchlist(symbol, kind, name, coingeckoId)}>
              + Watchlist
            </button>
            <button type="button" className="btn-quiet text-[14px]" onClick={() => onAddLots(symbol)}>
              I own it
            </button>
          </div>
        </>
      )}
    </section>
  );
}
