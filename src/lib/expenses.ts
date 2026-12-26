import type { FixedExpense } from './types';
import { monthKey, shiftMonth } from './format';

export function salaryDay(): number {
  const n = typeof localStorage === 'undefined' ? NaN : Number(localStorage.getItem('salary_day'));
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 9;
}

/** First day of the cycle named 'YYYY-MM'; short months use their last day. */
export function cycleStart(key: string, day: number = salaryDay()): Date {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, Math.min(day, new Date(y, m, 0).getDate()));
}

export function cycleKey(d: Date = new Date(), day: number = salaryDay()): string {
  const key = monthKey(d);
  return d >= cycleStart(key, day) ? key : shiftMonth(key, -1);
}

export function cycleEnd(): Date {
  const end = cycleStart(shiftMonth(cycleKey(), 1));
  end.setDate(end.getDate() - 1);
  return end;
}

/** Keeps what was paid in the current cycle as paid when the salary date moves. */
export function remapPaid(e: FixedExpense, oldDay: number, newDay: number): Partial<FixedExpense> | null {
  const from = cycleKey(new Date(), oldDay);
  const to = cycleKey(new Date(), newDay);
  if (from === to) return null;
  if (e.spends?.some((s) => s.cycle === from)) {
    return { spends: e.spends.map((s) => (s.cycle === from ? { ...s, cycle: to } : s)) };
  }
  if (!e.paid_cycle) return null;
  if (e.paid_cycle !== from) return e.paid_cycle >= to ? { paid_cycle: shiftMonth(to, -1) } : null;
  const history = e.paid_history ?? [];
  const taken = history.some((h) => h.cycle === to);
  return {
    paid_cycle: to,
    paid_history: taken ? history : history.map((h) => (h.cycle === from ? { ...h, cycle: to } : h)),
  };
}

/** A fixed expense becomes unpaid by itself once the cycle changes. */
export function isPaid(e: FixedExpense): boolean {
  return e.mode !== 'consume' && e.paid_cycle === cycleKey();
}

/** An occasional expense paid in an earlier cycle lives only in the record. */
export function isArchived(e: FixedExpense): boolean {
  return e.mode !== 'consume' && e.kind === 'occasional' && !!e.paid_cycle && e.paid_cycle < cycleKey();
}

export function togglePaid(e: FixedExpense): Partial<FixedExpense> {
  const cycle = cycleKey();
  const history = (e.paid_history ?? []).filter((h) => h.cycle !== cycle);
  return isPaid(e)
    ? { paid_cycle: null, paid_history: history }
    : { paid_cycle: cycle, paid_history: [...history, { cycle, amount: Number(e.amount) }] };
}

/** Fixed budgets restart every cycle; occasional ones keep counting. */
export function spent(e: FixedExpense): number {
  return (e.spends ?? [])
    .filter((s) => e.kind === 'occasional' || s.cycle === cycleKey())
    .reduce((sum, s) => sum + s.amount, 0);
}

export function toPay(e: FixedExpense): number {
  if (e.mode === 'consume') return Math.max(0, Number(e.amount) - spent(e));
  return isPaid(e) ? 0 : Number(e.amount);
}

export function paidSoFar(e: FixedExpense): number {
  if (e.mode === 'consume') return spent(e);
  return isPaid(e) ? Number(e.amount) : 0;
}
