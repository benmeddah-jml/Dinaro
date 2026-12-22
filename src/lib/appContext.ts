import { createContext } from 'react';
import type { Translation } from './i18n';
import type { Bill, Debt, FixedExpense, Language } from './types';

export type Toast = { message: string; kind: 'success' | 'error' } | null;

export interface AppContextValue {
  language: Language;
  dir: 'rtl' | 'ltr';
  t: Translation;
  setLanguage: (language: Language) => void;
  toast: Toast;
  showToast: (message: string, kind?: 'success' | 'error') => void;
  hideToast: () => void;
  fixedExpenses: FixedExpense[];
  bills: Bill[];
  debts: Debt[];
  refreshAll: () => Promise<void>;
  dataLoading: boolean;
}

export const AppContext = createContext<AppContextValue | null>(null);
