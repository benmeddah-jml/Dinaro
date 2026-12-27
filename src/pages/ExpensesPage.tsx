import { EXPENSE_ICONS } from '@/lib/icons';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Pencil, Check, X, Loader2 } from 'lucide-react';
import { useApp } from '@/lib/useApp';
import { formatDA, parseAmount, monthKey } from '@/lib/format';
import { fixedExpenseCategoryNames } from '@/lib/i18n';
import type { FixedExpense } from '@/lib/types';
import {
  upsertFixedExpense,
  addFixedExpense,
  renameFixedExpense,
  deleteFixedExpense,
  updateFixedExpense,
} from '@/lib/localStore';
import { isArchived, isPaid, togglePaid, cycleKey, spent } from '@/lib/expenses';
import { fixedExpenseIcons } from '@/components/iconMaps';
import { PageHeader, Card, PrimaryButton, LoadingState } from '@/components/ui';

/** The three legacy categories always exist and keep their stored data. */
const LEGACY: { category: 'food' | 'work' | 'clothes'; icon: typeof fixedExpenseIcons.food }[] = [
  { category: 'food', icon: fixedExpenseIcons.food },
  { category: 'work', icon: fixedExpenseIcons.work },
  { category: 'clothes', icon: fixedExpenseIcons.clothes },
];

