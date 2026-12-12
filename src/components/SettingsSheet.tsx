import { useEffect, useRef, useState } from 'react';
import { config, hasSupabase } from '../config/env';
import { useAppModel } from '../hooks/useAppModel';
import { copyText } from '../lib/clipboard';
import { aiEnabled } from '../services/aiEnhancer';
import { exportBackup, importBackup, resetAllData, setChefName, setTaxRates, userStore } from '../services/userData';
import { resyncHolds } from '../services/portfolioData';
import { BottomSheet } from './BottomSheet';

function isStandalone(): boolean {
  return (
    (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Row({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
      <span className="text-paper-300">{label}</span>
      <span className={`text-right ${ok ? 'text-sage-300' : 'text-paper-500'}`}>{value}</span>
    </div>
  );
}

/** Settings: name on share cards, tax estimates, backup/restore (data is local-only), data sources, install, reset. */
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, market } = useAppModel();
  const [name, setName] = useState(user.data.profile.chefName);
  const [taxShort, setTaxShort] = useState(String(user.data.profile.taxShortPct));
  const [taxLong, setTaxLong] = useState(String(user.data.profile.taxLongPct));
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(user.data.profile.chefName);
      setTaxShort(String(user.data.profile.taxShortPct));
      setTaxLong(String(user.data.profile.taxLongPct));
      setMsg(null);
    }
  }, [open]);

  const snaps = Object.values(market.snapshots);
  const stockLive = snaps.some((s) => s.kind === 'stock' && s.source !== 'mock');
  const cryptoLive = snaps.some((s) => s.kind === 'crypto' && s.source !== 'mock');
  const { holds, notes, addLogs } = user.data;

  function saveBackupFile() {
    const blob = new Blob([exportBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rift-biscuit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setMsg('Backup saved. Keep it somewhere safe (Files, iCloud Drive, email to yourself).');
  }

  async function restoreFrom(text: string) {
    if (!window.confirm('Replace everything on this phone with this backup?')) return;
    const r = importBackup(text);
    setMsg(r.ok ? 'Restored. Welcome back.' : r.error);
    if (r.ok) setName(userStore.getState().data.profile.chefName);
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Settings">
      <h2 className="text-xl font-bold text-paper-50">Settings</h2>
      <p className="mt-1 text-[13px] leading-snug text-paper-400">
        Everything you enter lives only on this phone. This backup covers your research: {plural(notes.length, 'note')}, Dream Entries,
        tax estimates{addLogs.length ? ` and ${plural(addLogs.length, 'older secured log')}` : ''}. Your pies (lots, targets, guardrails) have their own
        Export / Import on the Pies tab ({plural(holds.length, 'ticker')} tracked).
      </p>

      <section className="mt-5">
        <label className="block">
          <span className="label">Name on share cards (optional)</span>
          <input
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setChefName(name)}
            placeholder="e.g. C"
            className="field mt-1.5"
          />
        </label>
        <p className="mt-1 text-[12px] text-paper-500">Printed as “Baked by …” on recipe cards and Bake Reports.</p>
      </section>

      <section className="mt-6">
        <div className="label mb-2">Tax estimates for profit plans</div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['Held under 1 year', taxShort, setTaxShort],
              ['Held over 1 year', taxLong, setTaxLong],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label} className="block">
              <span className="text-[12px] text-paper-400">{label}</span>
              <div className="relative mt-1">
                <input
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  onBlur={() => {
                    setTaxRates(Number(taxShort), Number(taxLong));
                    const p = userStore.getState().data.profile;
                    setTaxShort(String(p.taxShortPct));
                    setTaxLong(String(p.taxLongPct));
                  }}
                  className="field pr-8 tabular-nums"
                  aria-label={`Tax rate on gains ${label.toLowerCase()}, percent`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-paper-400">%</span>
              </div>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-[12px] leading-snug text-paper-500">
          Rough federal rates on gains (defaults 24% and 15%) — used only to compare “trim now” vs “wait for long-term”. Add your state rate if you
          like. Not tax advice.
        </p>
      </section>

      <section className="mt-6">
        <div className="label mb-2">Backup</div>
        <p className="text-[13px] leading-snug text-paper-400">
          Because nothing is stored on a server, a backup file is how you move to a new phone or recover after clearing Safari data.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className="btn-quiet" onClick={saveBackupFile}>
            Save backup
          </button>
          <button type="button" className="btn-quiet" onClick={() => fileRef.current?.click()}>
            Restore…
          </button>
        </div>
        <button
          type="button"
          className="btn-ghost mt-1 w-full text-[13px]"
          onClick={async () => {
            await copyText(exportBackup());
            setMsg('Backup copied — paste it into a note or message to yourself.');
          }}
        >
          Copy backup as text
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
        {msg && <p className="mt-2 rounded-2xl bg-ink-800 px-3 py-2 text-[13px] text-paper-200">{msg}</p>}
      </section>

      {!isStandalone() && (
        <section className="mt-6 rounded-2xl border border-frost-800 bg-frost-900/30 p-3.5">
          <div className="text-[14px] font-semibold text-frost-100">Put it on your home screen</div>
          <p className="mt-1 text-[13px] leading-snug text-paper-300">
            iPhone: tap Share → <span className="text-paper-100">Add to Home Screen</span>. Android: menu ⋮ →{' '}
            <span className="text-paper-100">Install app</span>. It opens full-screen and works offline with your last prices.
          </p>
        </section>
      )}

      <section className="mt-6">
        <div className="label mb-1">Data sources</div>
        <div className="divide-y divide-ink-700/70">
          <Row label="Crypto prices (CoinGecko)" value={cryptoLive ? 'live' : 'demo'} ok={cryptoLive} />
          <Row label="Stock prices (Finnhub)" value={stockLive ? 'live' : config.finnhubKey ? 'waiting' : 'demo — add key'} ok={stockLive} />
          <Row label="Stock daily history (Twelve Data)" value={config.twelveDataKey ? 'on' : 'approximate'} ok={Boolean(config.twelveDataKey)} />
          <Row label="Market mood (alternative.me)" value={market.fearGreedSource === 'mock' ? 'demo' : 'live'} ok={market.fearGreedSource !== 'mock'} />
          <Row label="Shared market cache (Supabase)" value={hasSupabase ? 'on' : 'off'} ok={hasSupabase} />
          <Row label="Claude polish" value={aiEnabled ? 'on' : 'off'} ok={aiEnabled} />
        </div>
        <p className="mt-1 text-[11.5px] leading-snug text-paper-500">
          Keys live in <code>.env.local</code> (see <code>.env.example</code>). The shared cache only ever holds public market data.
        </p>
      </section>

      <section className="mt-6 space-y-1 pb-2">
        <button
          type="button"
          className="btn-ghost w-full text-[13px] text-paper-500"
          onClick={() => {
            if (window.confirm('Erase notes, Dream Entries, tax estimates and logs on this phone? Your pies stay (reset those in Pies → Guardrails). Save a backup first if unsure.')) {
              resetAllData();
              resyncHolds();
              onClose();
            }
          }}
        >
          Start over (erase research data)
        </button>
      </section>
    </BottomSheet>
  );
}
