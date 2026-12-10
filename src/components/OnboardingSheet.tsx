import { useState } from 'react';
import { DEFAULT_HOLD_SYMBOLS, UNIVERSE } from '../data/universe';
import { completeOnboarding } from '../services/userData';
import { BottomSheet } from './BottomSheet';

/**
 * First launch: "What do you already own?" Everything stays on this phone. Bag sizes
 * (watchlist / small bag / fat bag) can be set on each hold afterwards.
 */
export function OnboardingSheet({ open, onDone }: { open: boolean; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(DEFAULT_HOLD_SYMBOLS));
  const toggle = (s: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  const finish = (symbols: string[]) => {
    completeOnboarding(symbols);
    onDone();
  };

  return (
    <BottomSheet
      open={open}
      onClose={() => finish([...picked])}
      title="Welcome"
      footer={
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={() => finish([])}>
            Skip
          </button>
          <button type="button" className="btn-primary flex-1" onClick={() => finish([...picked])}>
            {picked.size ? `Add ${picked.size} to My Holds` : 'Start with nothing added'}
          </button>
        </div>
      }
    >
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" className="float-slow h-12 w-12 rounded-2xl" />
        <div>
          <h2 className="text-[21px] font-bold leading-tight text-paper-50">Risk It for the Biscuit</h2>
          <p className="text-[13px] text-paper-400">Calm, Buffett-style best plays.</p>
        </div>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed text-paper-200">
        What do you already own? Tap what you hold for the long haul. It stays <span className="text-frost-200">private to
        this phone</span> — no accounts, no balances, ever.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {UNIVERSE.map((m) => {
          const on = picked.has(m.symbol);
          return (
            <button
              key={m.symbol}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(m.symbol)}
              className={`chip min-h-[40px] ${on ? 'border-frost-400 bg-frost-900 text-frost-100' : 'border-ink-600 bg-ink-800 text-paper-300'}`}
            >
              {on && <span aria-hidden="true">✓</span>}
              {m.symbol}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-[12.5px] leading-snug text-paper-500">
        Everything starts as a <span className="text-paper-300">small bag</span>. Later, mark each one Watchlist, Small bag or Fat
        bag so your best plays know where new cash should go. Custom tickers can be added any time.
      </p>
    </BottomSheet>
  );
}
