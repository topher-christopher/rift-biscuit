import { useEffect, useMemo, useRef, useState } from 'react';
import { CashPlanner } from '../components/CashPlanner';
import { GuardrailsSheet } from '../components/GuardrailsSheet';
import { ImportHoldingsModal } from '../components/ImportHoldingsModal';
import { MacroGuardrailBar } from '../components/MacroGuardrailBar';
import { PieExplorer, type PieLevel } from '../components/PieExplorer';
import { PositionCard } from '../components/PositionCard';
import { TargetsSheet } from '../components/TargetsSheet';
import { WatchlistRadar } from '../components/WatchlistRadar';
import { describeLine, reinvestPlan, type EntryRead } from '../engine/cashPlanner';
import { isFlagged, PIE_LABEL, type Move, type PortfolioReport } from '../engine/restructureEngine';
import { usePortfolio } from '../hooks/usePortfolio';
import { formatMoney, relativeTime } from '../lib/format';
import { readLocal, writeLocal } from '../lib/storage';
import { pieQuoteStore } from '../services/pieQuotes';
import { exportSnapshot, restoreSnapshot } from '../services/portfolioData';
import type { PieId, Position } from '../types/portfolio';
import { PIE_ORDER } from '../types/portfolio';

const MOVE_ICON: Record<Move['kind'], string> = { MOVE: '⇄', REBALANCE: '⇄', PROFIT: '↗', TRIM: '−', TRIAGE: '⚑', GTC: '↗', ADD: '+', INFO: 'i' };
const MOVE_TONE: Record<Move['kind'], string> = {
  MOVE: 'bg-honey-900 text-honey-100',
  REBALANCE: 'bg-honey-900 text-honey-100',
  PROFIT: 'bg-sage-900 text-sage-100',
  TRIM: 'bg-honey-900 text-honey-100',
  TRIAGE: 'bg-honey-900 text-honey-100',
  GTC: 'bg-sage-900 text-sage-100',
  ADD: 'bg-frost-200 text-ink-950',
  INFO: 'bg-ink-700 text-paper-200',
};

function initialLevel(): PieLevel {
  const saved = readLocal<string>('pies:level')?.value;
  return saved === 'all' || PIE_ORDER.includes(saved as PieId) ? (saved as PieLevel) : 'all';
}

/**
 * Home — Pies. One big pie of the whole portfolio (core 90/10 · stocks · crypto), M1-style:
 * actual vs target on every slice, tap to drill in. Under it: the guardrails, "Got spare cash?",
 * where to trim and where to add, the entry radar for your watchlist, and every holding.
 * Private to this phone.
 */
