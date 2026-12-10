import { formatNumber, formatPct } from '../lib/format';
import { changeOver } from '../lib/stats';
import { annualVolatility, BUFFETT, yearsSince } from '../services/buffett';
import type { AssetMeta, AssetSnapshot, Evaluation } from '../types';

interface Tile {
  label: string;
  value: string;
  note: string;
  /** Oldest → newest, for a tiny trend */
  trend?: number[];
}

/** Ten little bars, zero-based so a dip isn't exaggerated. */
function Trend({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values.map((v) => Math.max(v, 0)), 1);
  return (
    <div className="mt-1.5 flex h-5 items-end gap-[2px]" role="img" aria-label={`${label}, ${values.length}-year trend: ${values.map((v) => Math.round(v)).join(', ')}`}>
      {values.map((v, i) => (
        <span
          key={i}
          className={`flex-1 rounded-t-[2px] ${i === values.length - 1 ? 'bg-paper-200' : 'bg-ink-600'}`}
          style={{ height: `${Math.max(8, (Math.max(v, 0) / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

const pct0 = (v: number | null | undefined) => formatPct(v, 0, false);
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

function stockTiles(meta: AssetMeta, ev: Evaluation, s: AssetSnapshot): Tile[] {
  const f = s.fundamentals ?? {};
  const tiles: Tile[] = [];
  const oldestFirst = (a?: number[]) => (a && a.length >= 4 ? [...a].reverse() : undefined);

  if (f.pe != null) {
    tiles.push({
      label: 'P/E',
      value: formatNumber(f.pe, 1),
      note: f.peMedian5y ? `usually ${formatNumber(f.peMedian5y, 0)} — ${f.pe < f.peMedian5y * 0.95 ? 'cheaper than normal' : f.pe > f.peMedian5y * 1.05 ? 'pricier than normal' : 'about normal'}` : 'price ÷ earnings',
    });
  }
  const roeHist = f.roeHistory ?? [];
  const bar = meta.financial ? BUFFETT.roeBarFinancial : BUFFETT.roeBar;
  if (roeHist.length >= 4) {
    tiles.push({ label: `Return on equity · ${roeHist.length}-yr avg`, value: pct0(avg(roeHist)), note: `Buffett likes > ${bar}%${meta.financial ? ' for a financial' : ''}, year after year`, trend: oldestFirst(roeHist) });
  } else if (f.roe != null) {
    tiles.push({ label: 'Return on equity', value: pct0(f.roe), note: `Buffett likes > ${bar}%` });
  }
  if (f.grossMargin != null && !meta.financial) {
    tiles.push({ label: 'Gross margin', value: pct0(f.grossMargin), note: 'pricing power — higher and steadier is better', trend: oldestFirst(f.grossMarginHistory) });
  }
  if (f.operatingMargin != null) {
    tiles.push({ label: 'Operating margin', value: pct0(f.operatingMargin), note: 'profit after running the business', trend: oldestFirst(f.operatingMarginHistory) });
  }
  if (f.fcfYield != null) {
    tiles.push({ label: 'Free-cash yield', value: formatPct(f.fcfYield, 1, false), note: '“owner earnings” per $1 of price' });
  }
  if (f.epsGrowth5y != null || f.revenueGrowth5y != null) {
    const eps = f.epsGrowth5y != null;
    tiles.push({ label: eps ? 'EPS growth · 5 yr' : 'Revenue growth · 5 yr', value: formatPct((eps ? f.epsGrowth5y : f.revenueGrowth5y)!, 0), note: 'per year — is it compounding?' });
  }
  if (meta.financial) {
    tiles.push({ label: 'Debt / equity', value: 'n/a', note: 'a lender — debt is the business model' });
  } else if (f.debtToEquity != null) {
    tiles.push({ label: 'Debt / equity', value: `${formatNumber(f.debtToEquity, 1)}×`, note: f.debtToEquity <= 0.5 ? 'conservative' : f.debtToEquity <= 1.5 ? 'moderate' : 'leveraged — check cash flow' });
  }
  if (f.dividendYield != null && f.dividendYield > 0) {
    tiles.push({ label: 'Dividend yield', value: formatPct(f.dividendYield, 1, false), note: 'paid to you each year at today’s price' });
  }
  if (ev.drawdownPct != null) tiles.push({ label: 'Off 52-week high', value: pct0(ev.drawdownPct * 100), note: 'how far it has cooled' });
  if (ev.sma200) {
    const gap = (s.price / ev.sma200 - 1) * 100;
    tiles.push({ label: 'vs 200-day average', value: formatPct(gap, 0), note: gap < 0 ? 'below its long trend' : 'above its long trend' });
  }
  tiles.push({ label: 'Track record', value: `${yearsSince(meta.since)} yrs`, note: `in business since ${meta.since}` });
  return tiles;
}

function cryptoTiles(meta: AssetMeta, ev: Evaluation, s: AssetSnapshot): Tile[] {
  const tiles: Tile[] = [];
  if (ev.mayerMultiple != null) {
    tiles.push({
      label: 'Mayer Multiple',
      value: formatNumber(ev.mayerMultiple, 2),
      note: ev.mayerMultiple < 1 ? 'below its 200-day average — historically good' : ev.mayerMultiple > 2.4 ? 'overheated (> 2.4)' : 'price ÷ 200-day average',
    });
  }
  if (ev.drawdownPct != null) tiles.push({ label: 'Off 52-week high', value: pct0(ev.drawdownPct * 100), note: 'how far it has cooled' });
  const y1 = changeOver(s.history, 365);
  if (y1 != null) tiles.push({ label: '1-year change', value: formatPct(y1, 0), note: 'past year' });
  const m1 = changeOver(s.history, 30);
  if (m1 != null) tiles.push({ label: '30-day change', value: formatPct(m1, 0), note: 'past month' });
  const vol = annualVolatility(s);
  if (vol != null) tiles.push({ label: 'Yearly swings', value: pct0(vol), note: 'volatility — stocks are usually 15–35%' });
  tiles.push({ label: 'Track record', value: `${yearsSince(meta.since)} yrs`, note: `running since ${meta.since}` });
  return tiles;
}

/** The key facts behind the verdict, at a glance — each with what “good” looks like. */
export function ByTheNumbers({ meta, ev, snap }: { meta: AssetMeta; ev: Evaluation; snap: AssetSnapshot }) {
  const tiles = meta.kind === 'crypto' ? cryptoTiles(meta, ev, snap) : stockTiles(meta, ev, snap);
  if (!tiles.length) return null;
  return (
    <section aria-label="By the numbers">
      <h3 className="label mb-2">By the numbers</h3>
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-ink-700 bg-ink-850 px-3 py-2.5">
            <div className="text-[11.5px] leading-tight text-paper-400">{t.label}</div>
            <div className="mt-0.5 text-[18px] font-bold tabular-nums text-paper-50">{t.value}</div>
            {t.trend && <Trend values={t.trend} label={t.label} />}
            <div className="mt-1 text-[11px] leading-snug text-paper-500">{t.note}</div>
          </div>
        ))}
      </div>
      {snap.source === 'mock' && meta.kind === 'stock' && (
        <p className="mt-1.5 text-[11px] text-paper-500">Demo figures — illustrative until a Finnhub key is added.</p>
      )}
    </section>
  );
}
