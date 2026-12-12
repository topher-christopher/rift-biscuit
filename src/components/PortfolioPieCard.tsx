import { useState } from 'react';
import type { PortfolioReport } from '../engine/restructureEngine';
import { formatMoney, formatPct, formatPrice } from '../lib/format';
import { logSweep } from '../services/portfolioData';
import type { PieId } from '../types/portfolio';
import { PIE_HUE } from './pieStyle';

const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;

/**
 * The Action Banner pinned above each pie: Pie 1's 85–95% stocks gauge, laggard and SWPPX sweep
 * logger · Pie 2's P&L, House Money and nearest sell order · Pie 3's anchors vs altcoins and triage.
 */
export function PieActionBanner({
  pie,
  report,
  onSelect,
  onTriage,
}: {
  pie: PieId;
  report: PortfolioReport;
  onSelect: (id: string | null) => void;
  onTriage: () => void;
}) {
  if (pie === 'core') return <CoreBanner r={report} />;
  if (pie === 'stocks') return <StocksBanner r={report} onSelect={onSelect} />;
  return <CryptoBanner r={report} onTriage={onTriage} />;
}

// ---------------------------------------------------------------- pinned action banners

function Banner({ children, tone = 'calm' }: { children: React.ReactNode; tone?: 'calm' | 'warn' }) {
  return (
    <div className={`border-b px-4 py-3 ${tone === 'warn' ? 'border-honey-800 bg-honey-900/30' : 'border-ink-700/70 bg-ink-800/50'}`}>{children}</div>
  );
}

