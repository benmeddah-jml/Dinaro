import { iconOf } from '@/lib/icons';
import Savings from '@/components/Savings';
import { isArchived, togglePaid, toPay, paidSoFar, cycleKey, cycleStart, cycleEnd } from '@/lib/expenses';
import { updateFixedExpense } from '@/lib/localStore';
import { fixedExpenseCategoryNames } from '@/lib/i18n';
import { useMemo } from 'react';
import { useApp } from '@/lib/useApp';
import { formatDA, billDueDate, calendarDaysUntil, monthKey } from '@/lib/format';
import type { Bill, BillStatus } from '@/lib/types';
import { billTypeNames } from '@/lib/i18n';
import { BillTypeIcon, TotalIcon, TotalDebtIcon, TrendIcon } from '@/components/icons';
import { Card, LoadingState } from '@/components/ui';

function billStatus(bill: Bill, today: Date): BillStatus | null {
  if (bill.is_paid) return null;
  const due = billDueDate(bill.period_month, bill.due_day);
  if (!due) return 'upcoming';
  const days = calendarDaysUntil(due, today);
  if (days < 0) return 'late';
  if (days <= 5) return 'soon';
  return 'upcoming';
}

export default function HomePage() {
  const { t, language, fixedExpenses, bills, debts, dataLoading, refreshAll, showToast } = useApp();

  const today = useMemo(() => new Date(), []);

  const end = cycleEnd();
  const start = cycleStart(cycleKey()).toISOString();
  const sum = (list: { amount: number }[]) => list.reduce((s, x) => s + Number(x.amount), 0);

  const expenses = fixedExpenses.filter((e) => !isArchived(e));
  const unpaidExpenses = expenses.filter((e) => toPay(e) > 0);

  // Due by the end of this cycle, including anything overdue.
  const unpaidBills = bills
    .filter((b) => {
      if (b.is_paid) return false;
      const due = billDueDate(b.period_month, b.due_day);
      return due ? due <= end : b.period_month <= monthKey(today);
    })
    .map((b) => ({ bill: b, due: billDueDate(b.period_month, b.due_day), status: billStatus(b, today) }))
    .sort((a, z) => (a.due?.getTime() ?? Infinity) - (z.due?.getTime() ?? Infinity));

  const myDebts = debts.filter(
    (d) => d.direction === 'owed_by_me' && !d.is_settled && (!d.due_date || new Date(d.due_date + 'T00:00:00') <= end),
  );

  const rows = [
    { label: t.totalFixed, value: unpaidExpenses.reduce((s, e) => s + toPay(e), 0), Icon: TrendIcon },
    { label: t.totalBills, value: sum(unpaidBills.map((x) => x.bill)), Icon: TotalIcon },
    { label: t.totalDebts, value: sum(myDebts), Icon: TotalDebtIcon },
  ];
  const remaining = rows.reduce((s, r) => s + r.value, 0);
  const paid =
    expenses.reduce((s, e) => s + paidSoFar(e), 0) +
    sum(bills.filter((b) => b.is_paid && b.updated_at >= start)) +
    sum(debts.filter((d) => d.direction === 'owed_by_me' && d.is_settled && (d.settled_at ?? '') >= start));
  const percent = paid + remaining > 0 ? Math.round((paid / (paid + remaining)) * 100) : 0;

  async function pay(e: (typeof expenses)[number]) {
    try {
      await updateFixedExpense(e.id, togglePaid(e));
      await refreshAll();
      showToast(t.saved);
    } catch (err) {
      console.error('Failed to mark expense paid', err);
      showToast(language === 'ar' ? 'تعذر التعديل' : 'Échec de la modification', 'error');
    }
  }

  if (dataLoading && fixedExpenses.length === 0 && bills.length === 0 && debts.length === 0) {
    return <LoadingState />;
  }

  const statusStyles: Record<BillStatus, string> = {
    late: 'bg-red-100 text-red-700',
    soon: 'bg-orange-100 text-orange-700',
    upcoming: 'bg-neutral-100 text-neutral-600',
  };
  const statusLabels: Record<BillStatus, string> = {
    late: t.overdue,
    soon: t.dueSoon,
    upcoming: t.upcoming,
  };

  const dateFmt = new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', {
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="space-y-6">
      <div className="rounded-[20px] bg-neutral-900 p-6 text-white shadow-lg shadow-neutral-900/20">
        <div className="flex items-center gap-2 text-neutral-300 text-sm mb-2">
          <TotalIcon className="w-4 h-4" />
          {language === 'ar' ? 'المتبقي للدفع' : 'Reste à payer'}
          <span className="ms-auto text-xs">{dateFmtShort(cycleStart(cycleKey()), language)} – {dateFmtShort(end, language)}</span>
        </div>
        <div className="text-3xl font-bold tracking-tight" dir="ltr">
          {formatDA(remaining)}
        </div>
        <div className="mt-4 h-2 rounded-full bg-white/10">
          <div className="h-2 rounded-full bg-emerald-400" style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-neutral-400">
          <span>{language === 'ar' ? 'مدفوع' : 'Payé'} <span dir="ltr">{formatDA(paid)}</span></span>
          <span>{language === 'ar' ? 'الإجمالي' : 'Total'} <span dir="ltr">{formatDA(paid + remaining)}</span></span>
        </div>
        <div className="mt-5 space-y-2.5 border-t border-white/10 pt-4">
          {rows.map(({ label, value, Icon }) => (
            <div key={label} className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-neutral-300">
                <Icon className="w-4 h-4" />
                {label}
              </span>
              <span className="font-semibold" dir="ltr">{formatDA(value)}</span>
            </div>
          ))}
        </div>
      </div>

      {unpaidExpenses.length > 0 && (
        <section>
          <h2 className="text-base font-semibold text-neutral-900 mb-3">{language === 'ar' ? 'المصاريف' : 'Dépenses'}</h2>
          <div className="space-y-2.5">
            {unpaidExpenses.map((e) => (
              <Card key={e.id} className="flex items-center gap-3 p-4">
                <p className="flex-1 min-w-0 truncate text-sm font-semibold text-neutral-900">
                  {`${iconOf(e)} `}
                  {e.category === 'custom' ? e.name : fixedExpenseCategoryNames[e.category][language]}
                </p>
                <span className="text-sm font-bold text-neutral-900" dir="ltr">{formatDA(toPay(e))}</span>
                {e.mode !== 'consume' && <button type="button" onClick={() => pay(e)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                  {language === 'ar' ? 'مدفوع' : 'Payé'}
                </button>}
              </Card>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-base font-semibold text-neutral-900 mb-3">{t.upcomingBills}</h2>
        {unpaidBills.length === 0 ? (
          <Card className="p-5 text-sm text-neutral-400 text-center">{t.noUpcomingBills}</Card>
        ) : (
          <div className="space-y-2.5">
            {unpaidBills.map(({ bill, due, status }) => (
              <Card key={bill.id} className="flex items-center gap-3 p-4">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <BillTypeIcon type={bill.type} icon={bill.icon} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-900 truncate">
                    {bill.type === 'other' ? bill.custom_name : billTypeNames[bill.type]?.[language] ?? bill.type}
                  </p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {due ? `${t.dueIn} ${dateFmt.format(due)}` : shiftMonthLabel(bill.period_month, language)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <span className="text-sm font-bold text-neutral-900" dir="ltr">{formatDA(bill.amount)}</span>
                  {status && (
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${statusStyles[status]}`}>
                      {statusLabels[status]}
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-base font-semibold text-neutral-900 mb-3">{t.myDebtsList}</h2>
        {myDebts.length === 0 ? (
          <Card className="p-5 text-sm text-neutral-400 text-center">{t.noDebts}</Card>
        ) : (
          <div className="space-y-2.5">
            {myDebts.map((d) => (
              <Card key={d.id} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-neutral-100 text-neutral-600 flex items-center justify-center text-sm font-bold shrink-0">
                    {d.person_name.trim().charAt(0).toUpperCase()}
                  </div>
                  <p className="text-sm font-medium text-neutral-900 truncate">{d.person_name}</p>
                </div>
                <span className="text-sm font-bold text-red-600" dir="ltr">{formatDA(d.amount)}</span>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Savings />
    </div>
  );
}

function dateFmtShort(d: Date, language: 'ar' | 'fr'): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', { day: 'numeric', month: 'short' }).format(d);
}

function shiftMonthLabel(periodMonth: string, language: 'ar' | 'fr'): string {
  try {
    const [y, m] = periodMonth.split('-').map(Number);
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-DZ' : 'fr-FR', { month: 'long', year: 'numeric' }).format(
      new Date(y, m - 1, 1),
    );
  } catch {
    return periodMonth;
  }
}

