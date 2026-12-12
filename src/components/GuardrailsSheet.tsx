import { useEffect, useState } from 'react';
import { DEFAULT_GUARDRAILS } from '../engine/restructureEngine';
import { clearSamples, resetToSample, setGuardrails } from '../services/portfolioData';
import type { Guardrails } from '../types/portfolio';
import { BottomSheet } from './BottomSheet';

function NumberField({
  label,
  hint,
  value,
  onChange,
  prefix,
  suffix,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative mt-1">
        {prefix && <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-500">{prefix}</span>}
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`field tabular-nums ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-9' : ''}`}
        />
        {suffix && <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-paper-500">{suffix}</span>}
      </div>
      <span className="mt-1 block text-[11.5px] leading-snug text-paper-500">{hint}</span>
    </label>
  );
}

/** The macro guardrails (configurable), plus sample-data controls. */
export function GuardrailsSheet({ open, onClose, guardrails, hasSample }: { open: boolean; onClose: () => void; guardrails: Guardrails; hasSample: boolean }) {
  const [core, setCore] = useState('');
  const [single, setSingle] = useState('');
  const [alt, setAlt] = useState('');
  const [deposit, setDeposit] = useState('');
  const [band, setBand] = useState('');
  const [fractional, setFractional] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCore(String(guardrails.coreTargetPct));
    setSingle(String(guardrails.singleCapPct));
    setAlt(String(guardrails.altCapPct));
    setDeposit(guardrails.monthlyDeposit ? String(guardrails.monthlyDeposit) : '');
    setBand(String(guardrails.driftBandPct));
    setFractional(guardrails.fractionalStocks);
  }, [open, guardrails]);

  const n = (s: string) => Number(s.replace(/[^0-9.]/g, ''));

  function save() {
    setGuardrails({
      coreTargetPct: n(core),
      singleCapPct: n(single),
      altCapPct: n(alt),
      driftBandPct: n(band),
      fractionalStocks: fractional,
      monthlyDeposit: deposit.trim() ? n(deposit) : null,
    });
    onClose();
  }

  const riskCap = Math.max(0, 100 - (n(core) || 0));

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Guardrails"
      footer={
        <button type="button" onClick={save} className="btn-primary w-full">
          Save guardrails
        </button>
      }
    >
      <h2 className="pt-1 text-[20px] font-bold text-paper-50">Guardrails</h2>
      <p className="mt-1 text-[13px] leading-snug text-paper-400">
        Buffett core + capped calculated risk. Defaults: 75% core, 5% per position, 10% for altcoins together.
      </p>
      <div className="mt-4 space-y-4">
        <NumberField
          label="Core 90/10 target"
          suffix="%"
          value={core}
          onChange={setCore}
          hint={`Calculated-risk cap is the rest: ${riskCap}%. Above it, Core Catch-Up sends every new deposit to the core.`}
        />
        <NumberField label="Single-position cap" suffix="%" value={single} onChange={setSingle} hint="No single stock or altcoin above this share of the whole portfolio. BTC and ETH are exempt." />
        <NumberField label="Altcoin cap" suffix="%" value={alt} onChange={setAlt} hint="All crypto except BTC and ETH, together." />
        <NumberField
          label="Rebalance band"
          suffix="pts"
          value={band}
          onChange={setBand}
          hint="A slice this many percentage points off its target counts as drifted (e.g. SCHG 50% of the core vs 45%)."
        />
        <NumberField label="Monthly deposit (optional)" prefix="$" value={deposit} onChange={setDeposit} hint="Only used to estimate how many months Core Catch-Up will take." />
        <label className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-ink-700 bg-ink-900/50 px-3.5 text-[14px] text-paper-100">
          <input type="checkbox" checked={fractional} onChange={(e) => setFractional(e.target.checked)} className="h-5 w-5 accent-[#cdb976]" />
          <span>
            My taxable broker allows fractional shares
            <span className="block text-[12px] text-paper-400">Off: the spare-cash planner buys whole stock shares and saves toward pricier ones.</span>
          </span>
        </label>
        <button
          type="button"
          className="btn-ghost w-full text-[13px] text-paper-400"
          onClick={() => {
            setCore(String(DEFAULT_GUARDRAILS.coreTargetPct));
            setSingle(String(DEFAULT_GUARDRAILS.singleCapPct));
            setAlt(String(DEFAULT_GUARDRAILS.altCapPct));
          }}
        >
          Restore defaults (75 / 5 / 10)
        </button>
      </div>

      <div className="mt-6 border-t border-ink-700 pt-4">
        <div className="label mb-2">Test data</div>
        {hasSample ? (
          <button
            type="button"
            className="btn-quiet w-full"
            onClick={() => {
              if (window.confirm('Clear the core’s test lots? SCHG, VT, SWPPX and SCHO stay, empty and ready for your real buys.')) {
                clearSamples();
                onClose();
              }
            }}
          >
            Clear the core’s test lots
          </button>
        ) : (
          <button
            type="button"
            className="btn-ghost w-full border border-ink-700 text-[13px] text-paper-400"
            onClick={() => {
              if (window.confirm('Replace ALL your Pies holdings with the starter setup (your tickers, test core)? Export a snapshot first if you want to keep them.')) {
                resetToSample();
                onClose();
              }
            }}
          >
            Start over with the starter setup
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
