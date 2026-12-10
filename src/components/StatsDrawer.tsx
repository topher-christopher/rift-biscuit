import { formatNumber, formatPct, formatPrice, relativeTime } from '../lib/format';
import type { AssetSnapshot, Evaluation, FearGreed } from '../types';

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-[13px] text-paper-400">
        {label}
        {hint && <span className="block text-[11px] text-paper-500">{hint}</span>}
      </dt>
      <dd className="text-right text-[14px] font-semibold tabular-nums text-paper-100">{value}</dd>
    </div>
  );
}

/** Collapsible "Under-the-Hood Stats" — numbers stay out of the way until you want them. */
export function StatsDrawer({ ev, snap, fearGreed }: { ev: Evaluation; snap: AssetSnapshot; fearGreed: FearGreed | null }) {
  const f = snap.fundamentals;
  const sourceText =
    snap.source === 'mock' ? 'Demo data (illustrative)' : snap.source === 'cache' ? 'Cached' : 'Live';
  return (
    <details className="group rounded-3xl border border-ink-700 bg-ink-800/60">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 text-[14px] font-semibold text-paper-200">
        Under-the-Hood Stats
        <span className="text-paper-400 transition-transform group-open:rotate-180" aria-hidden="true">
          ⌄
        </span>
      </summary>
      <dl className="divide-y divide-ink-700/70 px-4 pb-3">
        {snap.kind === 'stock' && (
          <>
            <Row label="P/E (TTM)" value={formatNumber(f?.pe)} />
            <Row label="5-yr median P/E" value={formatNumber(f?.peMedian5y)} hint="what it usually costs" />
          </>
        )}
        <Row label="52-week high" value={formatPrice(snap.high52w)} />
        <Row label="52-week low" value={formatPrice(snap.low52w)} />
        <Row
          label="200-day SMA"
          value={formatPrice(ev.sma200)}
          hint={ev.sma200 ? undefined : snap.historyApprox ? 'needs daily history (add Twelve Data key)' : 'not enough history'}
        />
        {snap.kind === 'crypto' && <Row label="Mayer Multiple" value={formatNumber(ev.mayerMultiple, 2)} hint="price ÷ 200-day SMA" />}
        <Row
          label="Fear & Greed (crypto)"
          value={fearGreed ? `${fearGreed.value} · ${fearGreed.label}` : '—'}
          hint={snap.kind === 'stock' ? 'market-mood proxy' : undefined}
        />
        <Row
          label="Buy-zone win rate"
          value={ev.buyZone ? `${Math.round(ev.buyZone.rate * 100)}%` : '—'}
          hint={
            ev.buyZone
              ? `${ev.buyZone.samples} days ≥${Math.round(ev.buyZone.zoneDropPct)}% off the high, higher ${ev.buyZone.horizonDays}d later (1-yr sample)`
              : 'needs ~1 year of daily closes'
          }
        />
        <Row label="Fair-price anchor" value={formatPrice(ev.fairPrice)} hint={`from ${ev.fairAnchor} · ${ev.confidence} confidence`} />
        <Row label="Discount to fair" value={ev.discountPct == null ? '—' : formatPct(ev.discountPct * 100)} />
        <Row
          label="Quality score"
          value={`${ev.qualityScore}/100`}
          hint={ev.qualityCapped ? 'below a tier gate — capped one tier down' : `70% fundamentals + 30% moat (${ev.moat.toLowerCase()})`}
        />
        <Row label="Warm line (DCA from here)" value={formatPrice(ev.dcaEntryPrice)} hint="fair × (1 − warm threshold)" />
        <Row label="Golden line" value={formatPrice(ev.idealEntryPrice)} hint={ev.badgeSource === 'dream' ? 'your Dream Entry' : 'fair × (1 − golden threshold)'} />
        {ev.badgeSource !== 'dream' && <Row label="Blue Ribbon line" value={formatPrice(ev.ribbonEntryPrice)} hint="fair × (1 − blue ribbon threshold)" />}
        {snap.kind === 'stock' && (
          <>
            <Row label="Gross margin" value={formatPct(f?.grossMargin, 1, false)} />
            <Row label="Operating margin" value={formatPct(f?.operatingMargin, 1, false)} />
            <Row label="Net margin" value={formatPct(f?.netMargin, 1, false)} />
            <Row label="Return on equity" value={formatPct(f?.roe, 0, false)} />
            <Row label="Revenue growth (YoY)" value={formatPct(f?.revenueGrowth)} />
            <Row label="Debt / equity" value={formatNumber(f?.debtToEquity, 2)} />
          </>
        )}
        <Row label="Data" value={sourceText} hint={snap.source === 'mock' ? undefined : `updated ${relativeTime(snap.fetchedAt)}`} />
      </dl>
    </details>
  );
}
