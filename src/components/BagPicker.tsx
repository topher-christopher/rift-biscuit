import type { BagSize } from '../types';

export const BAG: Record<BagSize, { label: string; hint: string }> = {
  WATCHLIST: { label: 'Watchlist', hint: 'Watching — own none yet' },
  SMALL_BAG: { label: 'Small bag', hint: 'Own some, still building' },
  FAT_BAG: { label: 'Fat bag', hint: 'At my target size' },
};

const ORDER: BagSize[] = ['WATCHLIST', 'SMALL_BAG', 'FAT_BAG'];

/**
 * "How much do I already have?" — without a single dollar figure.
 * Best plays favour small bags you're building, and skip fat bags unless it's a Blue Ribbon.
 */
export function BagPicker({
  value,
  onChange,
  showHints = false,
  label = 'Your bag',
  compact = false,
}: {
  value: BagSize | null;
  onChange: (b: BagSize) => void;
  showHints?: boolean;
  label?: string;
  compact?: boolean;
}) {
  return (
    <div className={`seg ${compact ? 'flex-1 !p-0.5' : ''}`} role="group" aria-label={label}>
      {ORDER.map((b) => (
        <button
          key={b}
          type="button"
          aria-pressed={value === b}
          onClick={() => onChange(b)}
          className={compact ? '!min-h-[36px] !text-[12px]' : showHints ? '!min-h-[52px] leading-tight' : ''}
        >
          {BAG[b].label}
          {showHints && <span className="mt-0.5 block text-[10.5px] font-normal text-paper-400">{BAG[b].hint}</span>}
        </button>
      ))}
    </div>
  );
}
