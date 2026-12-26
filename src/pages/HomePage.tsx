import { isArchived } from '@/lib/expenses';
import { useMemo } from 'react';
import { useApp } from '@/lib/useApp';
import { formatDA, billDueDate, calendarDaysUntil, monthKey, shiftMonth } from '@/lib/format';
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
  const { t, language, fixedExpenses, bills, debts, dataLoading } = useApp();

  const today = useMemo(() => new Date(), []);

  const totals = useMemo(() => {
    const current = monthKey(today);
    const fixedTotal = fixedExpenses.filter((e) => !isArchived(e)).reduce((s, e) => s + Number(e.amount), 0);
    const currentBills = bills.filter((b) => b.period_month === current);
    const billsTotal = currentBills.reduce((s, b) => s + Number(b.amount), 0);
    const debtsTotal = debts
      .filter((d) => d.direction === 'owed_by_me' && !d.is_settled)
      .reduce((s, d) => s + Number(d.amount), 0);
    return { fixedTotal, billsTotal, debtsTotal, grand: fixedTotal + billsTotal + debtsTotal };
  }, [fixedExpenses, bills, debts, today]);

  const upcomingBills = useMemo(() => {
    // Show unpaid bills of current + next month, sorted by due date.
    const current = monthKey(today);
    const next = shiftMonth(current, 1);
    return bills
      .filter((b) => !b.is_paid && (b.period_month === current || b.period_month === next))
      .map((b) => ({ bill: b, due: billDueDate(b.period_month, b.due_day), status: billStatus(b, today) }))
      .sort((a, z) => (a.due?.getTime() ?? Infinity) - (z.due?.getTime() ?? Infinity))
      .slice(0, 6);
  }, [bills, today]);

  const myDebts = useMemo(
    () => debts.filter((d) => d.direction === 'owed_by_me' && !d.is_settled).slice(0, 5),
    [debts],
  );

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
          {t.totalLabel}
        </div>
        <div className="text-3xl font-bold tracking-tight" dir="ltr">
          {formatDA(totals.grand)}
        </div>
        <div className="mt-5 space-y-2.5 border-t border-white/10 pt-4">
          {[
            { label: t.totalFixed, value: totals.fixedTotal, Icon: TrendIcon },
            { label: t.totalBills, value: totals.billsTotal, Icon: TotalIcon },
            { label: t.totalDebts, value: totals.debtsTotal, Icon: TotalDebtIcon },
          ].map(({ label, value, Icon }) => (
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

      <section>
        <h2 className="text-base font-semibold text-neutral-900 mb-3">{t.upcomingBills}</h2>
        {upcomingBills.length === 0 ? (
          <Card className="p-5 text-sm text-neutral-400 text-center">{t.noUpcomingBills}</Card>
        ) : (
          <div className="space-y-2.5">
            {upcomingBills.map(({ bill, due, status }) => (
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
    </div>
  );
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

