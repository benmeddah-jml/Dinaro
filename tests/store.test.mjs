/*
 * Debug harness: runs the REAL src/lib/db.ts + src/lib/localStore.ts code
 * against fake-indexeddb (a faithful IndexedDB implementation) in Node.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert';

async function loadModules() {
  const esbuild = await import('esbuild');
  await esbuild.build({
    stdin: {
      contents: `export * from '${process.cwd()}/src/lib/localStore.ts'; export { dbGetAll } from '${process.cwd()}/src/lib/db.ts'; export { calendarDaysUntil, billDueDate, parseAmount } from '${process.cwd()}/src/lib/format.ts';`,
      loader: 'ts',
      resolveDir: `${process.cwd()}/src/lib`,
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    outfile: '/tmp/store-under-test.cjs',
    define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"","VITE_SUPABASE_ANON_KEY":""}' },
  });
  return await import('/tmp/store-under-test.cjs');
}

let passed = 0, failed = 0;
function check(name, fn) {
  return fn().then(() => { passed++; console.log('PASS', name); })
             .catch((e) => { failed++; console.log('FAIL', name, '::', e.message); });
}

const m = await loadModules();
const BILL = (over = {}) => ({
  type: 'electricity', custom_name: null, icon: null, amount: 4200,
  due_day: 15, reminder_days: 3, is_paid: false, period_month: '2026-12', ...over,
});

await check('amount parser tolerates uninitialized expense drafts', async () => {
  assert.equal(m.parseAmount(undefined), null);
  assert.equal(m.parseAmount(null), null);
  assert.equal(m.parseAmount(''), null);
  assert.equal(m.parseAmount('6 400'), 6400);
  assert.equal(m.parseAmount('0'), 0);
  assert.equal(m.parseAmount('-1'), null);
});

await check('open + loadAll (empty)', async () => {
  const data = await m.loadAll();
  assert.deepEqual(data, { fixedExpenses: [], bills: [], debts: [] });
});

await check('addBill -> persisted -> readable', async () => {
  const row = await m.addBill(BILL());
  assert.ok(row.id);
  assert.equal(row.recurrence_months, 1, 'default recurrence = 1');
  const all = await m.dbGetAll('bills');
  assert.equal(all.length, 1);
});

await check('addBill duplicate rejected', async () => {
  await assert.rejects(() => m.addBill(BILL()), (e) => e.message === 'duplicate');
  assert.equal((await m.dbGetAll('bills')).length, 1);
});

await check('concurrent bill additions create only one occurrence', async () => {
  const bill = BILL({ period_month: '2028-04' });
  const results = await Promise.allSettled([m.addBill(bill), m.addBill(bill)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(
    results.filter((result) => result.status === 'rejected' && result.reason.message === 'duplicate').length,
    1,
  );
  assert.equal((await m.dbGetAll('bills')).filter((row) => row.period_month === '2028-04').length, 1);
  const saved = (await m.dbGetAll('bills')).find((row) => row.period_month === '2028-04');
  await m.deleteBill(saved.id);
});

await check('bill edits reject an existing type/name/month combination', async () => {
  const first = await m.addBill(BILL({ type: 'water', period_month: '2028-05' }));
  const second = await m.addBill(BILL({ type: 'phone', period_month: '2028-05' }));
  await assert.rejects(() => m.updateBill(second.id, { type: first.type }), (error) => error.message === 'duplicate');
  const all = await m.dbGetAll('bills');
  assert.equal(all.find((row) => row.id === second.id).type, 'phone');
  await m.deleteBill(first.id);
  await m.deleteBill(second.id);
});

await check('expense names are normalized and concurrent duplicates rejected', async () => {
  const results = await Promise.allSettled([
    m.addFixedExpense('  Fuel   costs ', 1000, '2026-12'),
    m.addFixedExpense('fuel costs', 1200, '2026-12'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(
    results.filter((result) => result.status === 'rejected' && result.reason.message === 'duplicate').length,
    1,
  );

  const all = await m.dbGetAll('fixed_expenses');
  const first = all.find((expense) => expense.category === 'custom');
  assert.ok(first);
  await m.addFixedExpense('different name', 500, '2026-12');
  const second = (await m.dbGetAll('fixed_expenses')).find(
    (expense) => expense.category === 'custom' && expense.id !== first.id,
  );
  assert.ok(second);
  await assert.rejects(
    () => m.renameFixedExpense(second.id, `  ${first.name?.toUpperCase()} `),
    (error) => error.message === 'duplicate',
  );
  assert.equal((await m.dbGetAll('fixed_expenses')).find((expense) => expense.id === second.id).name, 'different name');
  await m.deleteFixedExpense(first.id);
  await m.deleteFixedExpense(second.id);
});

await check('all supported recurrence periods shift correctly', async () => {
  const cases = [
    [1, '2026-02'],
    [2, '2026-03'],
    [3, '2026-04'],
    [4, '2026-05'],
    [6, '2026-07'],
    [12, '2027-01'],
  ];
  for (const [months, expected] of cases) {
    assert.equal(m.shiftPeriod('2026-01', months), expected);
  }
  assert.equal(m.shiftPeriod('2026-11', 3), '2027-02');
});

await check('due-today bills are not late by time of day', async () => {
  const today = new Date(2026, 11, 22, 18, 30);
  const dueToday = new Date(2026, 11, 22, 0, 0);
  const yesterday = new Date(2026, 11, 21, 0, 0);
  const tomorrow = new Date(2026, 11, 23, 0, 0);
  assert.equal(m.calendarDaysUntil(dueToday, today), 0);
  assert.equal(m.calendarDaysUntil(yesterday, today), -1);
  assert.equal(m.calendarDaysUntil(tomorrow, today), 1);
  assert.equal(m.billDueDate('2026-02', 31)?.getDate(), 28);
});

await check('markPaid creates next occurrence per recurrence (3 months)', async () => {
  const [bill] = await m.dbGetAll('bills');
  await m.updateBill(bill.id, { is_paid: true, recurrence_months: 3 });
  await m.addBill({ ...BILL(), period_month: m.shiftPeriod('2026-12', 3), amount: 4200 });
  const all = await m.dbGetAll('bills');
  assert.equal(all.length, 2);
  assert.ok(all.some((b) => b.period_month === '2027-03'), 'next occurrence = 2027-03');
});

await check('unpayBill restores unpaid + removes untouched future duplicate', async () => {
  const all = await m.dbGetAll('bills');
  const paid = all.find((b) => b.period_month === '2026-12');
  await m.unpayBill(paid.id);
  const after = await m.dbGetAll('bills');
  assert.equal(after.length, 1, 'stale future occurrence removed');
  assert.equal(after[0].is_paid, false, 'bill back to unpaid');
  assert.equal(after[0].period_month, '2026-12');
});

await check('unpayBill keeps a future occurrence the user already modified/paid', async () => {
  // state: one unpaid electricity bill 2026-12 (from previous test)
  await m.updateBill((await m.dbGetAll('bills'))[0].id, { is_paid: true, recurrence_months: 1 });
  await m.addBill(BILL({ period_month: '2027-01' }));
  // user edits the future one before the rollback
  const futures = (await m.dbGetAll('bills')).filter((b) => b.period_month === '2027-01');
  await m.updateBill(futures[0].id, { amount: 9999 });
  await m.unpayBill((await m.dbGetAll('bills')).find((b) => b.period_month === '2026-12').id);
  const after = await m.dbGetAll('bills');
  assert.equal(after.length, 2, 'modified future occurrence is kept');
  assert.ok(after.some((b) => b.period_month === '2026-12' && !b.is_paid));
  // clean up for the final reopen test
  for (const b of after) await m.deleteBill(b.id);
});

await check('shiftPeriod across year boundary (6 months)', async () => {
  assert.equal(m.shiftPeriod('2026-11', 6), '2027-05');
  assert.equal(m.shiftPeriod('2026-12', 12), '2027-12');
  assert.equal(m.shiftPeriod('2026-01', 2), '2026-03');
});

await check('addDebt -> persisted -> readable', async () => {
  const row = await m.addDebt({ direction: 'owed_by_me', person_name: 'أحمد', amount: 15000, due_date: null });
  assert.ok(row.id);
  assert.equal(row.is_settled, false);
});

await check('addDebt duplicate rejected', async () => {
  await assert.rejects(
    () => m.addDebt({ direction: 'owed_by_me', person_name: 'أحمد', amount: 15000, due_date: null }),
    (e) => e.message === 'duplicate',
  );
  assert.equal((await m.dbGetAll('debts')).length, 1);
});

await check('settle then un-settle restores original record (no duplicate)', async () => {
  const [debt] = await m.dbGetAll('debts');
  await m.updateDebt(debt.id, { is_settled: true, settled_at: new Date().toISOString() });
  await m.unsettledDebt(debt.id);
  const all = await m.dbGetAll('debts');
  assert.equal(all.length, 1, 'same record restored, not duplicated');
  assert.equal(all[0].is_settled, false);
  assert.equal(all[0].person_name, 'أحمد');
  assert.equal(all[0].settled_at, null);
});

await check('fixed expense: update amount via upsertFixedExpense(id, ...)', async () => {
  await m.addFixedExpense('الوقود', 6000, '2026-12');
  const all = await m.dbGetAll('fixed_expenses');
  const fuel = all.find((e) => e.name === 'الوقود');
  await m.upsertFixedExpense(fuel.id, 7500, '2027-01');
  const after = await m.dbGetAll('fixed_expenses');
  assert.equal(after.length, 1);
  assert.equal(Number(after[0].amount), 7500);
  assert.equal(after[0].last_changed_month, '2027-01');
});

await check('fixed expense: rename + delete', async () => {
  const [fuel] = await m.dbGetAll('fixed_expenses');
  await m.renameFixedExpense(fuel.id, 'وقود السيارة');
  let all = await m.dbGetAll('fixed_expenses');
  assert.equal(all[0].name, 'وقود السيارة');
  await m.deleteFixedExpense(fuel.id);
  all = await m.dbGetAll('fixed_expenses');
  assert.equal(all.length, 0);
});

await check('reopen: fresh module instance reads saved rows', async () => {
  // previous tests cleaned up bills; debts/fixed may hold rows from earlier tests
  for (const d of await m.dbGetAll('debts')) await m.deleteDebt(d.id);
  for (const e of await m.dbGetAll('fixed_expenses')) await m.deleteFixedExpense(e.id);
  await m.addBill(BILL({ type: 'rent', period_month: '2026-12', recurrence_months: 1 }));
  await m.addDebt({ direction: 'owed_to_me', person_name: 'سارة', amount: 7000, due_date: '2026-12-20' });
  await m.addFixedExpense('الصحة', 3000, '2026-12');
  const fresh = await loadModules();
  const data = await fresh.loadAll();
  assert.equal(data.bills.length, 1);
  assert.equal(data.bills[0].type, 'rent');
  assert.equal(data.debts.length, 1);
  assert.equal(data.debts[0].person_name, 'سارة');
  assert.equal(data.fixedExpenses.length, 1);
  assert.equal(data.fixedExpenses[0].name, 'الصحة');
});

await check('backup export validates and restores atomically', async () => {
  await m.restoreBackup({
    format: 'dinaro-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      fixedExpenses: [{
        id: 'fx-backup', category: 'custom', name: 'نسخة احتياطية', amount: 1234,
        last_changed_month: '2026-12', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }],
      bills: [{
        id: 'bill-backup', type: 'rent', custom_name: null, icon: null, amount: 9000,
        due_day: 5, reminder_days: 2, recurrence_months: 1, is_paid: false, period_month: '2026-12',
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }],
      debts: [{
        id: 'debt-backup', direction: 'owed_to_me', person_name: 'نور', amount: 500,
        due_date: null, is_settled: false, settled_at: null,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }],
    },
  });

  const exported = await m.createBackup();
  assert.equal(exported.format, 'dinaro-backup');
  assert.equal(exported.data.fixedExpenses.length, 1);
  assert.equal(exported.data.bills.length, 1);
  assert.equal(exported.data.debts.length, 1);
  assert.equal(m.validateBackup(exported), true);
});

await check('invalid backup JSON and schema are rejected', async () => {
  assert.throws(() => m.parseBackup('{bad'), (e) => e.message === 'invalid_json');
  assert.throws(
    () => m.parseBackup(JSON.stringify({ format: 'dinaro-backup', version: 1 })),
    (e) => e.message === 'invalid_backup',
  );
  assert.equal(m.validateBackup({ format: 'dinaro-backup', version: 2 }), false);
});

await check('invalid dates and duplicate IDs are rejected', async () => {
  const backup = await m.createBackup();
  backup.data.debts = [{
    id: 'bad-date',
    direction: 'owed_by_me',
    person_name: 'اختبار',
    amount: 100,
    due_date: '2026-99-99',
    is_settled: false,
    settled_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }];
  assert.equal(m.validateBackup(backup), false);

  backup.data.debts = [
    { ...backup.data.debts[0], due_date: null },
    { ...backup.data.debts[0], due_date: null },
  ];
  assert.equal(m.validateBackup(backup), false);
});

await check('invalid period and last-changed months are rejected', async () => {
  const backup = await m.createBackup();
  backup.data.bills = backup.data.bills.map((bill) => ({ ...bill, period_month: '2026-99' }));
  assert.equal(m.validateBackup(backup), false);

  backup.data.bills = backup.data.bills.map((bill) => ({ ...bill, period_month: '2026-12' }));
  backup.data.fixedExpenses = backup.data.fixedExpenses.map((expense) => ({ ...expense, last_changed_month: '2026-99' }));
  assert.equal(m.validateBackup(backup), false);
});

await check('string recurrence values are rejected', async () => {
  const backup = await m.createBackup();
  backup.data.bills = backup.data.bills.map((bill) => ({
    ...bill,
    recurrence_months: '1',
  }));
  assert.equal(m.validateBackup(backup), false);
});

await check('legacy bills without recurrence default to monthly', async () => {
  const backup = await m.createBackup();
  delete backup.data.bills[0].recurrence_months;
  assert.equal(m.validateBackup(backup), true);
  const normalized = m.parseBackup(JSON.stringify(backup));
  assert.equal(normalized.data.bills[0].recurrence_months, 1);
});

await check('failed restore preserves all existing records', async () => {
  const before = {
    fixedExpenses: await m.dbGetAll('fixed_expenses'),
    bills: await m.dbGetAll('bills'),
    debts: await m.dbGetAll('debts'),
  };
  const invalidBackup = await m.createBackup();
  if (invalidBackup.data.debts.length > 0) {
    invalidBackup.data.debts.push({ ...invalidBackup.data.debts[0] });
  } else {
    invalidBackup.data.debts.push({
      id: 'duplicate-test',
      direction: 'owed_to_me',
      person_name: 'اختبار',
      amount: 10,
      due_date: null,
      is_settled: false,
      settled_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    invalidBackup.data.debts.push({ ...invalidBackup.data.debts[0] });
  }
  assert.throws(
    () => m.parseBackup(JSON.stringify(invalidBackup)),
    (error) => error.message === 'invalid_backup',
  );
  await assert.rejects(
    () => m.restoreBackup(invalidBackup),
    (error) => error.message === 'invalid_backup',
  );
  assert.deepEqual(await m.dbGetAll('fixed_expenses'), before.fixedExpenses);
  assert.deepEqual(await m.dbGetAll('bills'), before.bills);
  assert.deepEqual(await m.dbGetAll('debts'), before.debts);
});

await check('loadAll stays local and preserves data while offline', async () => {
  const before = {
    fixedExpenses: await m.dbGetAll('fixed_expenses'),
    bills: await m.dbGetAll('bills'),
    debts: await m.dbGetAll('debts'),
  };
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('network must not be used by local loading');
  };

  try {
    const data = await m.loadAll();
    assert.equal(fetchCalls, 0);
    assert.deepEqual(data.fixedExpenses, before.fixedExpenses);
    assert.deepEqual(data.bills, before.bills);
    assert.deepEqual(data.debts, before.debts);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
