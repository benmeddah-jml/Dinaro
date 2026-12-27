import { isArchived } from './expenses';
import { STORE_BILLS, STORE_DEBTS, STORE_FIXED, dbDelete, dbGet, dbGetAll, dbPut, dbPutUnique, dbReplaceAll, newId } from './db';
import type { Bill, Debt, FixedExpense } from './types';

let billsCache: Bill[] = [];
let debtsCache: Debt[] = [];
let fixedCache: FixedExpense[] = [];

export async function loadAll(): Promise<{ fixedExpenses: FixedExpense[]; bills: Bill[]; debts: Debt[] }> {
  const [fx, bl, db] = await Promise.all([
    dbGetAll<FixedExpense>(STORE_FIXED),
    dbGetAll<Bill>(STORE_BILLS),
    dbGetAll<Debt>(STORE_DEBTS),
  ]);
  fixedCache = fx.sort((a, b) => a.category.localeCompare(b.category));
  billsCache = bl.sort((a, b) => b.period_month.localeCompare(a.period_month));
  debtsCache = db.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  return { fixedExpenses: fixedCache, bills: billsCache, debts: debtsCache };
}

function rowKey(type: string, customName: string | null, month: string): string {
  return `${type}|${normalizeName(customName ?? '')}|${month}`;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Insert a bill; rejects on duplicate type+name+month so saving twice cannot create copies. */
export async function addBill(bill: Omit<Bill, 'id' | 'created_at' | 'updated_at' | 'recurrence_months'> & { recurrence_months?: number }): Promise<Bill> {
  const now = new Date().toISOString();
  const row: Bill = { recurrence_months: 1, ...bill, id: newId(), created_at: now, updated_at: now };
  await dbPutUnique(
    STORE_BILLS,
    row,
    (existing, candidate) =>
      rowKey(existing.type, existing.custom_name, existing.period_month) ===
      rowKey(candidate.type, candidate.custom_name, candidate.period_month),
  );
  const confirmed = await dbGet<Bill>(STORE_BILLS, row.id);
  if (!confirmed) throw new Error('write_not_confirmed');
  billsCache = [row, ...billsCache];
  return row;
}

export async function updateBill(id: string, changes: Partial<Bill>): Promise<void> {
  const row = billsCache.find((b) => b.id === id);
  if (!row) throw new Error('not_found');
  const updated: Bill = { ...row, ...changes, updated_at: new Date().toISOString() };
  await dbPutUnique(
    STORE_BILLS,
    updated,
    (existing, candidate) =>
      rowKey(existing.type, existing.custom_name, existing.period_month) ===
      rowKey(candidate.type, candidate.custom_name, candidate.period_month),
  );
  billsCache = billsCache.map((b) => (b.id === id ? updated : b));
}

export async function deleteBill(id: string): Promise<void> {
  await dbDelete(STORE_BILLS, id);
  billsCache = billsCache.filter((b) => b.id !== id);
}

export function getCachedBills(): Bill[] {
  return billsCache;
}

export async function addDebt(debt: Omit<Debt, 'id' | 'created_at' | 'updated_at' | 'is_settled' | 'settled_at'>): Promise<Debt> {
  const all = await dbGetAll<Debt>(STORE_DEBTS);
  const name = debt.person_name.trim().toLowerCase();
  const duplicate = all.find(
    (d) =>
      !d.is_settled &&
      d.direction === debt.direction &&
      d.person_name.trim().toLowerCase() === name &&
      Number(d.amount) === Number(debt.amount),
  );
  if (duplicate) {
    throw new Error('duplicate');
  }
  const now = new Date().toISOString();
  const row: Debt = { ...debt, id: newId(), is_settled: false, settled_at: null, created_at: now, updated_at: now };
  await dbPut(STORE_DEBTS, row);
  const confirmed = await dbGet<Debt>(STORE_DEBTS, row.id);
  if (!confirmed) throw new Error('write_not_confirmed');
  debtsCache = [row, ...debtsCache];
  return row;
}

export async function updateDebt(id: string, changes: Partial<Debt>): Promise<void> {
  const row = debtsCache.find((d) => d.id === id);
  if (!row) throw new Error('not_found');
  const updated: Debt = { ...row, ...changes, updated_at: new Date().toISOString() };
  await dbPut(STORE_DEBTS, updated);
  debtsCache = debtsCache.map((d) => (d.id === id ? updated : d));
}

export async function deleteDebt(id: string): Promise<void> {
  await dbDelete(STORE_DEBTS, id);
  debtsCache = debtsCache.filter((d) => d.id !== id);
}

export function getCachedDebts(): Debt[] {
  return debtsCache;
}

/**
 * Roll back a paid bill to unpaid. If "mark paid" created a future occurrence
 * for the same cycle, and that future occurrence is still untouched (unpaid,
 * never edited), remove it so no duplicate stays behind. Future occurrences
 * that were already modified or paid are kept.
 */
export async function unpayBill(id: string): Promise<void> {
  const row = billsCache.find((b) => b.id === id);
  if (!row) throw new Error('not_found');
  const nextPeriod = shiftPeriod(row.period_month, row.recurrence_months || 1);
  // Only remove the future occurrence if it is an untouched auto-created twin
  // (same amount, unpaid, never user-modified). Anything else is kept.
  const staleFuture = billsCache.find(
    (b) =>
      b.id !== row.id &&
      b.type === row.type &&
      (b.custom_name ?? null) === (row.custom_name ?? null) &&
      b.period_month === nextPeriod &&
      !b.is_paid &&
      Number(b.amount) === Number(row.amount) &&
      (b.due_day ?? null) === (row.due_day ?? null) &&
      (b.reminder_days ?? null) === (row.reminder_days ?? null),
  );
  await updateBill(id, { is_paid: false });
  if (staleFuture) {
    await deleteBill(staleFuture.id);
  }
}

/** Reopen a settled debt: it returns to its original tab with all fields intact. */
export async function unsettledDebt(id: string): Promise<void> {
  const row = debtsCache.find((d) => d.id === id);
  if (!row) throw new Error('not_found');
  await updateDebt(id, { is_settled: false, settled_at: null });
}

/** Months between occurrences: 1, 2, 3, 4, 6 or 12. Defaults to 1. */
export function shiftPeriod(periodMonth: string, months: number): string {
  const [y, m] = periodMonth.split('-').map(Number);
  const total = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

// ---------- Flexible fixed expenses ----------

export async function addFixedExpense(name: string, amount: number, lastChangedMonth: string, kind: 'fixed' | 'occasional' = 'fixed', mode: 'pay' | 'consume' = 'pay', icon = '💰'): Promise<FixedExpense> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('invalid_name');
  const now = new Date().toISOString();
  const row: FixedExpense = {
    id: newId(),
    category: 'custom',
    name: trimmed,
    amount,
    last_changed_month: lastChangedMonth,
    kind,
    mode,
    icon,
    created_at: now,
    updated_at: now,
  };
  await dbPutUnique(
    STORE_FIXED,
    row,
    (existing, candidate) =>
      !isArchived(existing) &&
      normalizeName(existing.name ?? existing.category) === normalizeName(candidate.name ?? candidate.category),
  );
  const confirmed = await dbGet<FixedExpense>(STORE_FIXED, row.id);
  if (!confirmed) throw new Error('write_not_confirmed');
  fixedCache = [...fixedCache, row].sort((a, b) => a.id.localeCompare(b.id));
  return row;
}

export async function renameFixedExpense(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('invalid_name');
  await updateFixedExpense(id, { name: trimmed });
}

export async function updateFixedExpense(id: string, changes: Partial<FixedExpense>): Promise<void> {
  const row = fixedCache.find((e) => e.id === id);
  if (!row) throw new Error('not_found');
  const updated: FixedExpense = { ...row, ...changes, updated_at: new Date().toISOString() };
  await dbPutUnique(
    STORE_FIXED,
    updated,
    (existing, candidate) =>
      !isArchived(existing) && !isArchived(candidate) &&
      normalizeName(existing.name ?? existing.category) === normalizeName(candidate.name ?? candidate.category),
  );
  fixedCache = fixedCache.map((e) => (e.id === id ? updated : e));
}

export async function deleteFixedExpense(id: string): Promise<void> {
  await dbDelete(STORE_FIXED, id);
  fixedCache = fixedCache.filter((e) => e.id !== id);
}

export async function upsertFixedExpense(
  id: string,
  amount: number,
  lastChangedMonth: string,
): Promise<void> {
  const all = await dbGetAll<FixedExpense>(STORE_FIXED);
  const existing = all.find((e) => e.id === id);
  if (!existing) throw new Error('not_found');
  const updated: FixedExpense = {
    ...existing,
    amount,
    last_changed_month: lastChangedMonth,
    updated_at: new Date().toISOString(),
  };
  await dbPut(STORE_FIXED, updated);
  fixedCache = fixedCache.map((e) => (e.id === id ? updated : e));
}

export interface DinaroBackup {
  format: 'dinaro-backup';
  version: 1;
  exportedAt: string;
  data: {
    fixedExpenses: FixedExpense[];
    bills: Bill[];
    debts: Debt[];
  };
}

export async function createBackup(): Promise<DinaroBackup> {
  const data = await loadAll();
  return {
    format: 'dinaro-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      fixedExpenses: data.fixedExpenses,
      bills: data.bills.map((bill) => ({
        ...bill,
        recurrence_months: bill.recurrence_months ?? 1,
      })),
      debts: data.debts,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isDateTime(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function isPeriodMonth(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function isLastChangedMonth(value: unknown): value is string | null {
  return value === null || value === '' || isPeriodMonth(value);
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validateFixedExpense(value: unknown): value is FixedExpense {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    ['food', 'work', 'clothes', 'custom'].includes(String(value.category)) &&
    isAmount(value.amount) &&
    isLastChangedMonth(value.last_changed_month) &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (value.category !== 'custom' || (typeof value.name === 'string' && value.name.trim().length > 0))
  );
}

function validateBill(value: unknown): value is Bill {
  if (!isRecord(value)) return false;
  const recurrence = value.recurrence_months;
  const recurrenceValid =
    recurrence === undefined ||
    (typeof recurrence === 'number' && [1, 2, 3, 4, 6, 12].includes(recurrence));
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    ['electricity', 'water', 'internet', 'phone', 'rent', 'bank_interest', 'charity', 'other'].includes(String(value.type)) &&
    isStringOrNull(value.custom_name) &&
    (value.icon === null || ['star', 'car', 'heart', 'school', 'cart', 'sport'].includes(String(value.icon))) &&
    isAmount(value.amount) &&
    (value.due_day === null || (Number.isInteger(value.due_day) && Number(value.due_day) >= 1 && Number(value.due_day) <= 31)) &&
    (value.reminder_days === null || (Number.isInteger(value.reminder_days) && Number(value.reminder_days) >= 0 && Number(value.reminder_days) <= 30)) &&
    recurrenceValid &&
    typeof value.is_paid === 'boolean' &&
    isPeriodMonth(value.period_month) &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string'
  );
}

function validateDebt(value: unknown): value is Debt {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    ['owed_by_me', 'owed_to_me'].includes(String(value.direction)) &&
    typeof value.person_name === 'string' &&
    value.person_name.trim().length > 0 &&
    isAmount(value.amount) &&
    (value.due_date === null || isDateOnly(value.due_date)) &&
    typeof value.is_settled === 'boolean' &&
    (value.settled_at === null || isDateTime(value.settled_at)) &&
    isDateTime(value.created_at) &&
    isDateTime(value.updated_at)
  );
}

export function validateBackup(value: unknown): value is DinaroBackup {
  if (!isRecord(value)) return false;
  if (value.format !== 'dinaro-backup' || value.version !== 1 || !isDateTime(value.exportedAt)) return false;
  if (!isRecord(value.data)) return false;

  const { fixedExpenses, bills, debts } = value.data;
  const allIdsAreUnique = (rows: unknown[]) => {
    const ids = rows
      .filter(isRecord)
      .map((row) => row.id)
      .filter((id): id is string => typeof id === 'string');
    return new Set(ids).size === ids.length;
  };
  return (
    Array.isArray(fixedExpenses) &&
    fixedExpenses.every(validateFixedExpense) &&
    allIdsAreUnique(fixedExpenses) &&
    Array.isArray(bills) &&
    bills.every(validateBill) &&
    allIdsAreUnique(bills) &&
    Array.isArray(debts) &&
    debts.every(validateDebt) &&
    allIdsAreUnique(debts)
  );
}

export function parseBackup(text: string): DinaroBackup {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('invalid_json');
  }
  if (!validateBackup(value)) throw new Error('invalid_backup');
  return normalizeBackup(value);
}

export async function restoreBackup(backup: DinaroBackup): Promise<void> {
  if (!validateBackup(backup)) throw new Error('invalid_backup');
  const normalized = normalizeBackup(backup);
  await dbReplaceAll(
    normalized.data.fixedExpenses,
    normalized.data.bills,
    normalized.data.debts,
  );
  fixedCache = [...normalized.data.fixedExpenses];
  billsCache = [...normalized.data.bills];
  debtsCache = [...normalized.data.debts];
}

function normalizeBackup(backup: DinaroBackup): DinaroBackup {
  return {
    ...backup,
    data: {
      fixedExpenses: backup.data.fixedExpenses,
      bills: backup.data.bills.map((bill) => ({
        ...bill,
        recurrence_months: bill.recurrence_months ?? 1,
      })),
      debts: backup.data.debts,
    },
  };
}
