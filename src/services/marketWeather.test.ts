import { describe, expect, it } from 'vitest';
import { mockSnapshot } from '../data/mockData';
import { DAY_MS, startOfDay } from '../lib/stats';
import type { AssetSnapshot } from '../types';
import { cryptoWeather, stockWeather } from './marketWeather';

const NOW = Date.UTC(2026, 11, 12, 17);

/** 260 daily closes rising to `peak`, then the last close at `price`. */
function spy(price: number, peak: number, avg = peak * 0.95): AssetSnapshot {
  const today = startOfDay(NOW);
  const history = Array.from({ length: 260 }, (_, i) => ({ t: today - (259 - i) * DAY_MS, close: i === 259 ? price : i === 200 ? peak : avg }));
  return { symbol: 'SPY', kind: 'stock', price, change1dPct: -0.4, change7dPct: null, high52w: peak, low52w: avg * 0.9, history, fetchedAt: NOW, source: 'live' };
}

describe('market weather — stocks (S&P 500)', () => {
  it('names the phase from the drawdown off the 52-week high', () => {
    expect(stockWeather(spy(500, 500))?.phase).toBe('Near highs');
    expect(stockWeather(spy(470, 500))?.phase).toBe('Pullback'); // 6% off
    expect(stockWeather(spy(440, 500))?.phase).toBe('Correction'); // 12% off
    const bear = stockWeather(spy(390, 500))!; // 22% off
    expect(bear.phase).toBe('Bear market');
    expect(bear.tag).toBe('Biscuit weather');
    expect(bear.line).toMatch(/^The S&P 500 is 22% off its 52-week high and \d+% below its 200-day average/);
  });

  it('near the high and far above the 200-day average reads as stretched', () => {
    const hot = stockWeather(spy(500, 505, 440))!;
    expect(hot.phase).toBe('Stretched');
    expect(hot.tag).toBe('Still baking');
  });

  it('the gauge runs from 25%+ off the high (0) to at the high (100)', () => {
    expect(stockWeather(spy(500, 500))?.score).toBe(100);
    expect(stockWeather(spy(375, 500))?.score).toBe(0);
    expect(stockWeather(spy(450, 500))?.score).toBe(60);
  });

  it('the demo S&P 500 has a shape, and missing data reads as nothing', () => {
    const demo = stockWeather(mockSnapshot('SPY', 'stock', NOW))!;
    expect(demo.source).toBe('mock');
    expect(demo.drawdown).toBeGreaterThan(0.04);
    expect(stockWeather(undefined)).toBeNull();
  });
});

describe('market weather — crypto', () => {
  it('maps Fear & Greed onto the same weather words, with Bitcoin’s trend', () => {
    const btc = mockSnapshot('BTC', 'crypto', NOW);
    const fear = cryptoWeather({ value: 12, label: 'Extreme Fear', updatedAt: NOW }, btc)!;
    expect(fear.tag).toBe('Biscuit weather');
    expect(fear.btcLine).toMatch(/^Bitcoin is .* its 200-day average\.$/);
    expect(cryptoWeather({ value: 80, label: 'Extreme Greed', updatedAt: NOW })?.tag).toBe('Still baking');
    expect(cryptoWeather(null)).toBeNull();
  });
});
