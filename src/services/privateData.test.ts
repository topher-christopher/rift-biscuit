import { describe, expect, it } from 'vitest';
import { DAY_MS } from '../lib/stats';
import type { Evaluation } from '../types';
import { bakeReport, patienceLine } from './bakeReport';
import { emptyData, normaliseData, parseBackup, serializeBackup } from './backup';

describe('private data & backup', () => {
  it('migrates the old two-player shape: drops players/stances, keeps holds, logs and notes', () => {
    const v1 = {
      holds: [{ symbol: 'nvda', name: 'NVIDIA', kind: 'stock', addedAt: '2026-01-01T00:00:00Z', addedBy: 'C', strategyFit: 'core' }],
      settings: { NVDA: { symbol: 'NVDA', dreamEntryPrice: 120, thesis: ['a', 'b', 'c', 'd'], updatedBy: 'F' } },
      addLogs: [{ id: 'x1', symbol: 'NVDA', player: 'C', loggedAt: '2026-12-01T10:00:00Z' }],
      stances: [{ symbol: 'NVDA', player: 'C', stance: 'ADD' }],
      notes: [{ id: 'n1', symbol: 'NVDA', player: 'F', body: 'waiting for $120', createdAt: '2026-12-02T10:00:00Z' }],
    };
    const d = normaliseData(v1);
    expect(d.version).toBe(3);
    expect(d.onboarded).toBe(true);
    expect(d.holds[0]).toMatchObject({ symbol: 'NVDA', bag: 'SMALL_BAG', entryPrice: null, boughtAt: null, forever: false });
    expect(d.settings.NVDA).toMatchObject({ symbol: 'NVDA', dreamEntryPrice: 120 });
    expect(d.addLogs[0]).toEqual({ id: 'x1', symbol: 'NVDA', at: '2026-12-01T10:00:00Z' });
    // a custom thesis isn't lost: it becomes a private note (first 3 bullets)
    expect(d.notes.find((n) => n.id === 'm-thesis-NVDA')?.body).toBe('My thesis:\n• a\n• b\n• c');
    expect(d.notes.some((n) => n.body === 'waiting for $120')).toBe(true);
    expect(JSON.stringify(d)).not.toMatch(/player|stance|addedBy|strategyFit|thesis"/);
  });

  it('migrates v2 plates to v3 bags; the off-strategy note becomes a note; strategy toggles disappear', () => {
    const v2 = {
      version: 2,
      onboarded: true,
      holds: [
        { symbol: 'AVAX', kind: 'crypto', name: 'Avalanche', plate: 'NIBBLING', strategyFit: 'off_strategy', offStrategyNote: 'small bet' },
        { symbol: 'V', kind: 'stock', name: 'Visa', plate: 'HUNTING', strategyFit: 'core' },
        { symbol: 'KO', kind: 'stock', name: 'Coca-Cola', plate: 'FULL_PLATE', strategyFit: 'core' },
      ],
      settings: { KO: { symbol: 'KO', dreamEntryPrice: null, thesis: null, moat: 'FORTRESS' } },
      profile: { chefName: 'C' },
    };
    const d = normaliseData(v2);
    expect(d.holds.map((h) => h.bag)).toEqual(['SMALL_BAG', 'WATCHLIST', 'FAT_BAG']);
    expect(d.notes.find((n) => n.symbol === 'AVAX')?.body).toBe('Why I hold it: small bet');
    expect(d.profile).toEqual({ chefName: 'C', taxShortPct: 24, taxLongPct: 15 });
    expect(JSON.stringify(d)).not.toMatch(/plate|strategyFit|offStrategyNote|"moat"/);
  });

  it('keeps an entry price (per share) and buy date, but rejects junk', () => {
    const d = normaliseData({
      holds: [
        { symbol: 'NVDA', kind: 'stock', bag: 'SMALL_BAG', entryPrice: '92.5', boughtAt: '2025-06-03T15:00:00Z', forever: true },
        { symbol: 'AAPL', kind: 'stock', bag: 'FAT_BAG', entryPrice: -4, boughtAt: 'yesterday', forever: 'yes' },
      ],
      profile: { taxShortPct: 99, taxLongPct: 20 },
    });
    expect(d.holds[0]).toMatchObject({ entryPrice: 92.5, boughtAt: '2025-06-03', forever: true });
    expect(d.holds[1]).toMatchObject({ entryPrice: null, boughtAt: null, forever: false });
    expect(d.profile.taxShortPct).toBe(24);
    expect(d.profile.taxLongPct).toBe(20);
  });

  it('round-trips a backup and rejects anything else', () => {
    const data = { ...emptyData(), onboarded: true, profile: { chefName: 'C', taxShortPct: 32, taxLongPct: 15 } };
    const parsed = parseBackup(serializeBackup(data));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.profile).toEqual({ chefName: 'C', taxShortPct: 32, taxLongPct: 15 });
    expect(parseBackup('{"holds":[]}').ok).toBe(false);
    expect(parseBackup('not json').ok).toBe(false);
  });

  it('never invents balance fields from a hostile backup', () => {
    const evil = JSON.stringify({
      kind: 'rift-biscuit-backup',
      data: { holds: [{ symbol: 'BTC', kind: 'crypto', name: 'Bitcoin', bag: 'FAT_BAG', quantity: 3, costBasis: 1000, shares: 2, value: 9e5 }] },
    });
    const parsed = parseBackup(evil);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.holds[0].bag).toBe('FAT_BAG');
      expect(JSON.stringify(parsed.data)).not.toMatch(/quantity|costBasis|shares|value/);
    }
  });
});

