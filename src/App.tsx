import { useCallback, useState } from 'react';
import { AddHoldSheet } from './components/AddHoldSheet';
import { AssetDetailSheet } from './components/AssetDetailSheet';
import { BottomNav, type Tab } from './components/BottomNav';
import { Header } from './components/Header';
import { OnboardingSheet } from './components/OnboardingSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { ShareSheet, type ShareTarget } from './components/ShareSheet';
import { AppModelProvider, useAppModel } from './hooks/useAppModel';
import { readLocal, writeLocal } from './lib/storage';
import { HoldsScreen } from './screens/HoldsScreen';
import { InvestScreen } from './screens/InvestScreen';
import { TrayScreen } from './screens/TrayScreen';

const TABS: Tab[] = ['invest', 'tray', 'holds'];

function initialTab(): Tab {
  const saved = readLocal<string>('tab')?.value;
  if (saved === 'bag') return 'invest'; // v2 name
  return TABS.includes(saved as Tab) ? (saved as Tab) : 'invest';
}

function Shell() {
  const { user } = useAppModel();
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [detail, setDetail] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcome, setWelcome] = useState(() => !user.data.onboarded);
  const [share, setShare] = useState<ShareTarget>(null);
  const [compareSeed, setCompareSeed] = useState<{ symbol: string; n: number } | null>(null);

  const setTab = (t: Tab) => {
    if (t === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTabState(t);
    writeLocal('tab', t);
    window.scrollTo({ top: 0 });
  };
  const closeDetail = useCallback(() => setDetail(null), []);
  const heldSymbols = new Set(user.data.holds.map((h) => h.symbol));
  const owned = user.data.holds.filter((h) => h.bag !== 'WATCHLIST').length;

  return (
    <div className="min-h-screen bg-ink-900">
      <Header onSettings={() => setSettingsOpen(true)} />
      <main className="scroll-pad mx-auto max-w-lg px-4 pt-4">
        {tab === 'invest' && <InvestScreen onOpen={setDetail} compareSeed={compareSeed} onHolds={() => setTab('holds')} />}
        {tab === 'tray' && <TrayScreen onOpen={setDetail} />}
        {tab === 'holds' && (
          <HoldsScreen
            onOpen={setDetail}
            onAdd={() => setAddOpen(true)}
            onInvest={() => setTab('invest')}
            onReport={() => setShare({ type: 'report' })}
          />
        )}
      </main>

      {tab === 'holds' && (
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="bottom-safe-nav fixed right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-frost-200 px-5 text-[15px] font-bold text-ink-950 shadow-lg shadow-ink-950/60 active:scale-95"
        >
          <span className="text-xl leading-none">+</span> Add
        </button>
      )}

      <BottomNav tab={tab} onChange={setTab} holdsCount={owned} />
      <AssetDetailSheet
        symbol={detail}
        onClose={closeDetail}
        onShare={(symbol) => setShare({ type: 'recipe', symbol })}
        onCompare={(symbol) => {
          setCompareSeed((prev) => ({ symbol, n: (prev?.n ?? 0) + 1 }));
          setDetail(null);
          if (tab !== 'invest') setTabState('invest');
          writeLocal('tab', 'invest');
          setTimeout(() => document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        }}
      />
      <AddHoldSheet open={addOpen} onClose={() => setAddOpen(false)} heldSymbols={heldSymbols} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} onRerunWelcome={() => setWelcome(true)} />
      <ShareSheet target={share} onClose={() => setShare(null)} />
      <OnboardingSheet open={welcome && !detail} onDone={() => setWelcome(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AppModelProvider>
      <Shell />
    </AppModelProvider>
  );
}
