/** Format an amount as Algerian Dinar: "6 400 DA" (space as thousands separator). */
export function formatDA(amount: number | string | null | undefined): string {
  const n = typeof amount === 'string' ? parseFloat(amount) : amount ?? 0;
  if (n === null || n === undefined || Number.isNaN(n)) return '0 DA';
  const rounded = Math.round(Number(n));
  const withSpaces = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${withSpaces} DA`;
}

/** Parse user input that may use space or comma as separators. */
export function parseAmount(input: string | null | undefined): number | null {
  if (input == null) return null;
  const cleaned = input.replace(/\s|,/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/** 'YYYY-MM' for the given date (defaults to today). */
export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Shift a 'YYYY-MM' month key by n months. */
export function shiftMonth(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthKey(d);
}

/** Effective due date of a bill occurrence: clamps day 31 to the month's last day. */
export function billDueDate(periodMonth: string, dueDay: number | null): Date | null {
  if (!dueDay) return null;
  const [y, m] = periodMonth.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return new Date(y, m - 1, Math.min(dueDay, lastDay));
}

/** Difference between calendar dates, independent of the current time and DST. */
export function calendarDaysUntil(date: Date, today: Date = new Date()): number {
  const dateDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((dateDay - todayDay) / 86400000);
}

/** Returns the next unpaid occurrence month for a recurring bill template. */
export function nextUnpaidMonth(
  bills: { period_month: string; is_paid: boolean }[],
  today: Date = new Date(),
): string {
  const current = monthKey(today);
  const paidOrExisting = new Set(bills.map((b) => b.period_month));
  // If the current month has no row yet, the bill starts this month.
  if (!paidOrExisting.has(current)) return current;
  // Otherwise find the first month (from current onward) without a row.
  let probe = current;
  for (let i = 0; i < 24; i++) {
    if (!paidOrExisting.has(probe)) return probe;
    probe = shiftMonth(probe, 1);
  }
  return shiftMonth(current, 1);
}
