import { STORE_BILLS, STORE_DEBTS, STORE_FIXED, dbDelete, dbGet, dbGetAll, dbPut, kvGet, kvSet, newId } from './db';
import type { Bill, Debt, FixedExpense } from './types';

let billsCache: Bill[] = [];
let debtsCache: Debt[] = [];
let fixedCache: FixedExpense[] = [];

const IMPORTED_FLAG = 'supabase_import_done';

/**
 * One-time import of rows saved earlier in Supabase (2 fixed expenses:
 * food 8000, work 5000). Credentials are injected at build time when present;
 * if the network fails or the project has no credentials, we skip silently and
 * never delete anything server-side.
 */
async function importLegacyData(): Promise<void> {
  if (await kvGet<boolean>(IMPORTED_FLAG)) return;
  try {
    const env = import.meta.env;
    const url = env?.VITE_SUPABASE_URL as string | undefined;
    const key = env?.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (url && key) {
      const headers = { apikey: key, Authorization: `Bearer ${key}` };
      const fetchStore = async <T extends { id: string }>(store: string, table: string) => {
        const res = await fetch(`${url}/rest/v1/${table}?select=*`, { headers });
        if (!res.ok) return;
        const rows = (await res.json()) as T[];
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (row?.id) await dbPut(store, row);
        }
      };
      await fetchStore<FixedExpense>(STORE_FIXED, 'fixed_expenses');
      await fetchStore<Bill>(STORE_BILLS, 'bills');
      await fetchStore<Debt>(STORE_DEBTS, 'debts');
    }
  } catch {
    // Offline or unreachable: nothing is lost server-side; flag prevents retry duplication.
  }
  await kvSet(IMPORTED_FLAG, true);
}

export async function loadAll(): Promise<{ fixedExpenses: FixedExpense[]; bills: Bill[]; debts: Debt[] }> {
  await importLegacyData();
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
  return `${type}|${customName ?? ''}|${month}`;
}

/** Insert a bill; rejects on duplicate type+name+month so saving twice cannot create copies. */
export async function addBill(bill: Omit<Bill, 'id' | 'created_at' | 'updated_at' | 'recurrence_months'> & { recurrence_months?: number }): Promise<Bill> {
  const all = await dbGetAll<Bill>(STORE_BILLS);
  const key = rowKey(bill.type, bill.custom_name, bill.period_month);
  const existing = all.find((b) => rowKey(b.type, b.custom_name, b.period_month) === key);
  if (existing) {
    throw new Error('duplicate');
  }
  const now = new Date().toISOString();
  const row: Bill = { recurrence_months: 1, ...bill, id: newId(), created_at: now, updated_at: now };
  await dbPut(STORE_BILLS, row);
  const confirmed = await dbGet<Bill>(STORE_BILLS, row.id);
  if (!confirmed) throw new Error('write_not_confirmed');
  billsCache = [row, ...billsCache];
  return row;
}

export async function updateBill(id: string, changes: Partial<Bill>): Promise<void> {
  const row = billsCache.find((b) => b.id === id);
  if (!row) throw new Error('not_found');
  const updated: Bill = { ...row, ...changes, updated_at: new Date().toISOString() };
  await dbPut(STORE_BILLS, updated);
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

export async function addFixedExpense(name: string, amount: number, lastChangedMonth: string): Promise<FixedExpense> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('invalid_name');
  const all = await dbGetAll<FixedExpense>(STORE_FIXED);
  if (all.some((e) => (e.name ?? e.category).trim().toLowerCase() === trimmed.toLowerCase())) {
    throw new Error('duplicate');
  }
  const now = new Date().toISOString();
  const row: FixedExpense = {
    id: newId(),
    category: 'custom',
    name: trimmed,
    amount,
    last_changed_month: lastChangedMonth,
    created_at: now,
    updated_at: now,
  };
  await dbPut(STORE_FIXED, row);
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
  await dbPut(STORE_FIXED, updated);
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
