import { useCallback, useState } from 'react';
import { AssetDetailSheet } from './components/AssetDetailSheet';
import { BottomNav, type Tab } from './components/BottomNav';
import { Header } from './components/Header';
import { MarketWeather } from './components/MarketWeather';
import { SettingsSheet } from './components/SettingsSheet';
import { ShareSheet, type ShareTarget } from './components/ShareSheet';
import { AppModelProvider } from './hooks/useAppModel';
import { PiesScreen } from './screens/PiesScreen';
import { TrayScreen } from './screens/TrayScreen';

type Ping<T> = { value: T; n: number } | null;
const ping = <T,>(prev: Ping<T>, value: T): Ping<T> => ({ value, n: (prev?.n ?? 0) + 1 });

/**
 * Two tabs: Pies (your holdings, targets, spare cash, trims — the home screen) and the Warming
 * Tray (the curated quality list, Compare two plays, the Bake Report). Market weather sits at the
 * top of both as a drawer you can put away.
 */
function Shell() {
  const [tab, setTabState] = useState<Tab>('pies');
  const [detail, setDetail] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [share, setShare] = useState<ShareTarget>(null);
  const [compareSeed, setCompareSeed] = useState<{ symbol: string; n: number } | null>(null);
  const [pieAddOpen, setPieAddOpen] = useState(false);
  const [pieAddSymbol, setPieAddSymbol] = useState<string | null>(null);
  const [pieFocus, setPieFocus] = useState<Ping<string>>(null);

  const setTab = (t: Tab) => {
    if (t === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTabState(t);
    window.scrollTo({ top: 0 });
  };
  const closeDetail = useCallback(() => setDetail(null), []);

  return (
    <div className="min-h-screen bg-ink-900">
      <Header onSettings={() => setSettingsOpen(true)} />
      <main className={`scroll-pad mx-auto max-w-lg space-y-4 px-4 pt-4 ${tab === 'pies' ? 'lg:max-w-6xl' : ''}`}>
        <MarketWeather />
        {tab === 'pies' && (
          <PiesScreen
            addOpen={pieAddOpen}
            addSymbol={pieAddSymbol}
            setAddOpen={(open) => {
              setPieAddOpen(open);
              if (!open) setPieAddSymbol(null);
            }}
            onOpen={setDetail}
            focus={pieFocus}
          />
        )}
        {tab === 'tray' && <TrayScreen onOpen={setDetail} compareSeed={compareSeed} onReport={() => setShare({ type: 'report' })} />}
      </main>

      {tab === 'pies' && (
        <button
          type="button"
          onClick={() => setPieAddOpen(true)}
          className="bottom-safe-nav fixed right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-frost-200 px-5 text-[15px] font-bold text-ink-950 shadow-lg shadow-ink-950/60 active:scale-95"
        >
          <span className="text-xl leading-none">+</span> Add
        </button>
      )}

      <BottomNav tab={tab} onChange={setTab} />
      <AssetDetailSheet
        symbol={detail}
        onClose={closeDetail}
        onShare={(symbol) => setShare({ type: 'recipe', symbol })}
        onCompare={(symbol) => {
          setCompareSeed((prev) => ({ symbol, n: (prev?.n ?? 0) + 1 }));
          setDetail(null);
          setTabState('tray');
          setTimeout(() => document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
        }}
        onShowInPies={(symbol) => {
          setDetail(null);
          setTabState('pies');
          setPieFocus((prev) => ping(prev, symbol));
        }}
        onAddLots={(symbol) => {
          setDetail(null);
          setTabState('pies');
          setPieAddSymbol(symbol);
          setPieAddOpen(true);
        }}
      />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShareSheet target={share} onClose={() => setShare(null)} />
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
