import type { FixedExpense } from './types';
import { monthKey, shiftMonth } from './format';

const SALARY_DAY = 9;

/** The cycle runs from the 9th to the 8th and is named after the month it starts in. */
export function cycleKey(d: Date = new Date()): string {
  return d.getDate() >= SALARY_DAY ? monthKey(d) : shiftMonth(monthKey(d), -1);
}

/** A fixed expense becomes unpaid by itself once the cycle changes. */
export function isPaid(e: FixedExpense): boolean {
  return e.paid_cycle === cycleKey();
}

/** An occasional expense paid in an earlier cycle lives only in the record. */
export function isArchived(e: FixedExpense): boolean {
  return e.kind === 'occasional' && !!e.paid_cycle && e.paid_cycle < cycleKey();
}

export function togglePaid(e: FixedExpense): Partial<FixedExpense> {
  const cycle = cycleKey();
  const history = (e.paid_history ?? []).filter((h) => h.cycle !== cycle);
  return isPaid(e)
    ? { paid_cycle: null, paid_history: history }
    : { paid_cycle: cycle, paid_history: [...history, { cycle, amount: Number(e.amount) }] };
}
