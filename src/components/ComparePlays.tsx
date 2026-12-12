import { useEffect, useMemo, useState } from 'react';
import { useAppModel } from '../hooks/useAppModel';
import { comparePlays } from '../services/bestPlays';
import type { AssetMeta } from '../types';

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

function PlaySelect({
  value,
  onChange,
  label,
  groups,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  groups: Array<{ label: string; items: AssetMeta[] }>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="field min-h-[48px] appearance-none bg-ink-900 py-2 text-center text-[17px] font-bold"
    >
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map((m) => (
              <option key={m.symbol} value={m.symbol}>
                {m.symbol}
              </option>
            ))}
          </optgroup>
        ))}
    </select>
  );
}

/**
 * Compare two plays: any two names from your pies, your watchlist or the quality list, side by
 * side with a suggested split (same weights as the spare-cash planner's entry tilt).
 */
export function ComparePlays({ onOpen, seed }: { onOpen: (symbol: string) => void; seed: { symbol: string; n: number } | null }) {
  const { candidates, metas, holdBySymbol } = useAppModel();
  const [raw, setRaw] = useState('');
  const amount = Math.floor(Number(raw.replace(/[^0-9.]/g, '')) || 0);
  // Default pair: the two best entries on the list right now.
  const defaults = useMemo(
    () =>
      Object.values(candidates)
        .filter((c) => metas.find((m) => m.symbol === c.symbol)?.inDiscovery || holdBySymbol[c.symbol])
        .sort((a, b) => b.entryStrength - a.entryStrength)
        .map((c) => c.symbol),
    [candidates, metas, holdBySymbol],
  );
  const groups = useMemo(() => {
    const avail = metas.filter((m) => candidates[m.symbol]);
    const bags = avail.filter((m) => holdBySymbol[m.symbol] && holdBySymbol[m.symbol].bag !== 'WATCHLIST');
    const watch = avail.filter((m) => holdBySymbol[m.symbol]?.bag === 'WATCHLIST');
    const list = avail.filter((m) => !holdBySymbol[m.symbol] && m.inDiscovery);
    return [
      { label: 'In my pies', items: bags },
      { label: 'Watchlist', items: watch },
      { label: 'Quality list', items: list },
    ];
  }, [metas, candidates, holdBySymbol]);
  const all = groups.flatMap((g) => g.items);

  const pickDefault = (exclude?: string) =>
    defaults.find((s) => s !== exclude && candidates[s]) ?? all.find((m) => m.symbol !== exclude)?.symbol ?? '';
  const [pickA, setPickA] = useState<string>(seed?.symbol ?? '');
  const [pickB, setPickB] = useState<string>('');
  useEffect(() => {
    if (seed) setPickA(seed.symbol);
  }, [seed?.n]);

  // Derive valid picks every render: data may arrive after mount, and a saved pick may vanish.
  const a = candidates[pickA] ? pickA : pickDefault();
  const b = candidates[pickB] && pickB !== a ? pickB : pickDefault(a);
  // Choosing the other side's play swaps them instead of comparing a play with itself.
  const chooseA = (v: string) => {
    if (v === b) setPickB(a);
    setPickA(v);
  };
  const chooseB = (v: string) => {
    if (v === a) setPickA(b);
    setPickB(v);
  };

  const ca = candidates[a];
  const cb = candidates[b];
  const result = ca && cb && a !== b ? comparePlays(ca, cb) : null;

  return (
    <section id="compare" className="card scroll-mt-40 p-4" aria-label="Compare two plays">
      <h3 className="text-[17px] font-bold text-paper-50">Compare two plays</h3>
      <p className="mt-0.5 text-[13px] text-paper-400">Torn between two? See them side by side, with a suggested split.</p>
      <div className="relative mt-3">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-paper-400">$</span>
        <input
          inputMode="decimal"
          autoComplete="off"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="Amount (optional)"
          className="field pl-8 tabular-nums"
          aria-label="Amount to split between the two, in dollars"
        />
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <PlaySelect value={a} onChange={chooseA} label="First play" groups={groups} />
        <button
          type="button"
          onClick={() => {
            setPickA(b);
            setPickB(a);
          }}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-ink-600 text-paper-300 active:bg-ink-800"
          aria-label="Swap the two plays"
        >
          ⇄
        </button>
        <PlaySelect value={b} onChange={chooseB} label="Second play" groups={groups} />
      </div>

      {(!a || a === b) && <p className="mt-3 text-[13px] text-paper-400">Add a second name to compare.</p>}

      {result && ca && cb && (
        <div className="mt-4 space-y-4">
          <p className="rounded-2xl border border-frost-800 bg-frost-900/40 px-3.5 py-3 text-[14px] leading-snug text-paper-50">{result.verdict}</p>

          <ul className="space-y-1.5" aria-label="Ways to split it">
            {result.options.map((o) => {
              const suggested = result.shareA != null && Math.abs(o.shareA - result.shareA) < 0.001;
              const pctA = Math.round(o.shareA * 100);
              const amtA = amount > 0 ? Math.round(amount * o.shareA) : null;
              const partA = amtA != null ? money(amtA) : `${pctA}%`;
              const partB = amtA != null ? money(amount - amtA) : `${100 - pctA}%`;
              return (
                <li
                  key={o.key}
                  className={`flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border px-3.5 py-2 ${
                    suggested ? 'border-frost-400 bg-frost-900/50' : 'border-ink-600 bg-ink-800/60'
                  }`}
                >
                  <span className={`flex shrink-0 flex-col items-start gap-0.5 text-[13px] font-semibold ${suggested ? 'text-frost-100' : 'text-paper-300'}`}>
                    <span className="whitespace-nowrap">{o.label}</span>
                    {suggested && (
                      <span className="rounded-full bg-frost-200 px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-ink-950">suggested</span>
                    )}
                  </span>
                  {amtA != null && (
                    <span className="flex flex-wrap justify-end gap-x-1 text-right text-[13px] tabular-nums text-paper-100">
                      {o.shareA > 0 && (
                        <span className="whitespace-nowrap">
                          {partA} {ca.symbol}
                        </span>
                      )}
                      {o.shareA > 0 && o.shareA < 1 && <span className="text-paper-500">+</span>}
                      {o.shareA < 1 && (
                        <span className="whitespace-nowrap">
                          {partB} {cb.symbol}
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-paper-400">
                <th className="py-1.5 text-left font-medium"> </th>
                <th className="py-1.5 text-right">
                  <button type="button" onClick={() => onOpen(ca.symbol)} className="font-bold text-paper-50 underline-offset-2 active:underline">
                    {ca.symbol}
                  </button>
                </th>
                <th className="py-1.5 text-right">
                  <button type="button" onClick={() => onOpen(cb.symbol)} className="font-bold text-paper-50 underline-offset-2 active:underline">
                    {cb.symbol}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/70">
              {result.rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2 text-paper-400">{r.label}</td>
                  <td className={`py-2 text-right tabular-nums ${r.better === 'a' ? 'font-semibold text-paper-50' : 'text-paper-300'}`}>
                    {r.better === 'a' && <span className="mr-1 text-frost-300">✓</span>}
                    {r.a}
                  </td>
                  <td className={`py-2 text-right tabular-nums ${r.better === 'b' ? 'font-semibold text-paper-50' : 'text-paper-300'}`}>
                    {r.better === 'b' && <span className="mr-1 text-frost-300">✓</span>}
                    {r.b}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11.5px] leading-snug text-paper-500">
            Deeper discount, a better Buffett fit, a stronger business and a position you’re still building all earn a bigger slice.
            {amount > 0 ? '' : ' Type an amount above to see dollars.'}
          </p>
        </div>
      )}
    </section>
  );
}