function CoreBanner({ r }: { r: PortfolioReport }) {
  const c = r.core;
  const [amount, setAmount] = useState('');
  const [logged, setLogged] = useState<string | null>(null);
  const sweep = r.views.find((v) => v.p.pie === 'core' && v.p.symbol === 'SWPPX');
  const eq = c.equityPct;
  const lo = 0.7;
  const pos = (x: number) => `${Math.min(100, Math.max(0, ((x - lo) / (1 - lo)) * 100))}%`;
  const status =
    c.status === 'EMPTY' ? null : c.status === 'IN_BAND' ? { text: 'Safe zone', cls: 'text-sage-200' } : c.status === 'LOW' ? { text: 'Below 85%', cls: 'text-honey-200' } : { text: 'Above 95%', cls: 'text-honey-200' };

  function log(e: React.FormEvent) {
    e.preventDefault();
    const d = Number(amount.replace(/[^0-9.]/g, ''));
    if (!sweep || !(d > 0) || !(sweep.price > 0)) return;
    logSweep(sweep.p.id, d, sweep.price);
    setLogged(`Logged ${formatMoney(d, { cents: true })} → ${(d / sweep.price).toFixed(3)} SWPPX`);
    setAmount('');
    setTimeout(() => setLogged(null), 3000);
  }

  return (
    <Banner tone={c.drift ? 'warn' : 'calm'}>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="whitespace-nowrap text-paper-200">
          Stocks <span className="font-semibold tabular-nums text-paper-50">{eq == null ? '—' : pct(eq)}</span> · Treasuries{' '}
          <span className="font-semibold tabular-nums text-paper-50">{c.treasuryPct == null ? '—' : pct(c.treasuryPct)}</span>
        </span>
        {status && <span className={`text-[12px] font-semibold ${status.cls}`}>{status.text}</span>}
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-ink-700/70" role="img" aria-label={`Equity share ${eq == null ? 'unknown' : pct(eq)}; safe zone 85 to 95 percent`}>
        <span className="absolute inset-y-0 rounded-full bg-sage-700/70" style={{ left: pos(0.85), width: `calc(${pos(0.95)} - ${pos(0.85)})` }} />
        {eq != null && (
          <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-850 bg-paper-50" style={{ left: pos(eq) }} />
        )}
      </div>
      <div className="relative mt-1 h-3.5 text-[10.5px] tabular-nums text-paper-500" aria-hidden="true">
        {[0.7, 0.85, 0.9, 0.95, 1].map((t, i, all) => (
          <span
            key={t}
            className={`absolute top-0 ${i === 0 ? '' : i === all.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
            style={{ left: pos(t) }}
          >
            {Math.round(t * 100)}%
          </span>
        ))}
      </div>
      {c.drift ? (
        <p className="mt-2 text-[12.5px] leading-snug text-honey-100">
          <span className="font-semibold">{c.drift.kind === 'DIP_BUY' ? 'Dip-buy · ' : 'Trim · '}</span>
          {c.drift.text}
        </p>
      ) : (
        <p className="mt-2 text-[12.5px] leading-snug text-paper-300">
          <span className="font-semibold text-paper-100">Buy the laggard · </span>
          {c.laggardText}
        </p>
      )}
      {sweep && (
        <form onSubmit={log} className="mt-2.5 flex items-center gap-2">
          <label className="shrink-0 text-[12px] font-semibold text-paper-300" htmlFor="sweep-amount">
            SWPPX sweep
          </label>
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-paper-500">$</span>
            <input
              id="sweep-amount"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="spare Roth cash"
              className="field min-h-[40px] py-1.5 pl-7 text-[16px]"
            />
          </div>
          <button type="submit" className="btn-quiet min-h-[40px] px-3 text-[13px]" disabled={!amount}>
            Log
          </button>
        </form>
      )}
      {logged && <p className="mt-1.5 text-[12px] text-sage-200">✓ {logged} at {formatPrice(sweep?.price)}</p>}
    </Banner>
  );
}

function StocksBanner({ r, onSelect }: { r: PortfolioReport; onSelect: (id: string | null) => void }) {
  const s = r.pies.stocks;
  const near = r.stocks.nearestRung;
  const over = r.stocks.overCap;
  return (
    <Banner tone={over.length ? 'warn' : 'calm'}>
      <div className="grid grid-cols-3 gap-2 text-[12px]">
        <div>
          <div className="text-paper-500">Sleeve P&amp;L</div>
          <div className="font-semibold tabular-nums text-paper-50">{s.invested > 0 ? formatMoney(s.pnl) : '—'}</div>
          <div className="tabular-nums text-paper-400">{s.pnlPct == null ? '' : formatPct(s.pnlPct * 100)}</div>
        </div>
        <div>
          <div className="text-paper-500">House money</div>
          <div className="font-semibold tabular-nums text-paper-50">{r.stocks.houseMoney}</div>
          <div className="text-paper-400">at ≥ 2.0×</div>
        </div>
        <div>
          <div className="text-paper-500">Nearest GTC</div>
          {near ? (
            <button type="button" onClick={() => onSelect(near.positionId)} className="text-left">
              <div className="font-semibold text-paper-50">
                {near.symbol} · {near.rung.mult}×
              </div>
              <div className="tabular-nums text-paper-400">
                {formatPrice(near.rung.limitPrice)} · +{Math.round(near.rung.distance * 100)}%
              </div>
            </button>
          ) : (
            <div className="text-paper-400">none set</div>
          )}
        </div>
      </div>
      {over.length > 0 && (
        <ul className="mt-2 space-y-1">
          {over.map((v) => (
            <li key={v.p.id}>
              <button type="button" onClick={() => onSelect(v.p.id)} className="text-left text-[12.5px] leading-snug text-honey-100">
                <span className="font-semibold">{v.p.symbol}</span> is {pct(v.weight, 1)} of the portfolio — over the {pct(r.singleCap)} cap. Stop adding.
              </button>
            </li>
          ))}
        </ul>
      )}
    </Banner>
  );
}

function CryptoBanner({ r, onTriage }: { r: PortfolioReport; onTriage: () => void }) {
  const c = r.crypto;
  const pieValue = r.pies.crypto.value;
  const anchorsOfPie = pieValue > 0 ? (pieValue - c.altValue) / pieValue : 0;
  const flagged = r.flagged.filter((v) => v.p.pie === 'crypto').length;
  return (
    <Banner tone={c.altOver ? 'warn' : 'calm'}>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px] text-paper-200">
        <span>
          Anchors <span className="font-semibold tabular-nums text-paper-50">{pct(c.anchorShare, 1)}</span> · Altcoins{' '}
          <span className="font-semibold tabular-nums text-paper-50">{pct(c.altShare, 1)}</span>
          <span className="text-paper-500"> of total</span>
        </span>
        <span className="text-[12px] text-paper-500">alt cap {pct(r.altCap)}</span>
      </div>
      <div className="mt-2 flex h-2 gap-[2px] overflow-hidden rounded-full bg-ink-700/70" role="img" aria-label={`Within crypto: anchors ${pct(anchorsOfPie)}, altcoins ${pct(1 - anchorsOfPie)}`}>
        {pieValue > 0 && <span className="h-full" style={{ width: `${anchorsOfPie * 100}%`, backgroundColor: PIE_HUE.green }} />}
        {pieValue > 0 && c.altValue > 0 && <span className="h-full" style={{ width: `${(1 - anchorsOfPie) * 100}%`, backgroundColor: PIE_HUE.blue }} />}
      </div>
      {c.altOver && (
        <p className="mt-2 text-[12.5px] leading-snug text-honey-100">
          Altcoins are over the cap — trim about <span className="font-semibold">{formatMoney(c.altExcess)}</span>, flagged ones first.
        </p>
      )}
      <button
        type="button"
        onClick={onTriage}
        className={`btn mt-2.5 w-full min-h-[40px] text-[13px] ${flagged ? 'border border-honey-700 bg-honey-900/50 text-honey-100' : 'border border-ink-600 bg-ink-800 text-paper-300'}`}
      >
        Triage falling knives &amp; dust ({flagged})
      </button>
    </Banner>
  );
}
