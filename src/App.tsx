import { useEffect, useState } from 'react';
import { Home, ReceiptText, FileText, HandCoins, Settings } from 'lucide-react';
import { AppProvider } from '@/lib/AppContext';
import { useApp } from '@/lib/useApp';
import HomePage from '@/pages/HomePage';
import ExpensesPage from '@/pages/ExpensesPage';
import BillsPage from '@/pages/BillsPage';
import DebtsPage from '@/pages/DebtsPage';
import SettingsPage from '@/pages/SettingsPage';
import { Toast, LoadingState } from '@/components/ui';

type Screen = 'home' | 'expenses' | 'bills' | 'debts' | 'archive' | 'settings';

const NAV: { key: Screen; icon: typeof Home; labelKey: 'home' | 'expenses' | 'bills' | 'debts' | 'settings' }[] = [
  { key: 'home', icon: Home, labelKey: 'home' },
  { key: 'expenses', icon: ReceiptText, labelKey: 'expenses' },
  { key: 'bills', icon: FileText, labelKey: 'bills' },
  { key: 'debts', icon: HandCoins, labelKey: 'debts' },
  { key: 'settings', icon: Settings, labelKey: 'settings' },
];

function Intro() {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShow(false), 1800);
    return () => clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-2 bg-white">
      <img src="/icon-512.png" alt="" className="w-40 h-40" />
      <p className="text-3xl font-bold text-blue-900">Dinaro</p>
      <p className="text-xs text-neutral-500" dir="ltr">Developed by Djamel Benmeddah</p>
    </div>
  );
}

function savedScreen(): Screen {
  const s = sessionStorage.getItem('screen') as Screen | null;
  return s && (s === 'archive' || NAV.some((n) => n.key === s)) ? s : 'home';
}

function Shell() {
  const { t, dir, dataLoading } = useApp();
  const [screen, setScreen] = useState<Screen>(savedScreen);
  useEffect(() => sessionStorage.setItem('screen', screen), [screen]);
  const [debtsKey, setDebtsKey] = useState(0);

  if (dataLoading) {
    return (
      <div dir={dir} className="min-h-screen bg-neutral-100 flex items-center justify-center">
        <LoadingState />
      </div>
    );
  }

  const go = (s: Screen) => {
    setScreen(s);
    if (s === 'debts') setDebtsKey((k) => k + 1);
    window.scrollTo({ top: 0 });
  };

  return (
    <div dir={dir} className="min-h-screen bg-neutral-100">
      <div className="mx-auto w-full max-w-[480px] px-4 pt-6 pb-28">
        {screen === 'home' && <HomePage />}
        {screen === 'expenses' && <ExpensesPage />}
        {screen === 'bills' && <BillsPage />}
        {screen === 'debts' && <DebtsPage key={debtsKey} />}
        {screen === 'archive' && <DebtsPage key={`archive-${debtsKey}`} initialTab="archive" initialArchive />}
        {screen === 'settings' && <SettingsPage />}
      </div>

      <nav className="fixed bottom-0 inset-x-0 z-30">
        <div className="mx-auto w-full max-w-[480px] bg-white/95 backdrop-blur border-t border-neutral-200 px-2 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-5">
            {NAV.map(({ key, icon: Icon, labelKey }) => {
              const active = screen === key || (screen === 'archive' && key === 'debts');
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => go(key)}
                  className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium transition ${
                    active ? 'text-blue-600' : 'text-neutral-400 hover:text-neutral-600'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'scale-110' : ''} transition-transform`} />
                  {t.nav[labelKey]}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Intro />
      <Shell />
    </AppProvider>
  );
}