export function PiesScreen({
  addOpen,
  addSymbol,
  setAddOpen,
  onOpen,
  focus,
}: {
  addOpen: boolean;
  /** Ticker to pre-fill when the add sheet opens from a detail sheet ("I own it") */
  addSymbol: string | null;
  setAddOpen: (open: boolean) => void;
  onOpen: (symbol: string) => void;
  /** "Show in Pies" from a detail sheet: jump to this ticker's card */
  focus: { value: string; n: number } | null;
}) {
  const { data, report: r, entries, refreshing, issues, stocksDemo, refresh } = usePortfolio();
  const [level, setLevelState] = useState<PieLevel>(initialLevel);
  const [selected, setSelected] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState<'all' | PieId | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<Position | null>(null);
  const [guardOpen, setGuardOpen] = useState(false);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const planRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setLevel = (l: PieLevel) => {
    setLevelState(l);
    setSelected(null);
    setFlaggedOnly(null);
    writeLocal('pies:level', l);
  };
  const flash = (text: string) => {
    setNote(text);
    setTimeout(() => setNote(null), 3500);
  };

  /** Show one holding: open its pie, expand its card and scroll to it. */
  function show(positionId: string | null, fromAnotherTab = false) {
    setSelected(positionId);
    if (!positionId) return;
    const v = r.views.find((x) => x.p.id === positionId);
    if (!v) return;
    setFlaggedOnly(null);
    if (level !== v.p.pie) {
      setLevelState(v.p.pie);
      writeLocal('pies:level', v.p.pie);
    }
    setExpanded(positionId);
    // Coming from another tab the page is still laying out: wait a beat and jump without animating.
    setTimeout(
      () => document.getElementById(`pos-${positionId}`)?.scrollIntoView({ behavior: fromAnotherTab ? 'auto' : 'smooth', block: 'start' }),
      fromAnotherTab ? 350 : 80,
    );
  }

  function showFlagged(scope: 'all' | PieId) {
    setSelected(null);
    setFlaggedOnly(scope);
    setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  const visible = useMemo(() => {
    let list = r.views;
    if (flaggedOnly) list = list.filter((v) => isFlagged(v) && (flaggedOnly === 'all' || v.p.pie === flaggedOnly));
    else if (level !== 'all') list = list.filter((v) => v.p.pie === level);
    const rank = (pie: PieId) => PIE_ORDER.indexOf(pie);
    return [...list].sort((a, b) => rank(a.p.pie) - rank(b.p.pie) || Number(a.watch) - Number(b.watch) || b.value - a.value || a.p.symbol.localeCompare(b.p.symbol));
  }, [r.views, flaggedOnly, level]);

  function download() {
    const blob = new Blob([exportSnapshot()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rift-biscuit-pies-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash('Snapshot saved — keep it somewhere private.');
  }

  async function restoreFrom(text: string) {
    if (!window.confirm('Replace all your Pies holdings with this snapshot?')) return;
    const res = restoreSnapshot(text);
    flash(res.ok ? `Restored ${res.count} positions.` : res.error);
  }

  useEffect(() => {
    if (!focus) return;
    const v = r.views.find((x) => x.p.symbol === focus.value);
    if (v) show(v.p.id, true);
  }, [focus?.n]);

  const lastQuote = pieQuoteStore.getState().lastCheckedAt;
  let lastPie: PieId | null = null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-bold tracking-tight text-paper-50">Pies</h2>
          <p className="mt-0.5 text-[13.5px] text-paper-400">Is it still the mix you want? Private to this phone.</p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" onClick={download} className="chip min-h-[40px] border-ink-600 bg-ink-800 text-paper-200" aria-label="Export a JSON snapshot">
            Export
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="chip min-h-[40px] border-ink-600 bg-ink-800 text-paper-200" aria-label="Import a JSON snapshot">
            Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) await restoreFrom(await f.text());
            }}
          />
        </div>
      </div>

      {note && <p className="rounded-2xl border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-[13px] text-paper-200">{note}</p>}

      {(r.hasSample || stocksDemo) && (
        <div className="rounded-2xl border border-dashed border-paper-500 px-3.5 py-3 text-[12.5px] leading-snug text-paper-300">
          {r.hasSample && (
            <p>
              <span className="font-semibold text-paper-100">Your 90/10 core is test data</span> until you fund it — clear it in Guardrails when you make your first
              real SCHG / VT / SCHO buy (or log it from “Got spare cash?”).
            </p>
          )}
          {stocksDemo && (
            <p className={r.hasSample ? 'mt-1.5' : ''}>
              <span className="font-semibold text-paper-100">Stock prices are demo data</span> — add a free Finnhub key (see .env.example) for live prices and real
              entry reads on every ticker.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <PieExplorer
            report={r}
            level={level}
            onLevel={setLevel}
            selected={selected}
            onSelect={show}
            entries={entries}
            onEditTargets={() => setTargetsOpen(true)}
            onTriage={() => showFlagged('crypto')}
          />
          <MacroGuardrailBar
            report={r}
            monthlyDeposit={data.guardrails.monthlyDeposit}
            onAlerts={() => planRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            onGuardrails={() => setGuardOpen(true)}
          />
        </div>

        <div className="min-w-0 space-y-4">
          <CashPlanner report={r} entries={entries} fractionalStocks={data.guardrails.fractionalStocks} onShow={show} />

          {/* ---- where to trim, where to add ---- */}
          <section ref={planRef} className="card scroll-mt-40 p-4" aria-label="Rebalance and profit check">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[17px] font-bold text-paper-50">Trim here, add there</h3>
              {r.flagged.length > 0 && (
                <button type="button" onClick={() => showFlagged('all')} className="shrink-0 text-[12.5px] font-semibold text-frost-200">
                  Flagged ({r.flagged.length})
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] text-paper-400">Rebalancing, profit-taking and clean-up — most important first.</p>
            <ol className="mt-2 divide-y divide-ink-700/70">
              {r.moves.map((m, i) => (
                <li key={`${m.kind}-${m.title}-${i}`} className="py-2.5">
                  <button type="button" onClick={() => (m.positionId ? show(m.positionId) : setLevel(m.pie))} className="flex w-full gap-3 text-left">
                    <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${MOVE_TONE[m.kind]}`} aria-hidden="true">
                      {MOVE_ICON[m.kind]}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold leading-snug text-paper-50">{m.title}</span>
                      <span className="mt-0.5 block text-[12.5px] leading-snug text-paper-300">{m.detail}</span>
                    </span>
                  </button>
                  {m.proceeds && m.proceeds.amount >= 1 && <ProceedsRoute report={r} move={m} entries={entries} fractional={data.guardrails.fractionalStocks} />}
                </li>
              ))}
            </ol>
            <p className="mt-1 text-[11.5px] leading-snug text-paper-500">
              Ideas, not orders — check live prices and your tax situation first. Not financial advice.
              {refreshing ? ' Refreshing prices…' : lastQuote ? ` Prices checked ${relativeTime(lastQuote)}.` : ''}{' '}
              <button type="button" onClick={() => refresh(true)} className="font-semibold text-frost-200">
                Refresh
              </button>
            </p>
            {issues.length > 0 && <p className="mt-1 text-[11.5px] leading-snug text-paper-500">{issues.slice(0, 3).join(' · ')}</p>}
          </section>

          <WatchlistRadar report={r} entries={entries} onResearch={onOpen} onShow={show} />
        </div>
      </div>

      {/* ---- holdings ---- */}
      <div ref={listRef} className="scroll-mt-40">
        <div className="flex items-baseline justify-between gap-2 px-1">
          <h3 className="text-[15px] font-bold text-paper-100">
            {flaggedOnly ? 'Flagged: falling knives & dust' : level === 'all' ? 'All holdings' : PIE_LABEL[level].name}
          </h3>
          {flaggedOnly ? (
            <button type="button" onClick={() => setFlaggedOnly(null)} className="chip min-h-[32px] border-frost-600 bg-frost-900 text-frost-100">
              Show all ✕
            </button>
          ) : (
            <span className="text-[12px] text-paper-500">{visible.length} shown</span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {visible.map((v, i) => {
            const header = level === 'all' && !flaggedOnly && v.p.pie !== lastPie;
            lastPie = v.p.pie;
            return (
              <div key={v.p.id} className={`min-w-0 ${header ? 'lg:col-span-2' : ''}`}>
                {header && <div className="label mb-2 mt-2 px-1">{PIE_LABEL[v.p.pie].name}</div>}
                <div className={selected === v.p.id ? 'rounded-3xl ring-2 ring-frost-400/60' : ''}>
                  <PositionCard
                    v={v}
                    index={Math.min(i, 8)}
                    read={entries[v.p.symbol] ?? null}
                    expanded={expanded === v.p.id}
                    onToggle={() => setExpanded((x) => (x === v.p.id ? null : v.p.id))}
                    onEdit={() => setEditing(v.p)}
                    onResearch={v.p.pie === 'core' ? undefined : () => onOpen(v.p.symbol)}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {!visible.length && (
          <div className="card mt-2 p-5 text-center">
            <p className="text-[14px] font-semibold text-paper-100">{flaggedOnly ? 'Nothing flagged — no knives, no dust.' : 'Nothing here yet.'}</p>
            {!flaggedOnly && (
              <button type="button" onClick={() => setAddOpen(true)} className="btn-primary mt-3">
                + Add a holding
              </button>
            )}
          </div>
        )}
      </div>

      <ImportHoldingsModal
        open={addOpen || Boolean(editing)}
        editing={editing}
        initialSymbol={addSymbol}
        defaultPie={level === 'all' ? 'stocks' : level}
        onClose={() => {
          setAddOpen(false);
          setEditing(null);
        }}
      />
      <GuardrailsSheet open={guardOpen} onClose={() => setGuardOpen(false)} guardrails={data.guardrails} hasSample={r.hasSample} />
      <TargetsSheet open={targetsOpen} onClose={() => setTargetsOpen(false)} level={level} guardrails={data.guardrails} positions={data.positions} report={r} />
    </div>
  );
}

/** "Where should the trimmed dollars go?" — the planner, kept inside the account they land in. */
function ProceedsRoute({ report, move, entries, fractional }: { report: PortfolioReport; move: Move; entries: Record<string, EntryRead>; fractional: boolean }) {
  const [open, setOpen] = useState(false);
  const plan = useMemo(
    () => (open && move.proceeds ? reinvestPlan(report, move.proceeds.amount, move.proceeds.account, { entries, fractionalStocks: fractional }) : null),
    [open, report, move, entries, fractional],
  );
  return (
    <div className="ml-10 mt-1.5">
      <button type="button" onClick={() => setOpen((x) => !x)} className="text-[12.5px] font-semibold text-frost-200" aria-expanded={open}>
        {open ? '▾' : '▸'} Where would {formatMoney(move.proceeds!.amount)} work best?
      </button>
      {plan && (
        <div className="mt-1.5 rounded-2xl border border-ink-700 bg-ink-850 px-3 py-2 text-[12.5px] leading-snug text-paper-200">
          {plan.lines.length ? (
            <ul className="space-y-1">
              {plan.lines.slice(0, 4).map((l) => (
                <li key={l.positionId}>
                  <span className="font-semibold text-paper-50">{l.symbol}</span> {describeLine(l)}
                  <span className="text-paper-500"> — {l.reasons[0]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-paper-400">Nothing worth buying in that account right now.</p>
          )}
          {plan.notes.map((n) => (
            <p key={n} className="mt-1 text-paper-400">
              {n}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
