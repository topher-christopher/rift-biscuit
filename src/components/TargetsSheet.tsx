import { useEffect, useMemo, useState } from 'react';
import { PIE_LABEL, pieTargetShares, type PortfolioReport } from '../engine/restructureEngine';
import { setGuardrails, setTargets } from '../services/portfolioData';
import type { Guardrails, PieId, Position } from '../types/portfolio';
import { BottomSheet } from './BottomSheet';
import type { PieLevel } from './PieExplorer';

const num = (s: string) => {
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return s.trim() === '' || !Number.isFinite(n) ? null : n;
};

/**
 * Edit targets, M1-style. At the top: how the whole portfolio splits (core · stocks · crypto).
 * Inside a pie: each slice's target — leave one blank for "an equal share of what's left".
 */
export function TargetsSheet({
  open,
  onClose,
  level,
  guardrails,
  positions,
  report,
}: {
  open: boolean;
  onClose: () => void;
  level: PieLevel;
  guardrails: Guardrails;
  positions: Position[];
  report: PortfolioReport;
}) {
  const pie: PieId | null = level === 'stocks' || level === 'crypto' ? level : null;
  const list = useMemo(() => (pie ? positions.filter((p) => p.pie === pie) : []), [positions, pie]);
  const [core, setCore] = useState('');
  const [crypto, setCrypto] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setCore(String(guardrails.coreTargetPct));
    setCrypto(String(guardrails.cryptoTargetPct));
    setDraft(Object.fromEntries(list.map((p) => [p.id, p.targetPct == null ? '' : String(p.targetPct)])));
  }, [open, guardrails, list]);

  const coreN = num(core) ?? 0;
  const cryptoN = num(crypto) ?? 0;
  const stocksN = Math.max(0, 100 - coreN - cryptoN);
  const preview = useMemo(
    () => (pie ? pieTargetShares(list.map((p) => ({ ...p, targetPct: num(draft[p.id] ?? '') })), pie) : {}),
    [pie, list, draft],
  );
  const pinned = list.reduce((s, p) => s + (num(draft[p.id] ?? '') ?? 0), 0);

  function save() {
    if (pie) setTargets(Object.fromEntries(list.map((p) => [p.id, num(draft[p.id] ?? '')])));
    else setGuardrails({ coreTargetPct: coreN, cryptoTargetPct: Math.min(cryptoN, 100 - coreN) });
    onClose();
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Edit targets"
      tall={Boolean(pie)}
      footer={
        <button type="button" onClick={save} className="btn-primary w-full">
          Save targets
        </button>
      }
    >
      <h2 className="pt-1 text-[20px] font-bold text-paper-50">{pie ? `${PIE_LABEL[pie].name} targets` : 'Portfolio targets'}</h2>
      {!pie ? (
        <div className="mt-3 space-y-4">
          <p className="text-[13px] leading-snug text-paper-400">
            How your whole portfolio should split. Calculated risk (stocks + crypto) is everything outside the core. Pie 1 inside is always 45 / 45 / 10.
          </p>
          <Pct label="Core 90/10 (Pie 1)" value={core} onChange={setCore} />
          <Pct label="Crypto (Pie 3)" value={crypto} onChange={setCrypto} />
          <div className="flex items-baseline justify-between rounded-2xl border border-ink-700 bg-ink-900/50 px-4 py-3">
            <span className="text-[14px] text-paper-200">Individual stocks (Pie 2)</span>
            <span className="text-[17px] font-bold tabular-nums text-paper-50">{stocksN}%</span>
          </div>
          {coreN + cryptoN > 100 && <p className="text-[12.5px] text-honey-200">Core + crypto is over 100% — crypto will be trimmed to fit.</p>}
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-[13px] leading-snug text-paper-400">
            Each slice’s share of this pie. Leave a box blank for an equal share of what’s left. Watchlist names keep their target until you buy.
          </p>
          <div className="mt-2 flex items-center justify-between text-[12px] text-paper-500">
            <span>Pinned {Math.round(pinned)}%{pinned > 100 ? ' — over 100%, scaled down' : ''}</span>
            <button type="button" onClick={() => setDraft(Object.fromEntries(list.map((p) => [p.id, ''])))} className="font-semibold text-frost-200">
              Even split
            </button>
          </div>
          <ul className="mt-2 divide-y divide-ink-700/60">
            {list.map((p) => {
              const v = report.views.find((x) => x.p.id === p.id);
              return (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-bold text-paper-50">{p.symbol}</span>
                    <span className="block text-[11.5px] text-paper-500">
                      {p.watch ? 'watchlist' : `now ${Math.round((v?.pieWeight ?? 0) * 100)}%`} · target {Math.round((preview[p.id] ?? 0) * 1000) / 10}%
                    </span>
                  </span>
                  <div className="relative w-24">
                    <input
                      inputMode="decimal"
                      value={draft[p.id] ?? ''}
                      onChange={(e) => setDraft((d) => ({ ...d, [p.id]: e.target.value }))}
                      placeholder="auto"
                      className="field min-h-[42px] py-2 pr-7 text-right tabular-nums"
                      aria-label={`${p.symbol} target percent`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-paper-500">%</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </BottomSheet>
  );
}

function Pct({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-[14px] text-paper-200">{label}</span>
      <div className="relative w-28">
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="field pr-8 text-right tabular-nums" />
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-paper-500">%</span>
      </div>
    </label>
  );
}
