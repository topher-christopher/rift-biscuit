import { useEffect, useMemo, useState } from 'react';
import { useAppModel } from '../hooks/useAppModel';
import { useStore } from '../lib/store';
import { bakeReport } from '../services/bakeReport';
import { pieBuyEvents, portfolioStore } from '../services/portfolioData';
import { canShareFiles, renderBakeReport, renderRecipeCard, saveImage, shareImage } from '../services/shareCards';
import { BottomSheet } from './BottomSheet';

export type ShareTarget = { type: 'recipe'; symbol: string } | { type: 'report' } | null;

/**
 * Preview a shareable card, then hand it to the phone's share sheet (or save the PNG).
 * Cards show public prices, the engine's verdict and your thesis — never balances.
 */
export function ShareSheet({ target, onClose }: { target: ShareTarget; onClose: () => void }) {
  const { metaBySymbol, evaluations, market, user, metas } = useAppModel();
  const { data: pies } = useStore(portfolioStore);
  const [includeSecures, setIncludeSecures] = useState(true);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const shareable = useMemo(() => canShareFiles(), []);

  const chefName = user.data.profile.chefName;
  const key = target ? (target.type === 'recipe' ? `r:${target.symbol}` : `m:${includeSecures}`) : '';

  useEffect(() => {
    if (!target) return;
    let alive = true;
    setBlob(null);
    setError(null);
    setStatus(null);
    const job =
      target.type === 'recipe'
        ? (() => {
            const meta = metaBySymbol[target.symbol];
            const ev = evaluations[target.symbol];
            const snap = market.snapshots[target.symbol];
            if (!meta || !ev || !snap) return Promise.reject(new Error('No price data for this asset yet.'));
            return renderRecipeCard({ meta, ev, snap, fearGreed: market.fearGreed, chefName });
          })()
        : renderBakeReport({
            report: bakeReport({
              addLogs: [...user.data.addLogs, ...pieBuyEvents(pies.positions)],
              fearGreedHistory: market.fearGreedHistory,
              evaluations: Object.values(evaluations),
              traySymbols: new Set(metas.filter((m) => m.inDiscovery).map((m) => m.symbol)),
            }),
            includeSecures,
            chefName,
          });
    job.then(
      (b) => alive && setBlob(b),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
    // Re-render the card when what it shows changes; not on every unrelated tick.
  }, [key]);

  const filename =
    target?.type === 'recipe'
      ? `rift-biscuit-${target.symbol.toLowerCase()}-recipe.png`
      : `rift-biscuit-bake-report-${new Date().toISOString().slice(0, 7)}.png`;
  const title = target?.type === 'recipe' ? `${target.symbol} biscuit recipe` : 'Monthly Bake Report';

  return (
    <BottomSheet
      open={Boolean(target)}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2">
          {shareable && (
            <button
              type="button"
              className="btn-primary flex-1"
              disabled={!blob}
              onClick={async () => {
                if (!blob) return;
                const r = await shareImage(blob, filename, title);
                setStatus(r === 'saved' ? 'Saved to your downloads.' : r === 'shared' ? 'Shared.' : null);
              }}
            >
              Share
            </button>
          )}
          <button
            type="button"
            className={shareable ? 'btn-quiet' : 'btn-primary flex-1'}
            disabled={!blob}
            onClick={() => {
              if (!blob) return;
              saveImage(blob, filename);
              setStatus('Saved — check your downloads or Photos.');
            }}
          >
            Save image
          </button>
        </div>
      }
    >
      <h2 className="text-xl font-bold text-paper-50">{target?.type === 'recipe' ? 'Biscuit recipe card' : 'Monthly Bake Report'}</h2>
      <p className="mt-1 text-[13px] leading-snug text-paper-400">
        {target?.type === 'recipe'
          ? 'Public prices, the engine’s verdict and your Moat Check. Nothing about what you own.'
          : 'Market mood, what’s on the tray, and — if you like — when you secured biscuits. Never amounts.'}
      </p>

      {target?.type === 'report' && (
        <label className="mt-3 flex min-h-[44px] items-center gap-3 text-[14px] text-paper-200">
          <input
            type="checkbox"
            checked={includeSecures}
            onChange={(e) => setIncludeSecures(e.target.checked)}
            className="h-5 w-5 accent-[#e1d197]"
          />
          Include which biscuits I secured
        </label>
      )}

      <div className="mt-3 overflow-hidden rounded-3xl border border-ink-700 bg-ink-900">
        {url ? (
          <img src={url} alt={`${title} preview`} className="fade-enter block w-full" />
        ) : error ? (
          <p className="p-6 text-center text-[14px] text-paper-300">{error}</p>
        ) : (
          <div className="flex aspect-[4/5] items-center justify-center text-[13px] text-paper-500">Baking your card…</div>
        )}
      </div>
      {status && <p className="mt-2 text-center text-[12.5px] text-paper-400">{status}</p>}
      {!chefName && (
        <p className="mt-2 text-center text-[12px] text-paper-500">Tip: add your name in Settings to sign your cards.</p>
      )}
    </BottomSheet>
  );
}
