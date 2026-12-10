import { BUFFETT, FIT_LABEL, MOAT_LABEL, MOAT_MEANING, SOURCE_LABEL } from '../services/buffett';
import type { BuffettFit, Evidence, FitVerdict, Moat, MoatCheckResult } from '../types';

const TONE: Record<Evidence['tone'], { glyph: string; ring: string; sr: string }> = {
  for: { glyph: '+', ring: 'border-sage-500 text-sage-200 bg-sage-900', sr: 'For' },
  against: { glyph: '−', ring: 'border-mist-500 text-mist-200 bg-mist-900', sr: 'Against' },
  mixed: { glyph: '±', ring: 'border-honey-600 text-honey-200 bg-honey-900', sr: 'Mixed' },
};

/** One fact per line, tagged for / against / mixed with a shape and a word, never colour alone. */
export function EvidenceList({ items }: { items: Evidence[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((e) => (
        <li key={e.label} className="flex gap-2.5">
          <span
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[13px] font-bold leading-none ${TONE[e.tone].ring}`}
            aria-hidden="true"
          >
            {TONE[e.tone].glyph}
          </span>
          <p className="text-[13.5px] leading-snug text-paper-200">
            <span className="sr-only">{TONE[e.tone].sr}: </span>
            <span className="font-semibold text-paper-50">{e.label}</span> — {e.text}
          </p>
        </li>
      ))}
    </ul>
  );
}

const FIT_STYLE: Record<FitVerdict, { box: string; chip: string; glyph: string }> = {
  FITS: { box: 'border-sage-700 bg-sage-900/40', chip: 'border-sage-500 bg-sage-900 text-sage-100', glyph: '✓' },
  TOSS_UP: { box: 'border-honey-800 bg-honey-900/40', chip: 'border-honey-600 bg-honey-900 text-honey-100', glyph: '≈' },
  OUTSIDE: { box: 'border-mist-700 bg-mist-900/40', chip: 'border-mist-500 bg-mist-900 text-mist-100', glyph: '○' },
};

export function FitChip({ verdict, className = '' }: { verdict: FitVerdict; className?: string }) {
  const s = FIT_STYLE[verdict];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${s.chip} ${className}`}>
      <span aria-hidden="true">{s.glyph}</span>
      {FIT_LABEL[verdict]}
    </span>
  );
}

/** "Does this match my strategy?" — computed, with the case for and against laid out. */
export function BuffettFitCard({ fit }: { fit: BuffettFit }) {
  const fors = fit.evidence.filter((e) => e.tone === 'for');
  const rest = fit.evidence.filter((e) => e.tone !== 'for');
  return (
    <section className={`rounded-3xl border p-4 ${FIT_STYLE[fit.verdict].box}`} aria-label="Buffett fit">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-paper-50">Buffett fit</h3>
        <FitChip verdict={fit.verdict} />
      </div>
      <p className="mt-1.5 text-[14px] leading-snug text-paper-100">{fit.summary}</p>

      {fors.length > 0 && (
        <>
          <div className="label mt-3.5 mb-2">The case for · {fors.length}</div>
          <EvidenceList items={fors} />
        </>
      )}
      {rest.length > 0 && (
        <>
          <div className="label mt-3.5 mb-2">The case against · {rest.length}</div>
          <EvidenceList items={rest} />
        </>
      )}
      <p className="mt-3 text-[11.5px] leading-snug text-paper-500">
        Computed from the data, not a setting. Fits = passes most tests with at most one strike; Outside = three or more strikes.
        The call is yours — these are the facts to make it with.
      </p>
    </section>
  );
}

const MOATS: Moat[] = ['NARROW', 'WIDE', 'FORTRESS'];

/** Score bar with the real thresholds marked, so a borderline call is visibly borderline. */
function MoatMeter({ score, verdict }: { score: number; verdict: Moat }) {
  const zones: Array<{ moat: Moat; from: number; to: number }> = [
    { moat: 'NARROW', from: 0, to: BUFFETT.wideAt },
    { moat: 'WIDE', from: BUFFETT.wideAt, to: BUFFETT.fortressAt },
    { moat: 'FORTRESS', from: BUFFETT.fortressAt, to: 1 },
  ];
  return (
    <div className="mt-3" role="img" aria-label={`Moat score ${Math.round(score * 100)} out of 100: ${MOAT_LABEL[verdict]}`}>
      <div className="relative">
        <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full">
          {zones.map((z) => (
            <span
              key={z.moat}
              className={`h-full ${z.moat === verdict ? 'bg-sage-400' : 'bg-ink-600'}`}
              style={{ width: `${(z.to - z.from) * 100}%` }}
            />
          ))}
        </div>
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-900 bg-paper-50 shadow"
          style={{ left: `${Math.min(98, Math.max(2, score * 100))}%` }}
        />
      </div>
      <div className="mt-1.5 flex text-[11px]">
        {zones.map((z) => (
          <span
            key={z.moat}
            className={`text-center ${z.moat === verdict ? 'font-semibold text-paper-100' : 'text-paper-500'}`}
            style={{ width: `${(z.to - z.from) * 100}%` }}
          >
            {MOAT_LABEL[z.moat]}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The Buffett Moat Check: a data-driven verdict (Fortress / Wide / Narrow), whether the call is
 * clear or borderline, the evidence behind it, and what each level means in Buffett's terms.
 */
export function BuffettMoatCheck({ check, thesis }: { check: MoatCheckResult; thesis: string[] }) {
  const clarity =
    check.clarity === 'clear'
      ? { text: 'Clear call', cls: 'border-sage-600 text-sage-200' }
      : check.clarity === 'borderline'
        ? { text: `Borderline · could be ${MOAT_LABEL[check.leaning!]}`, cls: 'border-honey-600 text-honey-200' }
        : { text: 'Judgment call · no financials', cls: 'border-mist-500 text-mist-200' };

  return (
    <section className="rounded-3xl border border-ink-700 p-4" aria-label="Buffett Moat Check">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-paper-50">Buffett Moat Check</h3>
        <span className={`rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${clarity.cls}`}>{clarity.text}</span>
      </div>

      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-[24px] font-bold text-paper-50">{MOAT_LABEL[check.verdict]}</span>
        <span className="text-[13px] text-paper-400">{MOAT_MEANING[check.verdict].short}</span>
      </div>
      <p className="mt-1 text-[13.5px] leading-snug text-paper-200">{check.summary}</p>

      {check.score != null && (
        <>
          <MoatMeter score={check.score} verdict={check.verdict} />
          <p className="mt-1 text-[11.5px] leading-snug text-paper-500">
            Score {Math.round(check.score * 100)} · Wide from {Math.round(BUFFETT.wideAt * 100)}, Fortress from {Math.round(BUFFETT.fortressAt * 100)}
            {check.clarity === 'borderline' && ' · this close to a line, the long-run curated read decides'}
          </p>
        </>
      )}

      <div className="label mt-4 mb-2">The evidence</div>
      <EvidenceList items={check.evidence} />

      {thesis.length > 0 && (
        <>
          <div className="label mt-4 mb-2">Why the castle stands</div>
          <ul className="space-y-1.5">
            {thesis.slice(0, 3).map((b) => (
              <li key={b} className="flex gap-2.5 text-[13.5px] leading-snug text-paper-200">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-frost-300" aria-hidden="true" />
                {b}
              </li>
            ))}
          </ul>
        </>
      )}

      <details className="group mt-4 rounded-2xl border border-ink-700 bg-ink-850">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3.5 text-[13px] font-semibold text-paper-200">
          What Fortress, Wide and Narrow mean
          <span className="text-paper-400 transition-transform group-open:rotate-180" aria-hidden="true">
            ⌄
          </span>
        </summary>
        <div className="space-y-3 px-3.5 pb-3.5">
          <p className="text-[12.5px] leading-snug text-paper-400">
            Buffett calls a great business an “economic castle” protected by a moat. The question isn’t whether it’s good today — it’s how
            long rivals will be kept out.
          </p>
          {[...MOATS].reverse().map((m) => (
            <div key={m}>
              <div className={`text-[13px] font-semibold ${m === check.verdict ? 'text-paper-50' : 'text-paper-200'}`}>
                {MOAT_LABEL[m]} {m === check.verdict && <span className="font-normal text-paper-400">· this one</span>}
              </div>
              <p className="mt-0.5 text-[12.5px] leading-snug text-paper-400">{MOAT_MEANING[m].long}</p>
            </div>
          ))}
          <div>
            <div className="text-[13px] font-semibold text-paper-200">Where moats come from</div>
            <ul className="mt-1 space-y-0.5 text-[12.5px] leading-snug text-paper-400">
              {Object.entries(SOURCE_LABEL).map(([k, v]) => (
                <li key={k}>· {v}</li>
              ))}
            </ul>
          </div>
          <p className="text-[11.5px] leading-snug text-paper-500">
            Scored from 10 years of pricing power (gross margin), returns on equity, margin trend, track record and the source of the
            edge. Fortress ≥ {Math.round(BUFFETT.fortressAt * 100)}, Wide ≥ {Math.round(BUFFETT.wideAt * 100)}; within{' '}
            {Math.round(BUFFETT.borderline * 100)} points of a line counts as borderline.
          </p>
        </div>
      </details>
    </section>
  );
}