export default function ExpensesPage() {
  const { t, language, fixedExpenses, showToast, refreshAll, dataLoading } = useApp();

  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newMode, setNewMode] = useState<'pay' | 'consume'>('pay');
  const [newIcon, setNewIcon] = useState(EXPENSE_ICONS[0]);
  const [spendId, setSpendId] = useState<string | null>(null);
  const [spendAmount, setSpendAmount] = useState('');
  const [spendNote, setSpendNote] = useState('');
  const [newKind, setNewKind] = useState<'fixed' | 'occasional'>('fixed');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const e of fixedExpenses) next[e.id] = String(Math.round(Number(e.amount)));
    setDrafts((prev) => {
      const keys = Object.keys(next);
      const unchanged = keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k]);
      return unchanged ? prev : next;
    });
  }, [fixedExpenses]);

  const rows = useMemo(() => {
    const byId = new Map(fixedExpenses.map((e) => [e.id, e]));
    const ordered: FixedExpense[] = [];
    // legacy first, in stable order
    for (const legacy of LEGACY) {
      const match = fixedExpenses.find((e) => e.category === legacy.category);
      if (match) ordered.push(match);
    }
    for (const e of fixedExpenses) {
      if (e.category === 'custom' && !ordered.some((o) => o.id === e.id)) ordered.push(e);
    }
    void byId;
    return ordered.filter((e) => !isArchived(e));
  }, [fixedExpenses]);

  const hasChanges = useMemo(
    () =>
      rows.some((e) => {
        const storedVal = String(Math.round(Number(e.amount)));
        const draft = drafts[e.id] ?? storedVal;
        return draft !== storedVal && draft.trim() !== '';
      }),
    [drafts, rows],
  );

  const monthlyTotal = useMemo(
    () => rows.reduce((s, e) => s + (parseAmount(drafts[e.id]) ?? Number(e.amount)), 0),
    [drafts, rows],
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

  const displayName = (e: FixedExpense): string =>
    e.category === 'custom' ? e.name ?? '' : fixedExpenseCategoryNames[e.category][language];

  async function handleSave() {
    if (!hasChanges) return;
    setSaving(true);
    setError(null);
    try {
      const nowMonth = monthKey();
      for (const e of rows) {
        const storedVal = String(Math.round(Number(e.amount)));
        const draftVal = (drafts[e.id] ?? storedVal).trim();
        if (draftVal === storedVal) continue;
        const parsed = parseAmount(draftVal);
        if (parsed === null) continue;
        await upsertFixedExpense(e.id, parsed, nowMonth);
      }
      await refreshAll();
      showToast(t.saved);
      setError(null);
    } catch (err) {
      console.error('Failed to save fixed expenses', err);
      setError(language === 'ar' ? 'تعذر الحفظ، لم تُخزَّن التغييرات. حاول مجددا.' : 'Échec de l\u2019enregistrement, les modifications n\u2019ont pas été sauvegardées. Réessayez.');
      showToast(language === 'ar' ? 'تعذر الحفظ' : 'Échec de l\u2019enregistrement', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd() {
    const parsed = parseAmount(newAmount);
    if (!newName.trim() || parsed === null || parsed <= 0) return;
    setBusy(true);
    setError(null);
    try {
      await addFixedExpense(newName, parsed, monthKey(), newKind, newMode, newIcon);
      await refreshAll();
      showToast(t.saved);
      setShowAdd(false);
      setNewName('');
      setNewAmount('');
      setNewKind('fixed');
      setNewMode('pay');
      setNewIcon(EXPENSE_ICONS[0]);
    } catch (err) {
      console.error('Failed to add expense category', err);
      const dup = err instanceof Error && (err.message === 'duplicate' || err.message === 'invalid_name');
      setError(
        dup
          ? t.duplicateName
          : language === 'ar'
            ? 'تعذر الحفظ، حاول مجددا.'
            : 'Échec de l\u2019enregistrement, réessayez.',
      );
      showToast(language === 'ar' ? 'تعذر الحفظ' : 'Échec de l\u2019enregistrement', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(e: FixedExpense) {
    if (!renameValue.trim()) return;
    setBusy(true);
    try {
      await renameFixedExpense(e.id, renameValue);
      await refreshAll();
      showToast(t.saved);
      setRenamingId(null);
    } catch (err) {
      console.error('Failed to rename expense', err);
      showToast(
        err instanceof Error && err.message === 'duplicate'
          ? t.duplicateName
          : language === 'ar'
            ? 'تعذر التعديل'
            : 'Échec de la modification',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  const kindName = (k: 'fixed' | 'occasional') =>
    k === 'fixed' ? (language === 'ar' ? 'ثابت' : 'Fixe') : language === 'ar' ? 'ظرفي' : 'Ponctuel';

  async function change(e: FixedExpense, changes: Partial<FixedExpense>) {
    setBusy(true);
    try {
      await updateFixedExpense(e.id, changes);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to update expense', err);
      showToast(language === 'ar' ? 'تعذر التعديل' : 'Échec de la modification', 'error');
    } finally {
      setBusy(false);
    }
  }

  const modeName = (m: 'pay' | 'consume') =>
    m === 'pay' ? (language === 'ar' ? 'يُدفع' : 'À payer') : language === 'ar' ? 'يُصرف منه' : 'À consommer';

  async function addSpend(e: FixedExpense) {
    const amount = parseAmount(spendAmount);
    if (!amount) return;
    const spend = { id: String(Date.now()), amount, note: spendNote.trim(), date: new Date().toISOString(), cycle: cycleKey() };
    await change(e, { spends: [...(e.spends ?? []), spend] });
    setSpendId(null);
    setSpendAmount('');
    setSpendNote('');
  }

  const pastSpends = (e: FixedExpense) => {
    const totals: Record<string, number> = {};
    for (const s of e.spends ?? []) if (s.cycle < cycleKey()) totals[s.cycle] = (totals[s.cycle] ?? 0) + s.amount;
    return Object.entries(totals).map(([cycle, amount]) => ({ cycle, amount }));
  };

  const record = fixedExpenses
    .flatMap((e) => [...(e.paid_history ?? []), ...pastSpends(e)].filter((h) => h.cycle < cycleKey()).map((h) => ({ ...h, id: e.id, name: displayName(e) })))
    .sort((a, b) => b.cycle.localeCompare(a.cycle));

  async function handleDelete(e: FixedExpense) {
    if (!window.confirm(t.confirmDelete)) return;
    setBusy(true);
    try {
      await deleteFixedExpense(e.id);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to delete expense', err);
      showToast(language === 'ar' ? 'تعذر الحذف' : 'Échec de la suppression', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (dataLoading && fixedExpenses.length === 0) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title={t.expensesTitle}
        subtitle={t.expensesSubtitle}
        action={
          <button
            type="button"
            onClick={() => { setShowAdd((v) => !v); setError(null); }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 active:scale-[0.98] transition"
          >
            {showAdd ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showAdd ? t.cancel : t.addExpense}
          </button>
        }
      />

      {showAdd && (
        <Card className="p-4 mb-4">
          <label className="block text-sm font-medium text-neutral-700 mb-1.5" htmlFor="expenseName">
            {t.expenseName} <span className="text-red-500">*</span>
          </label>
          <input
            id="expenseName"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.expenseNamePlaceholder}
            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
          <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5" htmlFor="expenseAmount">
            {t.amount} <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id="expenseAmount"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value.replace(/[^\d\s]/g, ''))}
              placeholder={t.amountPlaceholder}
              className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <span className="text-sm font-bold text-neutral-400">DA</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-neutral-100 rounded-xl p-1 mt-3">
            {(['fixed', 'occasional'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setNewKind(k)}
                className={`rounded-lg py-2 text-sm font-semibold ${newKind === k ? 'bg-white text-blue-700 shadow-sm' : 'text-neutral-500'}`}
              >
                {kindName(k)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-neutral-100 rounded-xl p-1 mt-3">
            {(['pay', 'consume'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setNewMode(m)}
                className={`rounded-lg py-2 text-sm font-semibold ${newMode === m ? 'bg-white text-blue-700 shadow-sm' : 'text-neutral-500'}`}
              >
                {modeName(m)}
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-6 gap-1.5">
            {EXPENSE_ICONS.map((ic) => (
              <button
                key={ic}
                type="button"
                aria-pressed={newIcon === ic}
                onClick={() => setNewIcon(ic)}
                className={`rounded-lg border py-2 text-lg ${newIcon === ic ? 'border-blue-600 bg-blue-50' : 'border-neutral-200'}`}
              >
                {ic}
              </button>
            ))}
          </div>
          <PrimaryButton
            onClick={handleAdd}
            disabled={busy || !newName.trim() || (parseAmount(newAmount) ?? 0) <= 0}
            className="w-full mt-4"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {t.add}
          </PrimaryButton>
        </Card>
      )}

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</div>
      )}

      <div className="space-y-3">
        {rows.map((e) => {
          const isLegacy = e.category !== 'custom';
          const Icon = isLegacy ? fixedExpenseIcons[e.category as 'food' | 'work' | 'clothes'] : fixedExpenseIcons.food;
          return (
            <Card key={e.id} className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                {renamingId === e.id ? (
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <input
                      type="text"
                      autoFocus
                      value={renameValue}
                      onChange={(ev) => setRenameValue(ev.target.value)}
                      className="flex-1 min-w-0 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRename(e)}
                      disabled={busy}
                      className="p-2 rounded-xl text-emerald-600 hover:bg-emerald-50 transition disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="p-2 rounded-xl text-neutral-500 hover:bg-neutral-100 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 min-w-0">
                    <select
                  aria-label={language === 'ar' ? 'الأيقونة' : 'Icône'}
                  value={e.icon ?? ''}
                  disabled={busy}
                  onChange={(ev) => change(e, { icon: ev.target.value })}
                  className="appearance-none bg-transparent text-xl"
                >
                  <option value="">➕</option>
                  {EXPENSE_ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                </select>
                <p className={`text-sm font-semibold truncate ${isPaid(e) ? 'line-through text-neutral-400' : 'text-neutral-900'}`}>{displayName(e)}</p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {t.lastChange}: {monthLabel(e.last_changed_month)}
                    </p>
                  </div>
                )}
                {!isLegacy && renamingId !== e.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => { setRenamingId(e.id); setRenameValue(e.name ?? ''); }}
                      className="p-2 rounded-xl text-neutral-400 hover:text-blue-600 hover:bg-blue-50 transition"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(e)}
                      disabled={busy}
                      className="p-2 rounded-xl text-neutral-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={drafts[e.id] ?? String(Math.round(Number(e.amount)))}
                  onChange={(ev) => {
                    const v = ev.target.value.replace(/[^\d\s]/g, '');
                    setDrafts((d) => ({ ...d, [e.id]: v }));
                  }}
                  placeholder={t.amountPlaceholder}
                  className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <span className="text-sm font-bold text-neutral-400">DA</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => change(e, { kind: e.kind === 'occasional' ? 'fixed' : 'occasional' })}
                  className={`text-xs rounded-full px-3 py-1 ${e.kind === 'occasional' ? 'bg-amber-50 text-amber-700' : 'bg-neutral-100 text-neutral-600'}`}
                >
                  {kindName(e.kind ?? 'fixed')} ⇄
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => change(e, { mode: e.mode === 'consume' ? 'pay' : 'consume' })}
                  className="text-xs rounded-full px-3 py-1 bg-blue-50 text-blue-700"
                >
                  {modeName(e.mode ?? 'pay')} ⇄
                </button>
                {e.mode === 'consume' ? (
                  <button
                    type="button"
                    onClick={() => { setSpendId(spendId === e.id ? null : e.id); setSpendAmount(''); setSpendNote(''); }}
                    className="text-xs font-semibold rounded-lg px-3 py-1.5 bg-emerald-50 text-emerald-700"
                  >
                    + {language === 'ar' ? 'صرف' : 'Dépense'}
                  </button>
                ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => change(e, togglePaid(e))}
                  className={`inline-flex items-center gap-1 text-xs font-semibold rounded-lg px-3 py-1.5 ${isPaid(e) ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {language === 'ar' ? 'مدفوع' : 'Payé'}
                </button>
                )}
              </div>
              {e.mode === 'consume' && (
                <div className="mt-3 text-xs">
                  <div className="h-2 rounded-full bg-neutral-100">
                    <div
                      className={`h-2 rounded-full ${spent(e) > Number(e.amount) ? 'bg-red-500' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.min(100, Number(e.amount) ? (spent(e) / Number(e.amount)) * 100 : 0)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between">
                    <span>{language === 'ar' ? 'المصروف' : 'Dépensé'} <span dir="ltr">{formatDA(spent(e))}</span></span>
                    <span className={spent(e) > Number(e.amount) ? 'text-red-600 font-bold' : 'font-bold'}>
                      {spent(e) > Number(e.amount) ? (language === 'ar' ? 'تجاوز' : 'Dépassement') : language === 'ar' ? 'المتبقي' : 'Reste'}{' '}
                      <span dir="ltr">{formatDA(Math.abs(Number(e.amount) - spent(e)))}</span>
                    </span>
                  </div>
                  {spendId === e.id && (
                    <div className="mt-2 flex gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        autoFocus
                        aria-label={t.amount}
                        placeholder={t.amount}
                        value={spendAmount}
                        onChange={(ev) => setSpendAmount(ev.target.value.replace(/[^\d\s]/g, ''))}
                        className="w-24 rounded-lg border border-neutral-200 px-2 py-2 text-sm"
                      />
                      <input
                        type="text"
                        placeholder={language === 'ar' ? 'ملاحظة (اختياري)' : 'Note (facultatif)'}
                        value={spendNote}
                        onChange={(ev) => setSpendNote(ev.target.value)}
                        className="flex-1 min-w-0 rounded-lg border border-neutral-200 px-2 py-2 text-sm"
                      />
                      <button type="button" disabled={busy} onClick={() => addSpend(e)} className="rounded-lg bg-blue-600 px-3 text-white">
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {(e.spends ?? []).filter((s) => e.kind === 'occasional' || s.cycle === cycleKey()).map((s) => (
                    <div key={s.id} className="flex items-center gap-2 pt-2 text-neutral-500">
                      <span className="flex-1 min-w-0 truncate">{s.note || new Date(s.date).toLocaleDateString('fr-FR')}</span>
                      <span dir="ltr">{formatDA(s.amount)}</span>
                      <button
                        type="button"
                        aria-label={t.delete}
                        onClick={() => window.confirm(t.confirmDelete) && change(e, { spends: (e.spends ?? []).filter((x) => x.id !== s.id) })}
                        className="p-1 text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {record.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="font-semibold text-neutral-700 py-2">{language === 'ar' ? 'سجل الدورات السابقة' : 'Cycles précédents'}</summary>
          {record.map((r) => (
            <div key={r.id + r.cycle + r.amount} className="flex justify-between gap-2 py-1.5 text-neutral-500">
              <span className="truncate">{r.name} ({monthLabel(r.cycle)})</span>
              <span dir="ltr">{formatDA(r.amount)}</span>
            </div>
          ))}
        </details>
      )}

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
