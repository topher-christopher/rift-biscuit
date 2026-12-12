// Market weather: one calm read on each market for a long-term buyer.
//   Stocks — the S&P 500 (SPY): how far it sits below its 52-week high, and where it sits against
//            its 200-day average. Deeper pullbacks = better long-term entries ("biscuit weather").
//   Crypto — the Crypto Fear & Greed index, plus Bitcoin against its 200-day average.
// Context, not a signal. Pure functions so the wording is deterministic and testable.
import { clamp, sma } from '../lib/stats';
import type { AssetSnapshot, DataSource, FearGreed } from '../types';

export const WEATHER = {
  /** Drawdown from the 52-week high where each stock-weather band starts */
  bear: 0.2,
  correction: 0.1,
  pullback: 0.05,
  /** Within this of the high and this far above the 200-day average → stretched */
  nearHigh: 0.03,
  stretched: 0.1,
  /** The gauge maps 0% drawdown → 100 (right, near highs) and this much → 0 (left, deep discount) */
  gaugeSpan: 0.25,
} as const;

export interface WeatherRead {
  /** Biscuit weather · Good baking weather · Steady oven · Getting warm · Still baking */
  tag: string;
  /** Bear market · Correction · Pullback · Near highs · Stretched */
  phase: string;
  line: string;
  /** tailwind text colour for the tag */
  tone: string;
  /** 0..100 marker on the shared gradient: low = fearful / cheaper, high = greedy / pricier */
  score: number;
}

export interface StockWeather extends WeatherRead {
  price: number;
  change1dPct: number | null;
  drawdown: number | null;
  /** price ÷ 200-day average − 1 (null without daily history) */
  gap200: number | null;
  source: DataSource;
  /** last ~6 months of closes for a sparkline */
  closes: number[];
}

const pct = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

export function stockWeather(s: AssetSnapshot | undefined): StockWeather | null {
  if (!s || !(s.price > 0)) return null;
  const closes = s.history.map((p) => p.close);
  const high = s.high52w ?? (closes.length ? Math.max(...closes) : null);
  const drawdown = high && high > 0 ? Math.max(0, (high - s.price) / high) : null;
  const avg = s.historyApprox ? null : sma(closes, 200);
  const gap200 = avg ? s.price / avg - 1 : null;
  const where = gap200 == null ? '' : ` and ${Math.abs(gap200) < 0.01 ? 'right on' : `${pct(gap200)} ${gap200 > 0 ? 'above' : 'below'}`} its 200-day average`;
  const off = drawdown == null ? 'near its recent range' : drawdown < 0.01 ? 'at its 52-week high' : `${pct(drawdown)} off its 52-week high`;

  let read: WeatherRead;
  const d = drawdown ?? 0;
  if (d >= WEATHER.bear) {
    read = { tag: 'Biscuit weather', phase: 'Bear market', tone: 'text-cornflower-300', score: 0, line: `The S&P 500 is ${off}${where}. Bear markets have been the best long-term entries.` };
  } else if (d >= WEATHER.correction) {
    read = { tag: 'Good baking weather', phase: 'Correction', tone: 'text-sage-300', score: 0, line: `The S&P 500 is ${off}${where} — a correction puts good businesses on sale.` };
  } else if (d >= WEATHER.pullback) {
    read = { tag: 'Steady oven', phase: 'Pullback', tone: 'text-paper-200', score: 0, line: `The S&P 500 is ${off}${where} — a normal pullback; stick to the plan.` };
  } else if (gap200 != null && gap200 >= WEATHER.stretched && d < WEATHER.nearHigh) {
    read = { tag: 'Still baking', phase: 'Stretched', tone: 'text-mist-300', score: 0, line: `The S&P 500 is ${off}${where} — running hot; be choosy and let prices come to you.` };
  } else {
    read = { tag: 'Getting warm', phase: 'Near highs', tone: 'text-honey-300', score: 0, line: `The S&P 500 is ${off}${where} — trending up; routine adds are fine, no rush.` };
  }
  read.score = Math.round(100 * (1 - clamp(d, 0, WEATHER.gaugeSpan) / WEATHER.gaugeSpan));
  return {
    ...read,
    price: s.price,
    change1dPct: s.change1dPct,
    drawdown,
    gap200,
    source: s.source,
    closes: closes.slice(-126),
  };
}

/** Crypto: the Fear & Greed read in the same weather words. */
export function cryptoWeather(fng: FearGreed | null, btc?: AssetSnapshot): (WeatherRead & { value: number; label: string; btcLine: string | null }) | null {
  if (!fng) return null;
  const v = fng.value;
  const base: Omit<WeatherRead, 'line'> =
    v <= 25
      ? { tag: 'Biscuit weather', phase: fng.label, tone: 'text-cornflower-300', score: v }
      : v <= 45
        ? { tag: 'Good baking weather', phase: fng.label, tone: 'text-sage-300', score: v }
        : v <= 55
          ? { tag: 'Steady oven', phase: fng.label, tone: 'text-paper-200', score: v }
          : v < 75
            ? { tag: 'Getting warm', phase: fng.label, tone: 'text-honey-300', score: v }
            : { tag: 'Still baking', phase: fng.label, tone: 'text-mist-300', score: v };
  const line =
    v <= 25
      ? 'Fear has historically meant better long-term entries.'
      : v <= 45
        ? 'Nervous markets tend to put good networks on sale.'
        : v <= 55
          ? 'Neutral mood — stick to the plan.'
          : v < 75
            ? 'Optimism is rising — be choosy with new cash.'
            : 'Everyone’s hungry — let prices come to you.';
  let btcLine: string | null = null;
  if (btc && !btc.historyApprox) {
    const avg = sma(btc.history.map((p) => p.close), 200);
    if (avg) {
      const gap = btc.price / avg - 1;
      btcLine = `Bitcoin is ${Math.abs(gap) < 0.01 ? 'right on' : `${pct(gap)} ${gap > 0 ? 'above' : 'below'}`} its 200-day average.`;
    }
  }
  return { ...base, line, value: v, label: fng.label, btcLine };
}
