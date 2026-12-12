import { useEffect, useMemo, useState } from 'react';
import { defaultsFor } from '../data/portfolioSeed';
import { cleanSymbol, fitRole, parseImport, positiveNumber, type ParsedRows } from '../engine/portfolioImport';
import { ACCOUNT_LABEL, BUCKET_LABEL, PIE_LABEL, ROLE_LABEL } from '../engine/restructureEngine';
import { formatPrice, formatQty, isoDate, uid } from '../lib/format';
import { importRows, removePosition, savePosition } from '../services/portfolioData';
import type { Account, CoreBucket, PieId, Position, RoleTag } from '../types/portfolio';
import { CORE_BUCKETS, CRYPTO_ROLES, PIE_ORDER, STOCK_ROLES } from '../types/portfolio';
import { BottomSheet } from './BottomSheet';

interface LotDraft {
  id: string;
  date: string;
  shares: string;
  price: string;
  side: 'BUY' | 'SELL';
}

const ACCOUNTS: Account[] = ['TAXABLE', 'ROTH', 'CRYPTO'];
const rolesFor = (pie: PieId): RoleTag[] => (pie === 'core' ? ['CORE_INDEX'] : pie === 'stocks' ? STOCK_ROLES : CRYPTO_ROLES);
const blankLot = (): LotDraft => ({ id: uid(), date: isoDate(new Date()), shares: '', price: '', side: 'BUY' });

const EXAMPLE = `symbol,shares,price,date,pie,role
ADBE,2,380,2025-09-15,stocks,turnaround
MANA,400,0.95,2024-03-11,crypto,knife
AIOZ,1500,0.62,2024-11-20,crypto,knife
AVAX,6,38.5,2025-02-03,crypto,knife`;

/**
 * Add one holding (with as many lots as you like), edit an existing one, or paste many rows at
 * once as CSV / JSON. Everything recalculates the pies and banners as soon as it's saved.
 */
export function ImportHoldingsModal({
  open,
  onClose,
  editing,
  defaultPie,
  initialSymbol = null,
}: {
  open: boolean;
  onClose: () => void;
  editing: Position | null;
  defaultPie: PieId;
  /** Pre-fill the ticker for a new holding */
  initialSymbol?: string | null;
}) {
  const [mode, setMode] = useState<'one' | 'paste'>('one');
  useEffect(() => {
    if (open) setMode('one');
  }, [open]);

  return (
    <BottomSheet open={open} onClose={onClose} title={editing ? `Edit ${editing.symbol}` : 'Add holdings'} tall>
      <div className="pt-1">
        <h2 className="text-[20px] font-bold text-paper-50">{editing ? `Edit ${editing.symbol}` : 'Add / bulk import'}</h2>
        {!editing && (
          <div className="seg mt-3" role="group" aria-label="How to add">
            <button type="button" aria-pressed={mode === 'one'} onClick={() => setMode('one')}>
              One holding
            </button>
            <button type="button" aria-pressed={mode === 'paste'} onClick={() => setMode('paste')}>
              Paste CSV / JSON
            </button>
          </div>
        )}
        {mode === 'one' || editing ? (
          <OneHolding key={editing?.id ?? `new-${open}-${initialSymbol ?? ''}`} editing={editing} defaultPie={defaultPie} initialSymbol={initialSymbol} onDone={onClose} />
        ) : (
          <PasteRows onDone={onClose} />
        )}
      </div>
    </BottomSheet>
  );
}

