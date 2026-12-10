import { useEffect, useState } from 'react';
import { useAppModel } from '../hooks/useAppModel';
import { relativeTime } from '../lib/format';
import type { AssetSnapshot, DataSource } from '../types';
import { MoodBar } from './MoodBar';

function sourceOf(snaps: AssetSnapshot[]): DataSource {
  if (snaps.some((s) => s.source === 'live')) return 'live';
  if (snaps.some((s) => s.source === 'cache')) return 'cache';
  return 'mock';
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function Header({ onSettings }: { onSettings: () => void }) {
  const { market, refresh } = useAppModel();
  const online = useOnline();
  const snaps = Object.values(market.snapshots);
  const stocks = sourceOf(snaps.filter((s) => s.kind === 'stock'));
  const newest = Math.max(0, ...snaps.filter((s) => s.source !== 'mock').map((s) => s.fetchedAt));

  let status = newest > 0 ? `Updated ${relativeTime(newest)}` : 'Demo prices';
  if (newest > 0 && stocks === 'mock') status += ' · stocks demo';
  if (!online) status = 'Offline · showing saved prices';
  else if (market.refreshing) status = 'Checking prices…';

  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-ink-800 bg-ink-900/95 backdrop-blur">
      <div className="mx-auto max-w-lg">
        <div className="flex items-center justify-between gap-2 px-5 pb-1.5 pt-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/icon.svg" alt="" className="h-8 w-8 rounded-[9px]" />
            <div className="min-w-0 leading-tight">
              <h1 className="whitespace-nowrap text-[16px] font-bold tracking-tight text-paper-50">Risk It for the Biscuit</h1>
              <p className={`truncate text-[11.5px] ${online ? 'text-paper-400' : 'text-honey-300'}`}>{status}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => refresh(true)}
              disabled={market.refreshing || !online}
              className="flex h-11 w-11 items-center justify-center rounded-full text-paper-300 active:bg-ink-800 disabled:opacity-50"
              aria-label="Refresh prices"
            >
              <svg viewBox="0 0 24 24" className={`h-[18px] w-[18px] ${market.refreshing ? 'motion-safe:animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M20 12a8 8 0 1 1-2.34-5.66" />
                <path d="M20 4v4h-4" />
              </svg>
            </button>
            <button
              type="button"
              onClick={onSettings}
              className="flex h-11 w-11 items-center justify-center rounded-full text-paper-300 active:bg-ink-800"
              aria-label="Settings and backup"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </svg>
            </button>
          </div>
        </div>
        <MoodBar fng={market.fearGreed} history={market.fearGreedHistory} source={market.fearGreedSource} />
      </div>
    </header>
  );
}
