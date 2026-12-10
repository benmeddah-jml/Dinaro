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
      contents: `export * from '/home/project/src/lib/localStore.ts'; export { dbGetAll } from '/home/project/src/lib/db.ts';`,
      loader: 'ts',
      resolveDir: '/home/project/src/lib',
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
