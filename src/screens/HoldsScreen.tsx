import { Fragment, useMemo } from 'react';
import { HoldCard } from '../components/HoldCard';
import { useAppModel } from '../hooks/useAppModel';
import { DAY_MS } from '../lib/stats';
import { bakeReport } from '../services/bakeReport';
import { needsAttention } from '../services/profitPlan';
import { byDiscountDepth, isOnTray } from '../services/valuationEngine';
import { PROFIT_TAG_STYLE } from '../components/ProfitPlanCard';
import type { BagSize } from '../types';

/** Tab 3 — My Holds: your private bags (fat, small, watchlist), profit watch, best entry first. */
export function HoldsScreen({
  onOpen,
  onAdd,
  onInvest,
  onReport,
}: {
  onOpen: (symbol: string) => void;
  onAdd: () => void;
  onInvest: () => void;
  onReport: () => void;
}) {
  const { user, metas, metaBySymbol, evaluations, market, lastSecured, profitPlans } = useAppModel();
  const { holds, addLogs } = user.data;

  const rows = useMemo(
    () =>
      holds
        .map((hold) => ({ hold, meta: metaBySymbol[hold.symbol], ev: evaluations[hold.symbol], snap: market.snapshots[hold.symbol] }))
        .filter((r) => r.meta && r.ev && r.snap)
        .sort((a, b) => byDiscountDepth(a.ev, b.ev)),
    [holds, metaBySymbol, evaluations, market.snapshots],
  );
  const byBag = (b: BagSize) => rows.filter((r) => r.hold.bag === b);
  const owned = rows.filter((r) => r.hold.bag !== 'WATCHLIST');

  const securedYear = useMemo(() => {
    const cutoff = Date.now() - 365 * DAY_MS;
    const out: Record<string, number> = {};
    for (const l of addLogs) if (Date.parse(l.at) >= cutoff) out[l.symbol] = (out[l.symbol] ?? 0) + 1;
    return out;
  }, [addLogs]);

  const report = useMemo(
    () =>
      bakeReport({
        addLogs,
        fearGreedHistory: market.fearGreedHistory,
        evaluations: Object.values(evaluations),
        traySymbols: new Set(metas.filter((m) => m.inDiscovery).map((m) => m.symbol)),
      }),
    [addLogs, market.fearGreedHistory, evaluations, metas],
  );
  const onSaleOwned = owned.filter((r) => isOnTray(r.ev.badge)).length;

  // Profit watch: what's stretched, what's waiting on the tax clock, what's missing an entry.
  const plans = owned.map((r) => ({ symbol: r.hold.symbol, plan: profitPlans[r.hold.symbol] })).filter((x) => x.plan);
  const stretchedNoEntry = (p: (typeof plans)[number]['plan']) =>
    p.status === 'NO_ENTRY' && Boolean(p.rungs.find((r) => r.key === 'stretched')?.reached);
  const attention = plans.filter((x) => needsAttention(x.plan.status) || x.plan.status === 'WAIT_LONG_TERM' || stretchedNoEntry(x.plan));
  const riding = plans.filter((x) => !attention.includes(x) && x.plan.status !== 'UNDERWATER').length;
  const noEntry = plans.filter((x) => x.plan.status === 'NO_ENTRY').length;

  // One keyed list so a card keeps its state (e.g. the Undo button) when it moves between sections.
  const items: Array<{ key: string; node: JSX.Element }> = [];
  const section = (key: string, title: string, sub: string) =>
    items.push({
      key,
      node: (
        <div className="flex items-baseline justify-between px-1 pt-2">
          <h3 className="text-[15px] font-bold text-paper-100">{title}</h3>
          <span className="text-[12px] text-paper-500">{sub}</span>
        </div>
      ),
    });
  const card = (r: (typeof rows)[number], i: number) =>
    items.push({
      key: r.hold.symbol,
      node: (
        <HoldCard
          index={i}
          hold={r.hold}
          meta={r.meta}
          ev={r.ev}
          snap={r.snap}
          lastSecuredAt={lastSecured[r.hold.symbol] ?? null}
          securedThisYear={securedYear[r.hold.symbol] ?? 0}
          plan={profitPlans[r.hold.symbol]}
          onOpen={() => onOpen(r.hold.symbol)}
        />
      ),
    });
  const sections: Array<{ bag: BagSize; title: string; sub: (n: number, sale: number) => string }> = [
    { bag: 'FAT_BAG', title: 'Fat bags', sub: (n) => `${n} at target · Blue Ribbon adds only` },
    { bag: 'SMALL_BAG', title: 'Small bags', sub: (n, sale) => `${n} building · ${sale} on sale` },
    { bag: 'WATCHLIST', title: 'Watchlist', sub: (n, sale) => `${n} watching · ${sale} on sale` },
  ];
  let i = 0;
  for (const sec of sections) {
    const list = byBag(sec.bag);
    if (!list.length) continue;
    section(`h-${sec.bag}`, sec.title, sec.sub(list.length, list.filter((r) => isOnTray(r.ev.badge)).length));
    for (const r of list) card(r, i++);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[24px] font-bold tracking-tight text-paper-50">My Holds</h2>
        <p className="mt-0.5 text-[13.5px] text-paper-400">Private to this phone. Bag sizes, never balances.</p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onReport} className="card flex flex-col items-start gap-0.5 px-4 py-3 text-left active:bg-ink-800">
          <span className="label !text-frost-300">Bake Report</span>
          <span className="text-[15px] font-semibold text-paper-50">{report.monthLabel.split(' ')[0]}</span>
          <span className="text-[12px] text-paper-400">
            {report.secured.total} secured{report.mood ? ` · mood ${report.mood.label.toLowerCase()}` : ''}
          </span>
        </button>
        <button type="button" onClick={onInvest} className="card flex flex-col items-start gap-0.5 px-4 py-3 text-left active:bg-ink-800">
          <span className="label">Ready to invest?</span>
          <span className="text-[15px] font-semibold text-paper-50">Best plays →</span>
          <span className="text-[12px] text-paper-400">{onSaleOwned ? `${onSaleOwned} of your bags on sale` : 'for your bags or something new'}</span>
        </button>
      </div>

      {plans.length > 0 && (
        <section className="card p-4" aria-label="Profit watch">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-bold text-paper-50">Profit watch</h3>
            {riding > 0 && <span className="text-[12px] text-paper-500">{riding} letting it ride</span>}
          </div>
          {attention.length ? (
            <ul className="mt-2 divide-y divide-ink-700/70">
              {attention.map(({ symbol, plan }) => (
                <li key={symbol}>
                  <button type="button" onClick={() => onOpen(symbol)} className="flex min-h-[48px] w-full items-center gap-3 py-2 text-left">
                    <span className="w-14 shrink-0 text-[15px] font-bold text-paper-50">{symbol}</span>
                    <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-paper-300">
                      <span className={`mr-1.5 inline-block rounded-full border px-2 py-px text-[11px] font-semibold ${PROFIT_TAG_STYLE[plan.status]}`}>
                        {plan.tag}
                      </span>
                      {plan.gainPct != null && <span className="tabular-nums">{Math.round(plan.gainPct * 100)}% up</span>}
                    </span>
                    <span className="text-paper-500" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-[13px] leading-snug text-paper-400">
              Nothing stretched — every bag is fine to let ride. Buffett’s favourite holding period is forever.
            </p>
          )}
          {noEntry > 0 && (
            <p className="mt-2 text-[12px] leading-snug text-paper-500">
              Add your average entry price to {noEntry === 1 ? '1 bag' : `${noEntry} bags`} (in each detail sheet) for gains, house-money levels
              and the one-year tax clock.
            </p>
          )}
        </section>
      )}

      {rows.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-[15px] font-semibold text-paper-100">No holds yet.</p>
          <p className="mt-1 text-[13.5px] text-paper-400">
            Add what you own (as a small or fat bag) and what you’re watching. Just tickers and bag sizes, never amounts.
          </p>
          <button type="button" onClick={onAdd} className="btn-primary mt-4">
            + Add your first hold
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((it) => (
            <Fragment key={it.key}>{it.node}</Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
