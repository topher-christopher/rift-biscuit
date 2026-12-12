import { useState } from 'react';
import { useAppModel } from '../hooks/useAppModel';
import { formatPct, formatPrice } from '../lib/format';
import { readLocal, writeLocal } from '../lib/storage';
import { cryptoWeather, stockWeather } from '../services/marketWeather';
import { Marker, MOOD_GRADIENT, MoodSheet } from './MoodBar';
import { Sparkline } from './Sparkline';

/**
 * Market weather: a drawer at the top of the page (not stuck to the screen) with one read on the
 * stock market (S&P 500) and one on crypto (Fear & Greed + Bitcoin's trend). Closed, it's a single
 * line; it remembers whether you left it open.
 */
export function MarketWeather() {
  const { market } = useAppModel();
  const [open, setOpenState] = useState<boolean>(() => readLocal<boolean>('weather:open')?.value ?? false);
  const [history, setHistory] = useState(false);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    writeLocal('weather:open', v);
  };
  const spy = market.snapshots.SPY;
  const stocks = stockWeather(spy);
  const crypto = cryptoWeather(market.fearGreed, market.snapshots.BTC);
  if (!stocks && !crypto) return null;

  return (
    <section className="card overflow-hidden" aria-label="Market weather">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-[48px] w-full items-center gap-2 px-4 py-2 text-left active:bg-ink-800/60"
      >
        <span className="label shrink-0">Market weather</span>
        <span className="flex min-w-0 flex-1 flex-wrap justify-end gap-x-2.5 gap-y-0.5 text-[12px]">
          {stocks && (
            <span className="whitespace-nowrap text-paper-300">
              Stocks <span className={`font-semibold ${stocks.tone}`}>{stocks.phase}</span>
            </span>
          )}
          {crypto && (
            <span className="whitespace-nowrap text-paper-300">
              Crypto <span className={`font-semibold ${crypto.tone}`}>{crypto.label}</span> <span className="tabular-nums text-paper-400">{crypto.value}</span>
            </span>
          )}
        </span>
        <span className={`shrink-0 text-paper-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
          ⌄
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-ink-700/70 px-4 pb-4 pt-3.5">
          {stocks && (
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-bold text-paper-50">
                  Stock market <span className="font-normal text-paper-400">· S&amp;P 500</span>
                </span>
                <span className={`text-[12.5px] font-semibold ${stocks.tone}`}>{stocks.tag}</span>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-paper-200">{stocks.line}</p>
              <div className="relative mt-2.5 h-2 rounded-full" style={{ background: MOOD_GRADIENT, opacity: 0.85 }} role="img" aria-label={`S&P 500 is ${stocks.phase.toLowerCase()}`}>
                <Marker value={stocks.score} />
              </div>
              <div className="mt-1 flex justify-between text-[10.5px] text-paper-500">
                <span>25%+ off the high</span>
                <span>at the high</span>
              </div>
              {spy && spy.history.length > 1 && (
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <Sparkline history={spy.history} ideal={null} height={32} approx={spy.historyApprox} label="S&P 500, last 6 months" />
                  </div>
                  <div className="shrink-0 text-right text-[12px] tabular-nums">
                    <div className="font-semibold text-paper-100">SPY {formatPrice(stocks.price)}</div>
                    {stocks.change1dPct != null && <div className="text-paper-500">{formatPct(stocks.change1dPct)} today</div>}
                  </div>
                </div>
              )}
              {stocks.source === 'mock' && <p className="mt-1.5 text-[11px] text-paper-500">Demo data — a Finnhub key makes this live.</p>}
            </div>
          )}

          {crypto && market.fearGreed && (
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-bold text-paper-50">
                  Crypto <span className="font-normal text-paper-400">· Fear &amp; Greed {crypto.value}</span>
                </span>
                <span className={`text-[12.5px] font-semibold ${crypto.tone}`}>{crypto.tag}</span>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-paper-200">
                {crypto.label}: {crypto.line}
                {crypto.btcLine ? ` ${crypto.btcLine}` : ''}
              </p>
              <div className="relative mt-2.5 h-2 rounded-full" style={{ background: MOOD_GRADIENT, opacity: 0.85 }} role="img" aria-label={`Crypto Fear and Greed ${crypto.value}`}>
                <Marker value={crypto.value} />
              </div>
              <div className="mt-1 flex justify-between text-[10.5px] text-paper-500">
                <span>Fear = better entries</span>
                <span>Greed = patience</span>
              </div>
              <button type="button" onClick={() => setHistory(true)} className="mt-2 text-[12.5px] font-semibold text-frost-200">
                45-day history & how the engine uses it →
              </button>
              {market.fearGreedSource === 'mock' && <p className="mt-1 text-[11px] text-paper-500">Demo mood until the free index loads.</p>}
            </div>
          )}
          <p className="text-[11px] leading-snug text-paper-500">Weather is context, not a buy signal. Your pies and the tray judge each name on its own numbers.</p>
        </div>
      )}
      {market.fearGreed && <MoodSheet open={history} onClose={() => setHistory(false)} fng={market.fearGreed} history={market.fearGreedHistory} />}
    </section>
  );
}
