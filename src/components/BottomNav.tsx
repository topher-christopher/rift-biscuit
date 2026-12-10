export type Tab = 'invest' | 'tray' | 'holds';

const svg = { viewBox: '0 0 24 24', className: 'h-6 w-6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const TABS: Array<{ key: Tab; label: string; icon: JSX.Element }> = [
  {
    key: 'invest',
    label: 'Invest',
    icon: (
      // a target: today's best play
      <svg {...svg}>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="4.5" />
        <circle cx="12" cy="12" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    key: 'tray',
    label: 'Warming Tray',
    icon: (
      // a baking tray with three biscuits and a wisp of steam
      <svg {...svg}>
        <path d="M2.5 16h19l-1.6 3.5H4.1z" />
        <circle cx="7" cy="12.6" r="2.2" />
        <circle cx="12" cy="12.6" r="2.2" />
        <circle cx="17" cy="12.6" r="2.2" />
        <path d="M12 8.2c-.9-1 .9-1.8 0-2.9s.9-1.8 0-2.8" />
      </svg>
    ),
  },
  {
    key: 'holds',
    label: 'My Holds',
    icon: (
      // a bag — watchlist, small bag, fat bag
      <svg {...svg}>
        <path d="M5.5 8.5h13l-1 11.5h-11z" />
        <path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" />
      </svg>
    ),
  },
];

export function BottomNav({ tab, onChange, holdsCount }: { tab: Tab; onChange: (t: Tab) => void; holdsCount?: number }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-ink-800 bg-ink-900/95 backdrop-blur" aria-label="Main">
      <div className="mx-auto grid max-w-lg grid-cols-3">
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onChange(t.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-[64px] flex-col items-center justify-center gap-1 text-[11.5px] font-semibold ${
                active ? 'text-frost-200' : 'text-paper-400'
              }`}
            >
              {t.icon}
              {t.label}
              {t.key === 'holds' && holdsCount ? (
                <span className="absolute right-[calc(50%-26px)] top-2 min-w-[18px] rounded-full bg-frost-200 px-1 text-[10px] font-bold leading-[18px] text-ink-950">
                  {holdsCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
