import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { d1, project } from './test-runtime.mjs';

const runtime = { PARS_ADMIN_USER_ID: 'qa-owner' };
const req = (body, method = 'POST', query = '') => new Request(`https://pars.test/api${query}`, { method, headers: { origin: 'https://pars.test', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const ctx = id => ({ params: Promise.resolve({ id }) });
async function ok(response, status = 200) { const data = await response.json(); assert.equal(response.status, status, JSON.stringify(data)); return data; }
async function fixture() {
  const sqlite = new DatabaseSync(':memory:'); sqlite.exec('PRAGMA foreign_keys = ON');
  const journal = JSON.parse(readFileSync(path.join(project, 'drizzle/meta/_journal.json'), 'utf8'));
  for (const migration of journal.entries) sqlite.exec(readFileSync(path.join(project, `drizzle/${migration.tag}.sql`), 'utf8'));
  runtime.DB = d1(sqlite);
  globalThis.__parsTest = { env: runtime, headers: new Headers({ 'oai-authenticated-user-id': 'qa-owner', 'oai-authenticated-user-email': 'qa@example.test' }) };
  const staff = await import('../app/api/employees/route.ts'), employee = await import('../app/api/employees/[id]/route.ts');
  const payroll = await import('../app/api/payroll/route.ts'), rows = await import('../app/api/payroll/rows/route.ts'), rowItem = await import('../app/api/payroll/rows/[id]/route.ts');
  const overtime = await import('../app/api/overtime/route.ts'), bulk = await import('../app/api/overtime/bulk/route.ts'), overtimeItem = await import('../app/api/overtime/[id]/route.ts');
  const leave = await import('../app/api/absences/route.ts'), leaveItem = await import('../app/api/absences/[id]/route.ts');
  const { currentMonth } = await import('../lib/payroll.ts');
  const { loadMonthlyData } = await import('../lib/load-monthly-data.ts');
  const { activeWorkRows, unlistedActiveEmployees } = await import('../lib/personnel-availability.ts');
  const month = currentMonth();
  const add = async extra => (await ok(await staff.POST(req({ id: crypto.randomUUID(), fullName: 'QA Personel', department: 'Test', hireDate: '2020-01-01', active: true, notes: '', monthlyNetKurus: 3_500_000, internalRateKurus: null, internalRateMode: 'multiplier', internalMultiplierBps: 15000, ...extra })), 201)).employee;
  const get = () => payroll.GET(req(null, 'GET', `?month=${month}`)).then(r => ok(r));
  const patchPerson = async (p, changes) => { const { createdAt, updatedAt, effectiveMonth, ...fields } = p; return (await ok(await employee.PATCH(req({ ...fields, ...changes }, 'PATCH'), ctx(p.id)))).employee; };
  return { sqlite, payroll, rows, rowItem, overtime, bulk, overtimeItem, leave, leaveItem, month, add, get, patchPerson, loadMonthlyData, activeWorkRows, unlistedActiveEmployees };
}

test('screen loading adds missing active staff while preserving snapshots, exclusions, locks, and read-only GET', async () => {
  const f = await fixture(), originalFetch = globalThis.fetch; let syncCalls = 0;
  globalThis.fetch = async (url, init = {}) => {
    const request = new Request(new URL(url, 'https://pars.test'), { ...init, headers: { ...Object.fromEntries(new Headers(init.headers)), origin: 'https://pars.test' } });
    if (request.method === 'GET') return f.payroll.GET(request);
    syncCalls++; return f.rows.POST(request);
  };
  try {
    let first = await f.add({ fullName: 'QA İlk' });
    const excluded = await f.add({ fullName: 'QA Dönem dışı' });
    let data = await ok(await f.payroll.POST(req({ month: f.month })), 201);
    const firstRow = data.rows.find(r => r.employeeId === first.id), excludedRow = data.rows.find(r => r.employeeId === excluded.id);
    const changeRow = async (row, changes) => ok(await f.rowItem.PATCH(req({ action: 'update', month: f.month, periodVersion: data.period.version, monthlyNetKurus: 3_500_000, internalRateKurus: null, internalRateMode: 'multiplier', internalMultiplierBps: 15000, bonusKurus: 0, included: true, notes: '', ...changes }, 'PATCH'), ctx(row.id)));
    data = await changeRow(firstRow, { monthlyNetKurus: 3_750_000, internalMultiplierBps: 20000, bonusKurus: 12345, notes: 'Aya özel' });
    data = await changeRow(excludedRow, { included: false, notes: 'Elle çıkarıldı' });
    const preserved = data.rows.find(r => r.id === firstRow.id);
    first = await f.patchPerson(first, { monthlyNetKurus: 4_500_000 });
    const newcomer = await f.add({ fullName: 'QA Yeni' }), inactive = await f.add({ fullName: 'QA Pasif', active: false });
    const next = new Date(`${f.month}-15T12:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1);
    const future = await f.add({ fullName: 'QA Gelecek', hireDate: `${next.toISOString().slice(0, 7)}-01` });
    const before = await f.get();
    assert.equal(before.rows.length, 2, 'GET must not write a financial snapshot');
    assert.deepEqual(f.unlistedActiveEmployees(before).map(e => e.id), [newcomer.id]);
    data = await f.loadMonthlyData(f.month);
    assert.equal(syncCalls, 1); assert.equal(data.rows.length, 3);
    assert.deepEqual(data.rows.find(r => r.id === firstRow.id), preserved);
    assert.equal(data.rows.find(r => r.id === excludedRow.id).included, false);
    assert.equal(data.rows.find(r => r.employeeId === newcomer.id).monthlyNetKurus, newcomer.monthlyNetKurus);
    assert.ok(!data.rows.some(r => [inactive.id, future.id].includes(r.employeeId)));
    assert.deepEqual(new Set(f.activeWorkRows(data).map(r => r.employeeId)), new Set([first.id, newcomer.id]));
    const version = data.period.version;
    assert.equal((await f.loadMonthlyData(f.month)).period.version, version); assert.equal(syncCalls, 1);
    await ok(await f.rows.POST(req({ action: 'sync-active', month: f.month, periodVersion: version })));
    assert.equal((await f.get()).period.version, version, 'repeat synchronization is a no-op');
    data = await ok(await f.payroll.PATCH(req({ action: 'lock', month: f.month, periodVersion: version }, 'PATCH')));
    const lockedVersion = data.period.version, later = await f.add({ fullName: 'QA Kilitten sonra' });
    data = await f.loadMonthlyData(f.month);
    assert.equal(data.period.version, lockedVersion); assert.ok(!data.rows.some(r => r.employeeId === later.id));
    assert.equal((await f.rows.POST(req({ action: 'sync-active', month: f.month, periodVersion: lockedVersion }))).status, 409);
    await ok(await f.payroll.PATCH(req({ action: 'unlock', month: f.month, periodVersion: lockedVersion }, 'PATCH')));
    await f.patchPerson(inactive, { active: true }); data = await f.loadMonthlyData(f.month);
    assert.ok(data.rows.some(r => r.employeeId === later.id)); assert.ok(f.activeWorkRows(data).some(r => r.employeeId === inactive.id));
    assert.equal(data.rows.find(r => r.id === excludedRow.id).included, false); assert.deepEqual(data.rows.find(r => r.id === firstRow.id), preserved);
    globalThis.__parsTest.headers = new Headers();
    assert.equal((await f.rows.POST(req({ action: 'sync-active', month: f.month, periodVersion: data.period.version }))).status, 401);
  } finally { globalThis.fetch = originalFetch; f.sqlite.close(); delete globalThis.__parsTest; }
});

test('inactive work and leave writes are rejected, including stale bulk requests and deactivation races, while history can be cancelled', async () => {
  const f = await fixture();
  try {
    let person = await f.add(); const other = await f.add({ fullName: 'QA Diğer' });
    let data = await ok(await f.payroll.POST(req({ month: f.month })), 201);
    const rowId = data.rows.find(r => r.employeeId === person.id).id, otherRow = data.rows.find(r => r.employeeId === other.id).id;
    const draft = (kind = 'internal') => ({ id: crypto.randomUUID(), month: f.month, periodVersion: data.period.version, rowId, workDate: `${f.month}-01`, kind, minutes: kind === 'internal' ? 60 : 0, ...(kind === 'field' ? { fieldDayAmountKurus: 123456 } : {}), note: 'QA' });
    const leaveDraft = () => ({ id: crypto.randomUUID(), month: f.month, periodVersion: data.period.version, rowId, absenceDate: `${f.month}-01`, kind: 'paid_leave', dayUnits: 1, note: 'QA' });
    data = await ok(await f.overtime.POST(req(draft())), 201); const entry = data.entries[0];
    data = await ok(await f.leave.POST(req(leaveDraft())), 201); const leave = data.absences[0];
    const total = data.rows.find(r => r.id === rowId).totalKurus;
    person = await f.patchPerson(person, { active: false }); data = await f.get();
    assert.equal(data.rows.find(r => r.id === rowId).totalKurus, total); assert.ok(!f.activeWorkRows(data).some(r => r.id === rowId));
    const unchanged = () => [f.sqlite.prepare('SELECT version FROM payroll_periods WHERE month=?').get(f.month).version, ...['overtime_entries', 'absence_entries', 'payroll_audit'].map(table => f.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n)];
    const before = unchanged();
    for (const kind of ['internal', 'field']) assert.match((await ok(await f.overtime.POST(req(draft(kind))), 409)).error, /Pasif/);
    assert.match((await ok(await f.leave.POST(req(leaveDraft())), 409)).error, /Pasif/);
    const bulkDraft = () => { const { rowId: ignored, ...body } = draft('field'); return { ...body, rowIds: [rowId, otherRow] }; };
    assert.match((await ok(await f.bulk.POST(req(bulkDraft())), 409)).error, /pasif/);
    assert.equal((await f.overtimeItem.PATCH(req({ action: 'update', month: f.month, periodVersion: data.period.version, entryVersion: entry.version, workDate: entry.workDate, minutes: 120, note: 'Yeni süre' }, 'PATCH'), ctx(entry.id))).status, 409);
    assert.equal((await f.leaveItem.PATCH(req({ action: 'update', month: f.month, periodVersion: data.period.version, entryVersion: leave.version, absenceDate: leave.absenceDate, kind: 'unpaid_leave', dayUnits: 1, note: 'Yeni tür' }, 'PATCH'), ctx(leave.id))).status, 409);
    assert.deepEqual(unchanged(), before);
    data = await ok(await f.overtimeItem.PATCH(req({ action: 'void', month: f.month, periodVersion: data.period.version, entryVersion: entry.version, reason: 'Yanlış eski kayıt' }, 'PATCH'), ctx(entry.id)));
    data = await ok(await f.leaveItem.PATCH(req({ action: 'void', month: f.month, periodVersion: data.period.version, entryVersion: leave.version, reason: 'Yanlış eski kayıt' }, 'PATCH'), ctx(leave.id)));
    assert.ok(data.entries[0].voidedAt && data.absences[0].voidedAt);
    person = await f.patchPerson(person, { active: true });
    for (const [route, body, transactionNumber] of [[f.overtime, () => draft('field'), 1], [f.leave, leaveDraft, 1], [f.bulk, bulkDraft, 2]]) {
      f.sqlite.prepare('UPDATE employees SET active=1 WHERE id=?').run(person.id);
      const beforeRace = unchanged(), base = d1(f.sqlite); let calls = 0;
      runtime.DB = { ...base, async batch(statements) {
        if (++calls === transactionNumber) f.sqlite.prepare('UPDATE employees SET active=0 WHERE id=?').run(person.id);
        return base.batch(statements);
      } };
      assert.equal((await route.POST(req(body()))).status, 409, 'deactivation after preflight must block the atomic write');
      assert.deepEqual(unchanged(), beforeRace, 'no partial row, audit or version increment'); runtime.DB = base;
    }
    f.sqlite.prepare('UPDATE employees SET active=1 WHERE id=?').run(person.id);
    data = await ok(await f.overtime.POST(req(draft('field'))), 201);
    assert.equal(data.entries.find(e => !e.voidedAt).amountKurus, 123456); assert.ok(f.activeWorkRows(data).some(r => r.id === rowId));
  } finally { f.sqlite.close(); delete globalThis.__parsTest; }
});
