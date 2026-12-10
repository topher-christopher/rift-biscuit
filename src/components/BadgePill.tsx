import type { Badge } from '../types';

interface TierStyle {
  name: string;
  sub: string;
  short: string;
  /** Pill classes */
  pill: string;
  /** Tinted text for discount labels etc. */
  text: string;
  /** Glyph color class */
  glyph: string;
  /** Series color (gauge, mood bar, share cards) — validated set, see tailwind `tier` */
  hex: string;
}

export const TIER: Record<Badge, TierStyle> = {
  BLUE_RIBBON: {
    name: 'Blue Ribbon',
    sub: 'Dream Entry',
    short: 'Blue Ribbon',
    pill: 'border-ribbon-400/60 bg-ribbon-900 text-ribbon-100 ribbon-sheen',
    text: 'text-ribbon-300',
    glyph: 'text-ribbon-300',
    hex: '#8aaef5',
  },
  GOLDEN_BISCUIT: {
    name: 'Golden Biscuit',
    sub: 'Amazing Entry',
    short: 'Golden',
    pill: 'border-sage-500/60 bg-sage-900 text-sage-100',
    text: 'text-sage-300',
    glyph: 'text-frost-300',
    hex: '#7fc49f',
  },
  WARM_BISCUIT: {
    name: 'Warm Biscuit',
    sub: 'DCA Only',
    short: 'Warm',
    pill: 'border-honey-600/50 bg-honey-900 text-honey-200',
    text: 'text-honey-300',
    glyph: 'text-honey-300',
    hex: '#c98446',
  },
  STILL_BAKING: {
    name: 'Still Baking',
    sub: 'Look Elsewhere',
    short: 'Still baking',
    pill: 'border-mist-600/50 bg-mist-900 text-mist-200',
    text: 'text-mist-300',
    glyph: 'text-mist-300',
    hex: '#7c8fa3',
  },
};

export const badgeTextColor = (badge: Badge) => TIER[badge].text;

/** A shape travels with every tier so meaning never relies on color alone: rosette · star · half · ring */
export function TierGlyph({ badge, className = 'h-3 w-3' }: { badge: Badge; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" className={`${className} shrink-0 ${TIER[badge].glyph}`} aria-hidden="true">
      {badge === 'BLUE_RIBBON' && (
        <>
          <path d="M3.9 6.9 2.7 11.6 4.5 10.6 5.6 11.9 6.4 7.6ZM8.1 6.9 9.3 11.6 7.5 10.6 6.4 11.9 5.6 7.6Z" fill="currentColor" opacity=".8" />
          <circle cx="6" cy="4.7" r="4.1" fill="currentColor" />
          <circle cx="6" cy="4.7" r="2.3" fill="none" stroke="#111315" strokeOpacity=".4" strokeWidth=".8" />
        </>
      )}
      {badge === 'GOLDEN_BISCUIT' && <path d="M6 .6 7.4 4.6 11.4 6 7.4 7.4 6 11.4 4.6 7.4.6 6 4.6 4.6Z" fill="currentColor" />}
      {badge === 'WARM_BISCUIT' && (
        <>
          <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6 1.6a4.4 4.4 0 0 0 0 8.8Z" fill="currentColor" />
        </>
      )}
      {badge === 'STILL_BAKING' && <circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" strokeWidth="1.4" />}
    </svg>
  );
}

export function BadgePill({
  badge,
  size = 'sm',
  showSub = false,
  dream = false,
}: {
  badge: Badge;
  size?: 'sm' | 'md';
  showSub?: boolean;
  dream?: boolean;
}) {
  const t = TIER[badge];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold ${t.pill} ${
        size === 'sm' ? 'px-2 py-0.5 text-[11.5px]' : 'px-2.5 py-1 text-[13px]'
      }`}
    >
      <TierGlyph badge={badge} className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {t.name}
      {showSub && <span className="font-normal opacity-75">— {t.sub}</span>}
      {dream && <span className="font-normal opacity-70">· your dream</span>}
    </span>
  );
}