describe('monthly Bake Report', () => {
  const NOW = new Date(2026, 11, 20, 12).getTime();
  const ev = (symbol: string, badge: Evaluation['badge'], discountPct: number) => ({ symbol, badge, discountPct, entryStrength: discountPct * 5 }) as Evaluation;

  it('counts secures (never amounts), mood and the tray mix for this month only', () => {
    const day = (d: number) => new Date(2026, 11, d, 9).getTime();
    const r = bakeReport({
      addLogs: [
        { id: '1', symbol: 'NVDA', at: new Date(day(3)).toISOString() },
        { id: '2', symbol: 'NVDA', at: new Date(day(10)).toISOString() },
        { id: '3', symbol: 'BTC', at: new Date(day(15)).toISOString() },
        { id: '4', symbol: 'BTC', at: new Date(2026, 10, 28).toISOString() }, // last month
      ],
      fearGreedHistory: [3, 10, 15, 19].map((d, i) => ({ t: new Date(2026, 11, d).getTime(), value: [20, 30, 60, 40][i] })),
      evaluations: [ev('ASML', 'GOLDEN_BISCUIT', 0.28), ev('NVDA', 'GOLDEN_BISCUIT', 0.2), ev('AAPL', 'STILL_BAKING', -0.1)],
      traySymbols: new Set(['ASML', 'NVDA', 'AAPL']),
      now: NOW,
    });
    expect(r.monthLabel).toBe('December 2026');
    expect(r.soFar).toBe(true);
    expect(r.secured.total).toBe(3);
    expect(r.secured.bySymbol).toEqual([
      { symbol: 'NVDA', count: 2 },
      { symbol: 'BTC', count: 1 },
    ]);
    expect(r.secured.onFearfulDays).toBe(2);
    expect(r.mood?.average).toBe(38);
    expect(r.mood?.label).toBe('Fear');
    expect(r.tierCounts.GOLDEN_BISCUIT).toBe(2);
    expect(r.best.map((b) => b.symbol)).toEqual(['ASML', 'NVDA']);
    expect(r.golden).toEqual(['ASML', 'NVDA']);
    expect(patienceLine(r)).toBe('2 of 3 secured on fearful days — buying when others hesitate.');
  });

  it('matches a secure to the reading in force (readings are stamped 00:00 UTC, whatever your time zone)', () => {
    const reading = Date.UTC(2026, 11, 9); // Dec 9 00:00 UTC = Dec 8 evening in the US
    const r = bakeReport({
      addLogs: [{ id: '1', symbol: 'NVDA', at: new Date(reading + 17 * 3600_000).toISOString() }],
      fearGreedHistory: [{ t: reading, value: 5 }],
      evaluations: [],
      traySymbols: new Set(),
      now: reading + 18 * 3600_000,
    });
    expect(r.secured.withMood).toBe(1);
    expect(r.secured.onFearfulDays).toBe(1);
    expect(patienceLine(r)).toMatch(/^Every biscuit this month was secured on a fearful day/);
    // A reading older than 36h no longer counts
    const stale = bakeReport({
      addLogs: [{ id: '1', symbol: 'NVDA', at: new Date(reading + 2 * DAY_MS).toISOString() }],
      fearGreedHistory: [{ t: reading, value: 5 }],
      evaluations: [],
      traySymbols: new Set(),
      now: reading + 2 * DAY_MS,
    });
    expect(stale.secured.withMood).toBe(0);
  });

  it('an empty month is a fine outcome', () => {
    const r = bakeReport({ addLogs: [], fearGreedHistory: [], evaluations: [], traySymbols: new Set(), now: NOW + 40 * DAY_MS });
    expect(r.secured.total).toBe(0);
    expect(r.mood).toBeNull();
    expect(patienceLine(r)).toMatch(/patience is a position too/);
  });
});
