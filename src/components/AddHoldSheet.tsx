import { useEffect, useState } from 'react';
import { holdFromMeta, KNOWN_COINGECKO_IDS, UNIVERSE, UNIVERSE_BY_SYMBOL } from '../data/universe';
import { addHold } from '../services/userData';
import type { AssetKind, BagSize } from '../types';
import { BagPicker } from './BagPicker';
import { BottomSheet } from './BottomSheet';

/** Add anything you own or watch — curated or custom. The Buffett fit is computed, not chosen. No quantities, ever. */
export function AddHoldSheet({ open, onClose, heldSymbols }: { open: boolean; onClose: () => void; heldSymbols: Set<string> }) {
  const [symbol, setSymbol] = useState('');
  const [bag, setBagState] = useState<BagSize>('SMALL_BAG');
  const [kind, setKind] = useState<AssetKind>('stock');
  const [name, setName] = useState('');
  const [cgId, setCgId] = useState('');

  useEffect(() => {
    if (!open) return;
    setSymbol('');
    setKind('stock');
    setName('');
    setCgId('');
    setBagState('SMALL_BAG');
  }, [open]);

  const sym = symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
  const known = UNIVERSE_BY_SYMBOL[sym];
  const suggestions = UNIVERSE.filter((m) => !heldSymbols.has(m.symbol));
  const effectiveKind = known?.kind ?? kind;
  const effectiveCg = known?.coingeckoId ?? (cgId.trim() || KNOWN_COINGECKO_IDS[sym] || '');
  const canSave = sym.length > 0 && !heldSymbols.has(sym) && (effectiveKind === 'stock' || effectiveCg);

  function save() {
    if (!canSave) return;
    if (known) {
      addHold(holdFromMeta(known, bag));
    } else {
      addHold({
        symbol: sym,
        name: name.trim() || sym,
        kind: effectiveKind,
        coingeckoId: effectiveKind === 'crypto' ? effectiveCg : null,
        addedAt: new Date().toISOString(),
        bag,
        entryPrice: null,
        boughtAt: null,
        forever: false,
      });
    }
    onClose();
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add to My Holds"
      footer={
        <button type="button" className="btn-primary w-full" disabled={!canSave} onClick={save}>
          {heldSymbols.has(sym) ? `${sym} is already in My Holds` : `Add ${sym || 'hold'}`}
        </button>
      }
    >
      <h2 className="text-xl font-bold text-paper-50">Add to My Holds</h2>
      <p className="mt-1 text-[13.5px] text-paper-400">Just the ticker and your bag size — never how much you own.</p>

      {suggestions.length > 0 && (
        <div className="mt-4">
          <div className="label mb-2">From the curated list</div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((m) => (
              <button
                key={m.symbol}
                type="button"
                onClick={() => setSymbol(m.symbol)}
                className={`chip ${sym === m.symbol ? 'border-frost-400 bg-frost-900 text-frost-100' : 'border-ink-600 bg-ink-800 text-paper-200'}`}
              >
                {m.symbol}
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="mt-5 block">
        <span className="label">Ticker</span>
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="e.g. TSLA or LINK"
          autoCapitalize="characters"
          autoComplete="off"
          className="field mt-1.5 uppercase"
        />
      </label>

      {sym && !known && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Asset type">
            {(['stock', 'crypto'] as AssetKind[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={`min-h-[44px] rounded-2xl border text-[14px] font-semibold ${
                  kind === k ? 'border-sage-500 bg-sage-900 text-sage-100' : 'border-ink-600 text-paper-300'
                }`}
              >
                {k === 'stock' ? 'US stock' : 'Crypto'}
              </button>
            ))}
          </div>
          <label className="mt-3 block">
            <span className="label">Name (optional)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={sym} className="field mt-1.5" />
          </label>
          {kind === 'crypto' && (
            <label className="mt-3 block">
              <span className="label">CoinGecko id</span>
              <input
                value={cgId || KNOWN_COINGECKO_IDS[sym] || ''}
                onChange={(e) => setCgId(e.target.value)}
                placeholder="e.g. chainlink"
                autoCapitalize="none"
                className="field mt-1.5"
              />
              <span className="mt-1 block text-[12px] text-paper-500">The last part of the coin’s coingecko.com URL.</span>
            </label>
          )}
        </>
      )}

      <div className="mt-5">
        <div className="label mb-2">Your bag</div>
        <BagPicker value={bag} onChange={setBagState} showHints />
        <p className="mt-3 text-[12px] leading-snug text-paper-500">
          Whether it fits the Buffett playbook — and how wide its moat is — is worked out from the data. Open it after adding to see the case
          for and against, and to add your entry price for a profit plan.
        </p>
      </div>
    </BottomSheet>
  );
}
