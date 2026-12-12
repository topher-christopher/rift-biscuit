export type Tab = 'pies' | 'tray';

const svg = { viewBox: '0 0 24 24', className: 'h-6 w-6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const TABS: Array<{ key: Tab; label: string; icon: JSX.Element }> = [
  {
    key: 'pies',
    label: 'Pies',
    icon: (
      // a pie with one slice pulled out: restructuring by weight
      <svg {...svg}>
        <path d="M11 4.5a7.5 7.5 0 1 0 7.5 7.5H11z" />
        <path d="M14 2.8a7.2 7.2 0 0 1 6.2 6.2H14z" />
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
];

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-ink-800 bg-ink-900/95 backdrop-blur" aria-label="Main">
      <div className="mx-auto grid max-w-lg grid-cols-2">
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onChange(t.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-[64px] flex-col items-center justify-center gap-1 whitespace-nowrap text-[11px] font-semibold ${
                active ? 'text-frost-200' : 'text-paper-400'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
