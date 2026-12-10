import { BADGE_ORDER, type Badge, type Evaluation } from '../types';
import { discountText } from './AssetCard';
import { TIER, TierGlyph } from './BadgePill';

function Steam() {
  return (
    <svg viewBox="0 0 60 28" className="steam pointer-events-none absolute -top-1 right-6 h-9 w-[70px]" aria-hidden="true">
      <path d="M14 26c-4-5 4-8 0-13s3-8 0-12" fill="none" stroke="#dfe4e1" strokeOpacity=".18" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M30 26c-4-5 4-8 0-13s3-8 0-12" fill="none" stroke="#dfe4e1" strokeOpacity=".14" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M46 26c-4-5 4-8 0-13s3-8 0-12" fill="none" stroke="#dfe4e1" strokeOpacity=".18" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * "What's on sale?" in one glance, before any scrolling: how many biscuits are warm, the tier
 * mix of the whole curated list, and the best few entries as tappable tiles.
 */
export function TrayHero({
  evaluations,
  heldCount,
  onOpen,
}: {
  evaluations: Evaluation[];
  heldCount: number;
  onOpen: (symbol: string) => void;
}) {
  const counts = Object.fromEntries(BADGE_ORDER.map((b) => [b, 0])) as Record<Badge, number>;
  for (const ev of evaluations) counts[ev.badge] += 1;
  const total = evaluations.length || 1;
  const warm = evaluations.length - counts.STILL_BAKING;
  const best = evaluations.filter((e) => e.badge !== 'STILL_BAKING').slice(0, 4);
  const lit = BADGE_ORDER.filter((b) => counts[b] > 0);

  return (
    <section className="card relative overflow-hidden p-4" aria-label="On the tray right now">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: 'radial-gradient(120% 80% at 90% -10%, rgba(225,209,151,.10), transparent 60%)' }}
      />
      <Steam />
      <div className="relative">
        <div className="flex items-end gap-3">
          <span className="text-[44px] font-bold leading-none tabular-nums text-paper-50">{warm}</span>
          <div className="pb-1 leading-tight">
            <div className="text-[15px] font-semibold text-paper-50">{warm === 1 ? 'biscuit on the tray' : 'biscuits on the tray'}</div>
            <div className="text-[12.5px] text-paper-400">
              of {evaluations.length} names on the quality list
              {heldCount > 0 ? ` · ${heldCount} yours` : ''}
            </div>
          </div>
        </div>

        <div className="mt-4 flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={lit.map((b) => `${counts[b]} ${TIER[b].name}`).join(', ')}>
          {lit.map((b) => (
            <span
              key={b}
              className="h-full"
              style={{ width: `${(counts[b] / total) * 100}%`, backgroundColor: TIER[b].hex, opacity: b === 'STILL_BAKING' ? 0.35 : 0.9 }}
            />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-2 gap-y-1 text-[11.5px]">
          {BADGE_ORDER.map((b) => (
            <div key={b} className={`flex items-center gap-1 whitespace-nowrap ${counts[b] ? 'text-paper-200' : 'text-paper-500'}`}>
              <TierGlyph badge={b} className="h-2.5 w-2.5" />
              <span className="font-semibold tabular-nums">{counts[b]}</span>
              <span>{TIER[b].short}</span>
            </div>
          ))}
        </div>

        {best.length > 0 && (
          <>
            <div className="label mt-4">Best on the tray</div>
            <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-0.5">
              {best.map((ev) => (
                <button
                  key={ev.symbol}
                  type="button"
                  onClick={() => onOpen(ev.symbol)}
                  className="min-w-[104px] shrink-0 rounded-2xl border border-ink-700 bg-ink-800/80 px-3 py-2.5 text-left active:bg-ink-750"
                >
                  <div className="flex items-center gap-1.5">
                    <TierGlyph badge={ev.badge} className="h-3 w-3" />
                    <span className="text-[15px] font-bold text-paper-50">{ev.symbol}</span>
                  </div>
                  <div className={`mt-0.5 whitespace-nowrap text-[11.5px] font-medium ${TIER[ev.badge].text}`}>{discountText(ev)}</div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
