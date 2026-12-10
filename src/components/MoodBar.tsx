import { useState } from 'react';
import { shortDate } from '../lib/format';
import type { DataSource, FearGreed, FearGreedPoint } from '../types';
import { BottomSheet } from './BottomSheet';

// Mood maps onto biscuit doneness: fear = biscuit weather (best entries), greed = still baking.
export const MOOD_GRADIENT = 'linear-gradient(90deg, #8aaef5 0%, #7fc49f 28%, #c98446 52%, #7c8fa3 78%, #7c8fa3 100%)';

export function moodCopy(v: number): { tag: string; line: string; tone: string } {
  if (v <= 25) return { tag: 'Biscuit weather', line: 'Fear has historically meant better long-term entries.', tone: 'text-ribbon-300' };
  if (v <= 45) return { tag: 'Good baking weather', line: 'Nervous markets tend to put good businesses on sale.', tone: 'text-sage-300' };
  if (v <= 55) return { tag: 'Steady oven', line: 'Neutral mood — stick to the plan.', tone: 'text-paper-200' };
  if (v < 75) return { tag: 'Getting warm', line: 'Optimism is rising — be choosy with new cash.', tone: 'text-honey-300' };
  return { tag: 'Still baking', line: 'Everyone’s hungry — let prices come to you.', tone: 'text-mist-300' };
}

function Marker({ value }: { value: number }) {
  return (
    <span
      className="mood-pulse absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-900 bg-paper-50 text-frost-200"
      style={{ left: `${Math.min(98, Math.max(2, value))}%` }}
    />
  );
}

/** Slim, always-visible market-mood bar under the header. Tap for the why. */
export function MoodBar({ fng, history, source }: { fng: FearGreed | null; history: FearGreedPoint[]; source: DataSource }) {
  const [open, setOpen] = useState(false);
  if (!fng) return null;
  const copy = moodCopy(fng.value);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full px-5 pb-3 pt-1 text-left"
        aria-label={`Market mood: ${fng.label}, ${fng.value} out of 100. ${copy.line} Tap for details.`}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[13px] font-semibold text-paper-50">
            {fng.label} <span className="tabular-nums">· {fng.value}</span>
          </span>
          <span className={`truncate text-[12px] font-semibold ${copy.tone}`}>{copy.tag}</span>
        </div>
        <div className="relative mt-1.5 h-2 rounded-full" style={{ background: MOOD_GRADIENT, opacity: 0.85 }}>
          <Marker value={fng.value} />
        </div>
        <div className="mt-1 flex justify-between text-[10.5px] text-paper-500">
          <span>Fear = better entries</span>
          <span>{source === 'mock' ? 'demo mood' : 'crypto Fear & Greed'}</span>
          <span>Greed = patience</span>
        </div>
      </button>
      <MoodSheet open={open} onClose={() => setOpen(false)} fng={fng} history={history} />
    </>
  );
}

function MoodHistory({ history }: { history: FearGreedPoint[] }) {
  const pts = history.slice(-45);
  if (pts.length < 2) return null;
  const W = 320;
  const H = 96;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - (v / 100) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const avg = Math.round(pts.reduce((s, p) => s + p.value, 0) / pts.length);
  return (
    <figure>
      <div className="relative overflow-hidden rounded-2xl border border-ink-700">
        <div className="absolute inset-0" style={{ background: 'linear-gradient(0deg, #8aaef5 0%, #7fc49f 28%, #c98446 52%, #7c8fa3 78%)', opacity: 0.12 }} />
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="relative block h-24 w-full" role="img" aria-label={`Fear and Greed over the last ${pts.length} days, average ${avg}`}>
          <line x1={0} x2={W} y1={y(25)} y2={y(25)} stroke="#8aaef5" strokeOpacity={0.35} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={W} y1={y(75)} y2={y(75)} stroke="#7c8fa3" strokeOpacity={0.35} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <path d={d} fill="none" stroke="#dfe4e1" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <figcaption className="mt-1.5 flex justify-between text-[11.5px] text-paper-500">
        <span>{shortDate(pts[0].t)}</span>
        <span>
          {pts.length}-day average <span className="font-semibold text-paper-200">{avg}</span> · dashed lines = 25 / 75
        </span>
        <span>today</span>
      </figcaption>
    </figure>
  );
}

function MoodSheet({ open, onClose, fng, history }: { open: boolean; onClose: () => void; fng: FearGreed; history: FearGreedPoint[] }) {
  const copy = moodCopy(fng.value);
  return (
    <BottomSheet open={open} onClose={onClose} title="Market mood">
      <h2 className="text-xl font-bold text-paper-50">Market mood · {fng.value}</h2>
      <p className={`mt-0.5 text-[14px] font-semibold ${copy.tone}`}>
        {fng.label} — {copy.tag.toLowerCase()}
      </p>
      <div className="relative mt-4 h-2.5 rounded-full" style={{ background: MOOD_GRADIENT }}>
        <Marker value={fng.value} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-paper-500">
        <span>0 · Extreme fear</span>
        <span>50</span>
        <span>Extreme greed · 100</span>
      </div>

      <div className="mt-5">
        <MoodHistory history={history} />
      </div>

      <div className="mt-5 space-y-3 text-[14px] leading-relaxed text-paper-200">
        <p>
          Buffett’s rule of thumb: be <em>“greedy when others are fearful.”</em> When the crowd is scared, proven businesses
          and networks often go on sale — that’s biscuit weather for a patient buyer.
        </p>
        <p>
          The engine listens too: in <span className="text-ribbon-300">Extreme Fear (≤ 25)</span> crypto tiers need a 5-point
          smaller discount; in <span className="text-mist-200">Extreme Greed (≥ 75)</span> they need 5 points more. Stocks are
          judged on their own numbers.
        </p>
        <p className="text-[12.5px] text-paper-400">
          Source: the free Crypto Fear &amp; Greed Index from alternative.me (volatility, momentum, social and search
          signals). There’s no free stock-market equivalent, so it doubles as a general mood proxy. Mood is context, not a
          buy signal.
        </p>
      </div>
    </BottomSheet>
  );
}
