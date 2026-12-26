import { useMemo, useState, FormEvent } from 'react';
import { Plus, Check, Trash2, Loader2, RotateCcw } from 'lucide-react';
import { useApp } from '@/lib/useApp';
import { formatDA, parseAmount, monthKey, billDueDate, calendarDaysUntil } from '@/lib/format';
import { billTypeNames, otherIconNames } from '@/lib/i18n';
import type { Bill, BillType, OtherBillIcon } from '@/lib/types';
import { addBill, deleteBill as storeDeleteBill, updateBill, unpayBill, shiftPeriod } from '@/lib/localStore';
import { billTypeIcons, otherIconMap } from '@/components/iconMaps';
import { BillTypeIcon } from '@/components/icons';
import { PageHeader, Card, PrimaryButton, LoadingState } from '@/components/ui';

const BILL_TYPES: BillType[] = [
  'electricity',
  'water',
  'internet',
  'phone',
  'rent',
  'bank_interest',
  'charity',
  'other',
];

const OTHER_ICONS: OtherBillIcon[] = ['star', 'car', 'heart', 'school', 'cart', 'sport'];

const RECURRENCE_OPTIONS = [1, 2, 3, 4, 6, 12];

interface BillForm {
  type: BillType;
  custom_name: string;
  icon: OtherBillIcon;
  amount: string;
  due_date: string;
  calendar: boolean;
  reminder_days: string;
  recurrence_months: number;
}

const emptyForm: BillForm = {
  type: 'electricity',
  custom_name: '',
  icon: 'star',
  amount: '',
  due_date: '',
  calendar: false,
  reminder_days: '',
  recurrence_months: 1,
};

function dateValue(b: Bill): string {
  const due = billDueDate(b.period_month, b.due_day);
  return due ? `${b.period_month}-${String(due.getDate()).padStart(2, '0')}` : '';
}

