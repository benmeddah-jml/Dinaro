import { useMemo, useState, FormEvent } from 'react';
import { Plus, Trash2, Loader2, Check, Archive, RotateCcw, Pencil } from 'lucide-react';
import { useApp } from '@/lib/useApp';
import { formatDA, parseAmount } from '@/lib/format';
import type { Debt, DebtDirection } from '@/lib/types';
import { addDebt, deleteDebt, updateDebt, unsettledDebt } from '@/lib/localStore';
import { PageHeader, Card, PrimaryButton, LoadingState } from '@/components/ui';

type Tab = DebtDirection | 'archive';

interface DebtForm {
  direction: DebtDirection;
  person_name: string;
  amount: string;
  due_date: string;
}

const emptyForm: DebtForm = { direction: 'owed_by_me', person_name: '', amount: '', due_date: '' };

export default function DebtsPage({ initialTab, initialArchive }: { initialTab?: Tab; initialArchive?: boolean }) {
  const { t, language, debts, showToast, refreshAll, dataLoading } = useApp();

  const [tab, setTab] = useState<Tab>(initialArchive ? 'archive' : initialTab ?? 'owed_by_me');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DebtForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const openDebts = useMemo(() => debts.filter((d) => !d.is_settled), [debts]);
  const archived = useMemo(() => debts.filter((d) => d.is_settled), [debts]);

  const shown = tab === 'archive' ? archived : openDebts.filter((d) => d.direction === tab);

  const archiveNames = useMemo(() => Array.from(new Set(archived.map((d) => d.person_name))), [archived]);

  const nameSuggestions = useMemo(() => {
    const q = form.person_name.trim().toLowerCase();
    if (!q) return [];
    return archiveNames.filter((n) => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 4);
  }, [form.person_name, archiveNames]);

  const amountParsed = parseAmount(form.amount);
  const formValid = form.person_name.trim().length > 0 && amountParsed !== null && amountParsed > 0;

  function openAdd(direction: DebtDirection) {
    setEditingId(null);
    setForm({ ...emptyForm, direction });
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(d: Debt) {
    setEditingId(d.id);
    setForm({ direction: d.direction, person_name: d.person_name, amount: String(d.amount), due_date: d.due_date ?? '' });
    setFormError(null);
    setShowForm(true);
  }

  async function reactivate(d: Debt) {
    setBusy(true);
    setListError(null);
    try {
      await unsettledDebt(d.id);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to reactivate debt', err);
      setListError(language === 'ar' ? 'تعذر التحديث، حاول مجددا.' : 'Échec de la mise à jour, réessayez.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!formValid || amountParsed === null) return;
    setBusy(true);
    setFormError(null);
    try {
      const values = {
        direction: form.direction,
        person_name: form.person_name.trim(),
        amount: amountParsed,
        due_date: form.due_date || null,
      };
      if (editingId) await updateDebt(editingId, values);
      else await addDebt(values);
      await refreshAll();
      showToast(t.saved);
      setShowForm(false);
    } catch (err) {
      console.error('Failed to save debt', err);
      const dup = err instanceof Error && err.message === 'duplicate';
      setFormError(
        dup
          ? language === 'ar'
            ? 'هذا الدين مسجل بالفعل بنفس الاسم والمبلغ'
            : 'Cette dette existe déjà avec le même nom et montant'
          : language === 'ar'
            ? 'تعذر الحفظ، لم يُخزَّن الدين. حاول مجددا.'
            : 'Échec de l\u2019enregistrement, la dette n\u2019a pas été sauvegardée. Réessayez.',
      );
      showToast(
        dup
          ? language === 'ar'
            ? 'الدين مسجل بالفعل'
            : 'Dette déjà existante'
          : language === 'ar'
            ? 'تعذر الحفظ'
            : 'Échec de l\u2019enregistrement',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  async function settle(d: Debt) {
    setBusy(true);
    setListError(null);
    try {
      await updateDebt(d.id, { is_settled: true, settled_at: new Date().toISOString() });
      await refreshAll();
      showToast(t.settled);
    } catch (err) {
      console.error('Failed to settle debt', err);
      setListError(language === 'ar' ? 'تعذر التحديث، حاول مجددا.' : 'Échec de la mise à jour, réessayez.');
      showToast(language === 'ar' ? 'تعذر التحديث' : 'Échec de la mise à jour', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: Debt) {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await deleteDebt(d.id);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to delete debt', err);
      setListError(language === 'ar' ? 'تعذر الحذف، حاول مجددا.' : 'Échec de la suppression, réessayez.');
      showToast(language === 'ar' ? 'تعذر الحذف' : 'Échec de la suppression', 'error');
    }
  }

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'owed_by_me', label: t.tabOwedByMe, count: openDebts.filter((d) => d.direction === 'owed_by_me').length },
    { key: 'owed_to_me', label: t.tabOwedToMe, count: openDebts.filter((d) => d.direction === 'owed_to_me').length },
    { key: 'archive', label: t.tabArchive, count: archived.length },
  ];

  const dateFmt = new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  if (dataLoading && debts.length === 0) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title={t.debtsTitle}
        action={
          <button
            type="button"
            onClick={() => openAdd(tab === 'archive' ? 'owed_by_me' : (tab as DebtDirection))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 active:scale-[0.98] transition"
          >
            <Plus className="w-4 h-4" />
            {t.add}
          </button>
        }
      />

      {listError && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{listError}</div>
      )}

      <div className="grid grid-cols-3 gap-1.5 bg-neutral-200/60 rounded-xl p-1 mb-4">
        {tabs.map(({ key, label, count }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              tab === key ? 'bg-white text-blue-700 shadow-sm' : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            {label}
            {count > 0 && <span className="ms-1 text-[10px] opacity-70">({count})</span>}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {shown.length === 0 && (
          <Card className="p-6 text-sm text-neutral-400 text-center">
            {tab === 'archive' ? t.emptyArchive : tab === 'owed_by_me' ? t.emptyOwedByMe : t.emptyOwedToMe}
          </Card>
        )}
        {shown.map((d) => (
          <Card key={d.id} className={`p-4 ${d.is_settled ? 'opacity-60' : ''}`}>
            <div
              className={`flex items-center gap-3 ${d.is_settled ? '' : 'cursor-pointer'}`}
              onClick={d.is_settled ? undefined : () => openEdit(d)}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                  d.is_settled
                    ? 'bg-emerald-50 text-emerald-600'
                    : d.direction === 'owed_by_me'
                      ? 'bg-red-50 text-red-600'
                      : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {d.is_settled ? <Check className="w-5 h-5" /> : d.person_name.trim().charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold text-neutral-900 truncate ${d.is_settled ? 'line-through' : ''}`}>
                  {d.person_name}
                </p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {d.due_date ? `${t.dueDate}: ${dateFmt.format(new Date(d.due_date + 'T00:00:00'))}` : d.direction === 'owed_by_me' ? t.owedByMe : t.owedToMe}
                </p>
              </div>
              <span
                className={`text-sm font-bold shrink-0 ${d.is_settled ? 'text-neutral-400' : d.direction === 'owed_by_me' ? 'text-red-600' : 'text-emerald-600'}`}
                dir="ltr"
              >
                {formatDA(d.amount)}
              </span>
            </div>
            <div className="flex justify-end mt-2 gap-1">
              {d.is_settled ? (
                <>
                <button
                  type="button"
                  onClick={() => reactivate(d)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg px-2.5 py-1 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {language === 'ar' ? 'إعادة تنشيط' : 'Réactiver'}
                </button>
                <button
                  type="button"
                  onClick={() => remove(d)}
                  className="inline-flex items-center gap-1 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.delete}
                </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openEdit(d)}
                    className="inline-flex items-center gap-1 text-xs text-blue-700 hover:bg-blue-50 rounded-lg px-2 py-1 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {t.editDebt}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(d)}
                    className="inline-flex items-center gap-1 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.delete}
                  </button>
                  <button
                    type="button"
                    onClick={() => settle(d)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg px-2.5 py-1 transition disabled:opacity-50"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {d.direction === 'owed_by_me' ? t.markSettled : t.markReceived}
                  </button>
                </>
              )}
            </div>
          </Card>
        ))}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-40 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <form
            onSubmit={handleSubmit}
            className="relative w-full max-w-[480px] bg-white rounded-t-[20px] p-5 pb-8 shadow-2xl"
          >
            <h2 className="text-base font-bold text-neutral-900 mb-4">{editingId ? t.editDebt : t.addDebt}</h2>

            {formError && (
              <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{formError}</div>
            )}

            <label className="block text-sm font-medium text-neutral-700 mb-1.5">{t.direction}</label>
            <div className="grid grid-cols-2 gap-1.5 bg-neutral-100 rounded-xl p-1 mb-4">
              {(['owed_by_me', 'owed_to_me'] as DebtDirection[]).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, direction: dir }))}
                  className={`rounded-lg py-2 text-sm font-semibold transition ${
                    form.direction === dir ? 'bg-white text-blue-700 shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {dir === 'owed_by_me' ? t.tabOwedByMe : t.tabOwedToMe}
                </button>
              ))}
            </div>

            <label className="block text-sm font-medium text-neutral-700 mb-1.5" htmlFor="debtName">
              {t.personName} <span className="text-red-500">*</span>
            </label>
            <input
              id="debtName"
              type="text"
              required
              value={form.person_name}
              onChange={(e) => setForm((f) => ({ ...f, person_name: e.target.value }))}
              placeholder={t.personNamePlaceholder}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            {nameSuggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="text-[11px] text-neutral-400 self-center">{t.namesFromArchive}:</span>
                {nameSuggestions.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, person_name: n }))}
                    className="text-xs px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 hover:bg-blue-50 hover:text-blue-700 transition"
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}

            <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5" htmlFor="debtAmount">
              {t.amount} <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="debtAmount"
                type="text"
                inputMode="numeric"
                dir="ltr"
                required
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d\s]/g, '') }))}
                placeholder={t.amountPlaceholder}
                className="flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
              <span className="text-sm font-bold text-neutral-400">DA</span>
            </div>

            <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5" htmlFor="dueDate">
              {t.dueDate} <span className="text-neutral-400 text-xs">({t.optional})</span>
            </label>
            <input
              id="dueDate"
              type="date"
              value={form.due_date}
              onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />

            <div className="flex gap-2 mt-5">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 rounded-xl border border-neutral-200 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 transition"
              >
                {t.cancel}
              </button>
              <PrimaryButton type="submit" disabled={!formValid || busy} className="flex-1">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.save}
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
