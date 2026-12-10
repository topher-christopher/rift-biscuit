import { BADGE_ORDER, type Badge } from '../types';
import { TIER, TierGlyph } from './BadgePill';

const ZONES: Badge[] = [...BADGE_ORDER].reverse(); // Still Baking → Blue Ribbon, left to right

/**
 * The Doneness Gauge: where today's price sits from Still Baking → Warm → Golden → Blue Ribbon.
 * Four equal zones separated by 2px gaps; the current zone is lit, the marker shows the exact spot.
 */
export function DonenessGauge({
  doneness,
  badge,
  size = 'sm',
}: {
  doneness: number;
  badge: Badge;
  size?: 'sm' | 'lg';
}) {
  const pos = Math.min(0.985, Math.max(0.015, doneness)) * 100;
  const h = size === 'lg' ? 'h-2.5' : 'h-1.5';
  const marker = size === 'lg' ? 'h-4 w-4' : 'h-3 w-3';
  return (
    <div role="img" aria-label={`Doneness gauge: ${TIER[badge].name} (${TIER[badge].sub})`}>
      <div className="relative">
        <div className={`flex ${h} gap-[2px]`}>
          {ZONES.map((z, i) => (
            <span
              key={z}
              className={`flex-1 ${i === 0 ? 'rounded-l-full' : ''} ${i === ZONES.length - 1 ? 'rounded-r-full' : ''}`}
              style={{ backgroundColor: TIER[z].hex, opacity: z === badge ? 0.95 : 0.22 }}
            />
          ))}
        </div>
        <span
          className={`gauge-in absolute top-1/2 ${marker} -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-850 bg-paper-50 shadow`}
          style={{ left: `${pos}%` }}
        />
      </div>
      {size === 'lg' && (
        <div className="mt-2 grid grid-cols-4 text-[11px] font-medium">
          {ZONES.map((z, i) => (
            <span
              key={z}
              className={`flex items-center gap-1 ${i === 0 ? '' : i === 3 ? 'justify-end' : 'justify-center'} ${
                z === badge ? TIER[z].text : 'text-paper-500'
              }`}
            >
              <TierGlyph badge={z} className="h-2.5 w-2.5" />
              {TIER[z].short}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