export default function BillsPage() {
  const { t, language, bills, showToast, refreshAll, dataLoading } = useApp();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [form, setForm] = useState<BillForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const current = monthKey();
  const currentBills = useMemo(() => bills.filter((b) => b.period_month === current || !b.is_paid), [bills, current]);

  const usedOtherNames = useMemo(
    () =>
      Array.from(
        new Set(bills.filter((b) => b.type === 'other' && b.custom_name).map((b) => b.custom_name as string)),
      ),
    [bills],
  );

  const nameSuggestions = useMemo(() => {
    const q = form.custom_name.trim().toLowerCase();
    if (!q) return [];
    return usedOtherNames.filter((n) => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 4);
  }, [form.custom_name, usedOtherNames]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(b: Bill) {
    setEditing(b);
    setForm({
      type: b.type,
      custom_name: b.custom_name ?? '',
      icon: b.icon ?? 'star',
      amount: String(Math.round(Number(b.amount))),
      due_date: dateValue(b),
      calendar: b.calendar ?? false,
      reminder_days: b.reminder_days !== null && b.reminder_days !== undefined ? String(b.reminder_days) : '',
      recurrence_months: b.recurrence_months ?? 1,
    });
    setFormError(null);
    setShowForm(true);
  }

  const amountParsed = parseAmount(form.amount);
  // An untouched date keeps the stored day (e.g. 31 shown as 30 in a short month).
  const dueDayParsed =
    form.due_date === '' ? null : editing && form.due_date === dateValue(editing) ? editing.due_day : Number(form.due_date.slice(8));
  const reminderParsed = form.reminder_days === '' ? null : Number(form.reminder_days);

  const typeValid = form.type !== 'other' || form.custom_name.trim().length > 0;
  const amountValid = amountParsed !== null && amountParsed > 0;
  const reminderValid =
    form.reminder_days === '' ||
    (reminderParsed !== null && reminderParsed >= 0 && reminderParsed <= 30 && Number.isInteger(reminderParsed) && dueDayParsed !== null);
  const formValid = typeValid && amountValid && reminderValid;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!formValid || amountParsed === null) return;
    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        type: form.type,
        custom_name: form.type === 'other' ? form.custom_name.trim() : null,
        icon: form.type === 'other' ? form.icon : null,
        amount: amountParsed,
        due_day: dueDayParsed,
        reminder_days: dueDayParsed !== null ? reminderParsed : null,
        calendar: dueDayParsed !== null && form.calendar,
        period_month: form.due_date ? form.due_date.slice(0, 7) : (editing?.period_month ?? current),
        recurrence_months: RECURRENCE_OPTIONS.includes(form.recurrence_months) ? form.recurrence_months : 1,
      };
      if (editing) {
        await updateBill(editing.id, payload);
      } else {
        await addBill({ ...payload, is_paid: false });
      }
      await refreshAll();
      showToast(t.saved);
      setShowForm(false);
    } catch (err) {
      console.error('Failed to save bill', err);
      const dup = err instanceof Error && err.message === 'duplicate';
      setFormError(
        dup
          ? language === 'ar'
            ? 'هذه الفاتورة موجودة بالفعل لهذا الشهر'
            : 'Cette facture existe déjà pour ce mois'
          : language === 'ar'
            ? 'تعذر الحفظ، لم تُخزَّن الفاتورة. حاول مجددا.'
            : 'Échec de l\u2019enregistrement, la facture n\u2019a pas été sauvegardée. Réessayez.',
      );
      showToast(
        dup
          ? language === 'ar'
            ? 'الفاتورة موجودة بالفعل'
            : 'Facture déjà existante'
          : language === 'ar'
            ? 'تعذر الحفظ'
            : 'Échec de l\u2019enregistrement',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  async function markPaid(bill: Bill) {
    setBusy(true);
    setRowError(null);
    try {
      const nextPeriod = shiftPeriod(bill.period_month, bill.recurrence_months || 1);
      await updateBill(bill.id, { is_paid: true });
      const exists = bills.some(
        (b) => b.type === bill.type && (b.custom_name ?? null) === (bill.custom_name ?? null) && b.period_month === nextPeriod,
      );
      if (!exists) {
        await addBill({
          type: bill.type,
          custom_name: bill.custom_name,
          icon: bill.icon,
          amount: bill.amount,
          due_day: bill.due_day,
          calendar: bill.calendar,
          reminder_days: bill.reminder_days,
          is_paid: false,
          period_month: nextPeriod,
          recurrence_months: bill.recurrence_months || 1,
        });
      }
      await refreshAll();
      showToast(t.billCreatedNext);
    } catch (err) {
      console.error('Failed to mark bill as paid', err);
      setRowError(language === 'ar' ? 'تعذر التحديث، حاول مجددا.' : 'Échec de la mise à jour, réessayez.');
      showToast(language === 'ar' ? 'تعذر التحديث' : 'Échec de la mise à jour', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnpay(bill: Bill) {
    setBusy(true);
    setRowError(null);
    try {
      await unpayBill(bill.id);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to unpay bill', err);
      setRowError(language === 'ar' ? 'تعذر التحديث، حاول مجددا.' : 'Échec de la mise à jour, réessayez.');
      showToast(language === 'ar' ? 'تعذر التحديث' : 'Échec de la mise à jour', 'error');
    } finally {
      setBusy(false);
    }
  }

  function recurrenceLabel(months: number): string {
    if (!months || months === 1) return t.everyMonth;
    return t.everyNMonths.replace('{n}', String(months));
  }

  async function deleteBill(bill: Bill) {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await storeDeleteBill(bill.id);
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to delete bill', err);
      setRowError(language === 'ar' ? 'تعذر الحذف، حاول مجددا.' : 'Échec de la suppression, réessayez.');
      showToast(language === 'ar' ? 'تعذر الحذف' : 'Échec de la suppression', 'error');
    }
  }

  const dueFmt = new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'long' });
  const today = new Date();

  if (dataLoading && bills.length === 0) return <LoadingState />;

  return (
    <div>
      <PageHeader
        title={t.billsTitle}
        action={
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 active:scale-[0.98] transition"
          >
            <Plus className="w-4 h-4" />
            {t.add}
          </button>
        }
      />

      {rowError && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{rowError}</div>
      )}

      <div className="space-y-2.5">
        {currentBills.length === 0 && (
          <Card className="p-6 text-sm text-neutral-400 text-center">{t.noUpcomingBills}</Card>
        )}
        {currentBills.map((b) => {
          const due = billDueDate(b.period_month, b.due_day);
          const isLate = !b.is_paid && due !== null && calendarDaysUntil(due, today) < 0;
          return (
            <Card key={b.id} className={`p-4 ${b.is_paid ? 'opacity-70' : ''} ${isLate ? 'border-red-200' : ''}`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${b.is_paid ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
                  <BillTypeIcon type={b.type} icon={b.icon} />
                </div>
                <button type="button" onClick={() => openEdit(b)} className="flex-1 min-w-0 text-start">
                  <p className="text-sm font-semibold text-neutral-900 truncate">
                    {b.type === 'other' ? b.custom_name : billTypeNames[b.type][language]}
                  </p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {due ? `${t.dueIn} ${dueFmt.format(due)}` : t.dueDayHint}
                    {b.reminder_days !== null && ` · ${b.reminder_days} ${t.daysBefore}`}
                  </p>
                </button>
                <div className="flex flex-col items-end gap-2">
                  <span className="text-sm font-bold text-neutral-900" dir="ltr">{formatDA(b.amount)}</span>
                  <span className="text-[11px] text-neutral-400">{recurrenceLabel(b.recurrence_months || 1)}</span>
                  {b.is_paid ? (
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                        <Check className="w-3 h-3" />
                        {t.paid}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUnpay(b)}
                        disabled={busy}
                        title={t.unmarkPaid}
                        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-neutral-200 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-700 transition disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {t.unmarkPaid}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => markPaid(b)}
                      disabled={busy}
                      className="text-[12px] font-semibold px-3 py-1.5 rounded-full bg-blue-600 text-white hover:bg-blue-700 active:scale-[0.97] transition disabled:opacity-50"
                    >
                      {t.markPaid}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex justify-end mt-2 gap-1">
                <button
                  type="button"
                  onClick={() => deleteBill(b)}
                  className="inline-flex items-center gap-1 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.delete}
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-40 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <form
            onSubmit={handleSubmit}
            className="relative w-full max-w-[480px] bg-white rounded-t-[20px] p-5 pb-8 max-h-[88vh] overflow-y-auto shadow-2xl"
          >
            <h2 className="text-base font-bold text-neutral-900 mb-4">{editing ? t.editBill : t.addBill}</h2>

            {formError && (
              <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{formError}</div>
            )}

            <label className="block text-sm font-medium text-neutral-700 mb-1.5">{t.billType}</label>
            <div className="grid grid-cols-4 gap-2 mb-1.5">
              {BILL_TYPES.map((bt) => {
                const Icon = billTypeIcons[bt];
                const active = form.type === bt;
                return (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, type: bt }))}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 text-[10px] font-medium transition ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:border-neutral-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="leading-tight text-center">{billTypeNames[bt][language]}</span>
                  </button>
                );
              })}
            </div>

            {form.type === 'other' && (
              <div className="mb-4">
                <label className="block text-sm font-medium text-neutral-700 mb-1.5" htmlFor="billName">
                  {t.billName} <span className="text-red-500">*</span>
                </label>
                <input
                  id="billName"
                  type="text"
                  required
                  value={form.custom_name}
                  onChange={(e) => setForm((f) => ({ ...f, custom_name: e.target.value }))}
                  placeholder={t.billNamePlaceholder}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                {nameSuggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="text-[11px] text-neutral-400 self-center">{t.previousNames}:</span>
                    {nameSuggestions.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, custom_name: n }))}
                        className="text-xs px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 hover:bg-blue-50 hover:text-blue-700 transition"
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
                {!typeValid && form.custom_name === '' && (
                  <p className="text-xs text-neutral-400 mt-1">{t.customNameHint}</p>
                )}

                <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5">{t.chooseIcon}</label>
                <div className="grid grid-cols-6 gap-2">
                  {OTHER_ICONS.map((ic) => {
                    const Icon = otherIconMap[ic];
                    const active = form.icon === ic;
                    return (
                      <button
                        key={ic}
                        type="button"
                        title={otherIconNames[ic][language]}
                        onClick={() => setForm((f) => ({ ...f, icon: ic }))}
                        className={`flex items-center justify-center rounded-xl border py-2.5 transition ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-neutral-200 bg-neutral-50 text-neutral-500 hover:border-neutral-300'
                        }`}
                      >
                        <Icon className="w-4.5 h-4.5 w-5 h-5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5" htmlFor="billAmount">
              {t.amount} <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="billAmount"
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

            <label className="block text-sm font-medium text-neutral-700 mt-3 mb-1.5" htmlFor="recurrence">
              {t.recurrence}
            </label>
            <select
              id="recurrence"
              value={form.recurrence_months}
              onChange={(e) => setForm((f) => ({ ...f, recurrence_months: Number(e.target.value) }))}
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {RECURRENCE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {recurrenceLabel(m)}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-3 mt-3">
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1.5" htmlFor="dueDate">
                  {language === 'ar' ? 'تاريخ الاستحقاق' : 'Échéance'} <span className="text-neutral-400 text-xs">({t.optional})</span>
                </label>
                <input
                  id="dueDate"
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-2 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1.5" htmlFor="reminder">
                  {t.reminder} <span className="text-neutral-400 text-xs">({t.optional})</span>
                </label>
                <input
                  id="reminder"
                  type="number"
                  min={0}
                  max={30}
                  disabled={form.due_date === ''}
                  value={form.reminder_days}
                  onChange={(e) => setForm((f) => ({ ...f, reminder_days: e.target.value }))}
                  placeholder={t.reminderPlaceholder}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-40"
                />
                <p className="text-[11px] text-neutral-400 mt-1">
                  {form.due_date === '' ? t.reminderNeedsDueDay : t.reminderHint}
                </p>
              </div>
            </div>

            <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-neutral-700">
              <input
                type="checkbox"
                className="w-5 h-5"
                disabled={form.due_date === ''}
                checked={form.due_date !== '' && form.calendar}
                onChange={(e) => setForm((f) => ({ ...f, calendar: e.target.checked }))}
              />
              {language === 'ar' ? 'ضع موعدًا' : 'Fixer un rendez-vous'}
            </label>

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
