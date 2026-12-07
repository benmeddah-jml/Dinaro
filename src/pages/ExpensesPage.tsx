import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/lib/AppContext';
import { formatDA, parseAmount, monthKey } from '@/lib/format';
import { fixedExpenseCategoryNames } from '@/lib/i18n';
import type { FixedExpense, FixedExpenseCategory } from '@/lib/types';
import { upsertFixedExpense } from '@/lib/localStore';
import { fixedExpenseIcons } from '@/components/icons';
import { PageHeader, Card, PrimaryButton, LoadingState } from '@/components/ui';

const CATEGORIES: FixedExpenseCategory[] = ['food', 'work', 'clothes'];

export default function ExpensesPage() {
  const { t, language, fixedExpenses, showToast, refreshAll, dataLoading } = useApp();

  const [drafts, setDrafts] = useState<Record<FixedExpenseCategory, string>>({
    food: '',
    work: '',
    clothes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seed drafts from loaded data
  useEffect(() => {
    const next = { food: '', work: '', clothes: '' };
    for (const e of fixedExpenses) {
      next[e.category] = String(Math.round(Number(e.amount)));
    }
    setDrafts((prev) => {
      const unchanged = CATEGORIES.every((c) => prev[c] === next[c]);
      return unchanged ? prev : next;
    });
  }, [fixedExpenses]);

  const byCategory = useMemo(() => {
    const map: Partial<Record<FixedExpenseCategory, FixedExpense>> = {};
    for (const e of fixedExpenses) map[e.category] = e;
    return map;
  }, [fixedExpenses]);

  const hasChanges = useMemo(
    () =>
      CATEGORIES.some((c) => {
        const stored = byCategory[c];
        const storedVal = stored ? String(Math.round(Number(stored.amount))) : '';
        return (drafts[c] || '') !== storedVal && drafts[c].trim() !== '';
      }),
    [drafts, byCategory],
  );

  const monthlyTotal = useMemo(
    () => CATEGORIES.reduce((s, c) => s + (parseAmount(drafts[c]) ?? Number(byCategory[c]?.amount ?? 0)), 0),
    [drafts, byCategory],
  );

  const monthLabel = (m: string | null) => {
    if (!m) return t.neverChanged;
    try {
      const [y, mo] = m.split('-').map(Number);
      return new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', { month: 'long', year: 'numeric' }).format(
        new Date(y, mo - 1, 1),
      );
    } catch {
      return m;
    }
  };

  async function handleSave() {
    if (!hasChanges) return;
    setSaving(true);
    setError(null);
    try {
      const nowMonth = monthKey();
      const savedDrafts = { ...drafts };
      for (const c of CATEGORIES) {
        const stored = byCategory[c];
        const storedVal = stored ? String(Math.round(Number(stored.amount))) : '';
        const draftVal = drafts[c].trim();
        if (draftVal === storedVal) continue;
        const parsed = parseAmount(draftVal);
        if (parsed === null) continue;
        await upsertFixedExpense(c, parsed, nowMonth);
      }
      await refreshAll();
      showToast(t.saved);
      setError(null);
      void savedDrafts;
    } catch (err) {
      console.error('Failed to save fixed expenses', err);
      setError(language === 'ar' ? 'تعذر الحفظ، لم تُخزَّن التغييرات. حاول مجددا.' : 'Échec de l\u2019enregistrement, les modifications n\u2019ont pas été sauvegardées. Réessayez.');
      showToast(language === 'ar' ? 'تعذر الحفظ' : 'Échec de l\u2019enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (dataLoading && fixedExpenses.length === 0) return <LoadingState />;

  return (
    <div>
      <PageHeader title={t.expensesTitle} subtitle={t.expensesSubtitle} />
      <p className="text-xs text-neutral-500 bg-blue-50 border border-blue-100 rounded-xl px-3.5 py-2.5 mb-4">
        {t.rentNote}
      </p>

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</div>
      )}

      <div className="space-y-3">
        {CATEGORIES.map((c) => {
          const stored = byCategory[c];
          const Icon = fixedExpenseIcons[c];
          return (
            <Card key={c} className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-900">{fixedExpenseCategoryNames[c][language]}</p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {t.lastChange}: {monthLabel(stored?.last_changed_month ?? null)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={drafts[c]}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^\d\s]/g, '');
                    setDrafts((d) => ({ ...d, [c]: v }));
                  }}
                  placeholder={t.amountPlaceholder}
                  className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <span className="text-sm font-bold text-neutral-400">DA</span>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="mt-5 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-neutral-600">{t.monthlyTotal}</span>
          <span className="text-lg font-bold text-neutral-900" dir="ltr">{formatDA(monthlyTotal)}</span>
        </div>
        <PrimaryButton onClick={handleSave} disabled={!hasChanges || saving} className="w-full mt-4">
          {saving ? t.loading : t.save}
        </PrimaryButton>
        {!hasChanges && <p className="text-xs text-neutral-400 text-center mt-2">{t.saveDisabled}</p>}
      </Card>
    </div>
  );
}