function OneHolding({
  editing,
  defaultPie,
  initialSymbol,
  onDone,
}: {
  editing: Position | null;
  defaultPie: PieId;
  initialSymbol: string | null;
  onDone: () => void;
}) {
  const initialLots: LotDraft[] = editing?.tranches.length
    ? editing.tranches.map((t) => ({ id: t.id, date: t.date, shares: String(t.shares), price: t.price == null ? '' : String(t.price), side: t.side }))
    : [blankLot()];
  const seedDefaults = initialSymbol && !editing ? defaultsFor(initialSymbol) : null;
  const [symbol, setSymbol] = useState(editing?.symbol ?? initialSymbol ?? '');
  const [pie, setPie] = useState<PieId>(editing?.pie ?? seedDefaults?.pie ?? defaultPie);
  const [pieTouched, setPieTouched] = useState(Boolean(editing));
  const start = editing ?? seedDefaults ?? { ...defaultsFor('', defaultPie) };
  const [account, setAccount] = useState<Account>(start.account);
  const [role, setRole] = useState<RoleTag>(start.role);
  const [bucket, setBucket] = useState<CoreBucket>(start.coreBucket ?? 'GROWTH');
  const [lots, setLots] = useState<LotDraft[]>(initialLots);
  const [planned, setPlanned] = useState(editing?.plannedTranches ?? 3);
  const [target, setTarget] = useState(editing?.targetAmount ? String(editing.targetAmount) : '');
  const [manual, setManual] = useState(editing?.manualPrice ? String(editing.manualPrice) : '');
  const [cgId, setCgId] = useState(editing?.coingeckoId ?? seedDefaults?.coingeckoId ?? '');
  const [watch, setWatch] = useState(Boolean(editing?.watch));
  const [slice, setSlice] = useState(editing?.targetPct != null ? String(editing.targetPct) : '');
  const [estimate, setEstimate] = useState(editing?.valueEstimate ? String(editing.valueEstimate) : '');
  const [error, setError] = useState<string | null>(null);

  // A new ticker picks sensible defaults (pie, account, role) until you choose your own.
  function onSymbol(raw: string) {
    const s = raw.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
    setSymbol(s);
    if (editing) return;
    const d = defaultsFor(s, pieTouched ? pie : null);
    if (!pieTouched) setPie(d.pie);
    setAccount(d.account);
    setRole(d.role);
    setBucket(d.coreBucket ?? 'GROWTH');
    setCgId(d.coingeckoId ?? '');
  }

  function onPie(next: PieId) {
    setPie(next);
    setPieTouched(true);
    const d = defaultsFor(symbol, next);
    setAccount(d.account);
    setRole(fitRole(role, next));
    setBucket(d.coreBucket ?? 'GROWTH');
  }

  const setLot = (id: string, patch: Partial<LotDraft>) => setLots((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  function save() {
    const sym = cleanSymbol(symbol);
    if (!sym) return setError('Add a ticker.');
    const tranches = watch
      ? []
      : lots
          .map((l) => ({ id: l.id, date: l.date, shares: positiveNumber(l.shares), price: positiveNumber(l.price), side: l.side }))
          .filter((l) => l.shares || l.price);
    if (tranches.some((t) => !t.shares)) return setError('Every lot needs a positive share or coin count.');
    if (tranches.some((t) => t.side === 'SELL' && !t.price)) return setError('A sell lot needs the price you sold at.');
    const clean = tranches.map((t) => ({ ...t, shares: t.shares!, price: t.price ?? null }));
    const slicePct = slice.trim() === '' ? null : Number(slice.replace(/[^0-9.]/g, ''));
    const sameLots = editing && JSON.stringify(editing.tranches) === JSON.stringify(clean);
    const d = defaultsFor(sym, pie);
    savePosition({
      id: editing?.id ?? uid(),
      symbol: sym,
      name: editing && editing.symbol === sym ? editing.name : d.name,
      pie,
      account,
      role: fitRole(role, pie),
      coreBucket: pie === 'core' ? bucket : null,
      coingeckoId: pie === 'crypto' ? cgId.trim() || null : null,
      tranches: clean,
      plannedTranches: planned,
      watch: pie !== 'core' && watch,
      targetPct: pie === 'core' || slicePct == null || !Number.isFinite(slicePct) ? null : Math.min(100, slicePct),
      valueEstimate: !watch && !clean.length ? positiveNumber(estimate) : null,
      targetAmount: positiveNumber(target),
      manualPrice: positiveNumber(manual),
      gtcPlaced: editing?.gtcPlaced ?? [],
      conviction: editing?.conviction,
      sample: Boolean(editing?.sample && sameLots),
      samplePrice: editing?.sample && sameLots ? editing.samplePrice ?? null : null,
      addedAt: editing?.addedAt ?? new Date().toISOString(),
    });
    onDone();
  }

  return (
    <div className="mt-4 space-y-4 pb-4">
      {editing?.sample && (
        <div className="rounded-2xl border border-dashed border-paper-500 px-3.5 py-2.5 text-[12.5px] leading-snug text-paper-300">
          These are sample lots.{' '}
          <button type="button" className="font-semibold text-frost-200 underline-offset-2 active:underline" onClick={() => setLots([blankLot()])}>
            Remove them
          </button>{' '}
          and enter your real ones.
        </div>
      )}

      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="block">
          <span className="label">Ticker</span>
          <input
            value={symbol}
            onChange={(e) => onSymbol(e.target.value)}
            placeholder="e.g. INTU or RENDER"
            autoCapitalize="characters"
            autoComplete="off"
            className="field mt-1 text-[17px] font-bold uppercase placeholder:font-medium placeholder:normal-case"
          />
        </label>
      </div>

      <div>
        <span className="label">Pie</span>
        <div className="seg mt-1" role="group" aria-label="Pie">
          {PIE_ORDER.map((p) => (
            <button key={p} type="button" aria-pressed={pie === p} onClick={() => onPie(p)}>
              {PIE_LABEL[p].short}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Account</span>
        <div className="seg mt-1" role="group" aria-label="Account">
          {ACCOUNTS.map((a) => (
            <button key={a} type="button" aria-pressed={account === a} onClick={() => setAccount(a)}>
              {ACCOUNT_LABEL[a]}
            </button>
          ))}
        </div>
      </div>

      {pie === 'core' ? (
        <label className="block">
          <span className="label">Core bucket</span>
          <select value={bucket} onChange={(e) => setBucket(e.target.value as CoreBucket)} className="field mt-1">
            {CORE_BUCKETS.map((b) => (
              <option key={b} value={b}>
                {BUCKET_LABEL[b].name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="block">
          <span className="label">Role</span>
          <select value={fitRole(role, pie)} onChange={(e) => setRole(e.target.value as RoleTag)} className="field mt-1">
            {rolesFor(pie).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
      )}

      {pie !== 'core' && (
        <label className="flex min-h-[48px] items-center gap-3 rounded-2xl border border-ink-700 bg-ink-900/50 px-3.5 text-[14px] text-paper-100">
          <input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} className="h-5 w-5 accent-[#cdb976]" />
          <span>
            I don’t own it yet — <span className="font-semibold">watchlist</span>
            <span className="block text-[12px] text-paper-400">Tracked for a good entry, and eligible for spare cash.</span>
          </span>
        </label>
      )}

      {pie !== 'core' && (
        <label className="block">
          <span className="label">Target in this pie (optional)</span>
          <div className="relative mt-1">
            <input inputMode="decimal" value={slice} onChange={(e) => setSlice(e.target.value)} placeholder="auto — an equal share" className="field pr-9 tabular-nums" />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-paper-500">%</span>
          </div>
        </label>
      )}

      {!watch && (
      <div>
        <div className="flex items-baseline justify-between">
          <span className="label">Lots (tranches)</span>
          <span className="text-[11.5px] text-paper-500">cost optional · blended for you</span>
        </div>
        <ul className="mt-1.5 space-y-2">
          {lots.map((l) => (
            <li key={l.id} className="rounded-2xl border border-ink-700 bg-ink-900/50 p-2.5">
              <div className="flex items-center gap-2">
                <div className="seg !p-0.5" role="group" aria-label="Buy or sell">
                  {(['BUY', 'SELL'] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={l.side === s} onClick={() => setLot(l.id, { side: s })} className="!min-h-[34px] !px-3 !text-[12px]">
                      {s === 'BUY' ? 'Buy' : 'Sell'}
                    </button>
                  ))}
                </div>
                <input
                  type="date"
                  value={l.date}
                  onChange={(e) => setLot(l.id, { date: e.target.value })}
                  className="field min-h-[40px] flex-1 py-1.5 text-[15px]"
                  aria-label="Lot date"
                />
                <button
                  type="button"
                  onClick={() => setLots((ls) => (ls.length > 1 ? ls.filter((x) => x.id !== l.id) : [blankLot()]))}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-paper-400 active:bg-ink-800"
                  aria-label="Remove lot"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                  inputMode="decimal"
                  value={l.shares}
                  onChange={(e) => setLot(l.id, { shares: e.target.value })}
                  placeholder={pie === 'crypto' ? 'Coins' : 'Shares'}
                  className="field min-h-[44px] py-2 tabular-nums"
                  aria-label={pie === 'crypto' ? 'Coins' : 'Shares'}
                />
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-500">$</span>
                  <input
                    inputMode="decimal"
                    value={l.price}
                    onChange={(e) => setLot(l.id, { price: e.target.value })}
                    placeholder={l.side === 'SELL' ? 'Price each' : 'Cost each (opt.)'}
                    className="field min-h-[44px] py-2 pl-7 tabular-nums"
                    aria-label="Price per share or coin"
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setLots((ls) => [...ls, blankLot()])} className="btn-ghost mt-1.5 w-full border border-dashed border-ink-600 text-[13px]">
          + Add another lot
        </button>
        {pie !== 'core' && (
          <label className="mt-3 block">
            <span className="label">Don’t know the amount? Rough value held</span>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-500">$</span>
              <input inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="used only when no lots are entered" className="field pl-7 tabular-nums" />
            </div>
          </label>
        )}
      </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Planned tranches</span>
          <select value={planned} onChange={(e) => setPlanned(Number(e.target.value))} className="field mt-1">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Target size (optional)</span>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-500">$</span>
            <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 300" className="field pl-7 tabular-nums" />
          </div>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Manual price (optional)</span>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-500">$</span>
            <input inputMode="decimal" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="if no live quote" className="field pl-7 tabular-nums" />
          </div>
        </label>
        {pie === 'crypto' && (
          <label className="block">
            <span className="label">CoinGecko id</span>
            <input value={cgId} onChange={(e) => setCgId(e.target.value.trim())} placeholder="auto" autoCapitalize="none" autoComplete="off" className="field mt-1" />
          </label>
        )}
      </div>

      {error && <p className="text-[13px] text-honey-200">{error}</p>}

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={save} className="btn-primary flex-1">
          {editing ? 'Save' : 'Add holding'}
        </button>
        {editing && (
          <button
            type="button"
            className="btn-ghost border border-ink-700 px-4 text-[13px] text-paper-300"
            onClick={() => {
              if (window.confirm(`Remove ${editing.symbol} and all its lots from Pies?`)) {
                removePosition(editing.id);
                onDone();
              }
            }}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

function PasteRows({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const parsed: ParsedRows = useMemo(() => parseImport(text), [text]);

  function doImport() {
    if (!parsed.rows.length) return;
    const r = importRows(parsed.rows);
    const bits = [];
    if (r.added.length) bits.push(`added ${r.added.join(', ')}`);
    if (r.updated.length) bits.push(`updated ${r.updated.join(', ')}`);
    setResult(`✓ Imported ${r.lots} ${r.lots === 1 ? 'lot' : 'lots'} — ${bits.join('; ')}.`);
    setText('');
  }

  return (
    <div className="mt-4 space-y-3 pb-4">
      <p className="text-[12.5px] leading-snug text-paper-400">
        One lot per line: <span className="font-mono text-paper-200">symbol, shares, price, date, pie, role, account</span> (only symbol and shares are
        required — leave price blank if you don’t know your cost yet; a header row is optional). Several lines for the same ticker become its tranches. JSON rows or positions with
        <span className="font-mono"> tranches[] </span> work too. Real lots replace the sample ones on starter tickers.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
        rows={7}
        spellCheck={false}
        placeholder={EXAMPLE}
        className="field font-mono text-[13px] leading-snug"
        aria-label="Holdings to import"
      />
      {!text && (
        <button type="button" onClick={() => setText(EXAMPLE)} className="btn-ghost w-full border border-dashed border-ink-600 text-[13px]">
          Use the example
        </button>
      )}
      {parsed.rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-ink-700">
          <table className="w-full text-[12px] tabular-nums">
            <thead className="bg-ink-800 text-paper-400">
              <tr>
                <th className="px-2.5 py-1.5 text-left font-medium">Ticker</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Qty</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Price</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Pie</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/60 text-paper-200">
              {parsed.rows.slice(0, 40).map((r, i) => (
                <tr key={i}>
                  <td className="px-2.5 py-1.5 font-semibold text-paper-50">
                    {r.side === 'SELL' ? 'Sell ' : ''}
                    {r.symbol}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">{formatQty(r.shares)}</td>
                  <td className="px-2.5 py-1.5 text-right">{formatPrice(r.price)}</td>
                  <td className="px-2.5 py-1.5 text-right">{PIE_LABEL[r.pie ?? defaultsFor(r.symbol).pie].short}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {parsed.rows.length > 40 && <p className="px-2.5 py-1.5 text-[11.5px] text-paper-500">…and {parsed.rows.length - 40} more</p>}
        </div>
      )}
      {parsed.errors.length > 0 && (
        <ul className="space-y-0.5 text-[12px] text-honey-200">
          {parsed.errors.slice(0, 6).map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
      {result && <p className="text-[13px] text-sage-200">{result}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={doImport} disabled={!parsed.rows.length} className="btn-primary flex-1">
          Import {parsed.rows.length || ''} {parsed.rows.length === 1 ? 'lot' : 'lots'}
        </button>
        {result && (
          <button type="button" onClick={onDone} className="btn-quiet px-4">
            Done
          </button>
        )}
      </div>
    </div>
  );
}
