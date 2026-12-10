import { useEffect, useRef, useState } from 'react';
import { secureBiscuit, undoSecure } from '../services/userData';

const CRUMBS = [
  [-34, -26],
  [-18, -38],
  [4, -42],
  [24, -34],
  [38, -18],
  [-40, -6],
  [30, 4],
  [-12, -30],
];

/**
 * "Secured the Biscuit" — logs WHEN you added (never how much), with a small golden-crumb
 * burst and a 6-second Undo.
 */
export function SecureButton({ symbol, onSecure, onUndo }: { symbol: string; onSecure?: () => void; onUndo?: () => void }) {
  const [justId, setJustId] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  // Captured at tap time: the parent may re-render with different callbacks (e.g. Watchlist → Small bag).
  const undoExtra = useRef<(() => void) | undefined>();
  useEffect(() => () => clearTimeout(timer.current), []);

  if (justId) {
    return (
      <button
        type="button"
        onClick={() => {
          undoSecure(justId);
          undoExtra.current?.();
          setJustId(null);
          clearTimeout(timer.current);
        }}
        className="relative chip min-h-[44px] shrink-0 border-frost-500/60 bg-frost-900 px-4 text-frost-100"
        aria-label={`Secured ${symbol}. Tap to undo`}
      >
        {burst > 0 && (
          <span key={burst} className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden="true">
            {CRUMBS.map(([dx, dy], i) => (
              <span
                key={i}
                className="crumb absolute block h-1.5 w-1.5 rounded-[1px] opacity-0"
                style={{
                  background: i % 3 === 0 ? '#d7e9ec' : '#e1d197',
                  ['--dx' as string]: `${dx}px`,
                  ['--dy' as string]: `${dy}px`,
                  animationDelay: `${i * 18}ms`,
                }}
              />
            ))}
          </span>
        )}
        ✓ Secured · Undo
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        const log = secureBiscuit(symbol);
        undoExtra.current = onUndo;
        onSecure?.();
        setJustId(log.id);
        setBurst((b) => b + 1);
        navigator.vibrate?.(8);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setJustId(null), 6000);
      }}
      className="chip min-h-[44px] shrink-0 border-frost-500/50 bg-ink-800 px-4 font-semibold text-frost-200 active:scale-95"
      aria-label={`Secured the Biscuit: log that you added to ${symbol} today`}
    >
      <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
        <path d="M6 .8 10.6 6 6 11.2 1.4 6Z" fill="currentColor" />
      </svg>
      Secured the Biscuit
    </button>
  );
}
