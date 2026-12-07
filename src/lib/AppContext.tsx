import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { translations, type Translation } from './i18n';
import type { Bill, Debt, FixedExpense, Language } from './types';
import { loadAll } from './localStore';

type Toast = { message: string; kind: 'success' | 'error' } | null;

interface AppContextValue {
  language: Language;
  dir: 'rtl' | 'ltr';
  t: Translation;
  setLanguage: (l: Language) => void;
  toast: Toast;
  showToast: (message: string, kind?: 'success' | 'error') => void;
  hideToast: () => void;
  fixedExpenses: FixedExpense[];
  bills: Bill[];
  debts: Debt[];
  refreshAll: () => Promise<void>;
  dataLoading: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

function detectLanguage(): Language {
  const stored = localStorage.getItem('app_language');
  if (stored === 'ar' || stored === 'fr') return stored;
  return navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'fr';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(detectLanguage);
  const [toast, setToast] = useState<Toast>(null);
  const [fixedExpenses, setFixedExpenses] = useState<FixedExpense[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const dir: 'rtl' | 'ltr' = language === 'ar' ? 'rtl' : 'ltr';
  const t = translations[language];

  const setLanguage = useCallback((l: Language) => {
    setLanguageState(l);
    localStorage.setItem('app_language', l);
  }, []);

  const showToast = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(null), 2500);
  }, []);

  const hideToast = useCallback(() => setToast(null), []);

  const refreshAll = useCallback(async () => {
    try {
      const data = await loadAll();
      setFixedExpenses(data.fixedExpenses);
      setBills(data.bills);
      setDebts(data.debts);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  useEffect(() => {
    (async () => {
      await refreshAll();
    })();
  }, [refreshAll]);

  const value = useMemo(
    () => ({
      language,
      dir,
      t,
      setLanguage,
      toast,
      showToast,
      hideToast,
      fixedExpenses,
      bills,
      debts,
      refreshAll,
      dataLoading,
    }),
    [language, dir, t, setLanguage, toast, showToast, hideToast, fixedExpenses, bills, debts, refreshAll, dataLoading],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
