import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

test('production server supports LAN login, shared persistent payroll, active staff guards, CSRF and logout', { timeout: 90000 }, async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'pars-http-'));
  process.env.PARS_DATA_DIR = folder;
  const { setAdministrator } = await import('../lib/local-auth.mjs');
  const { getSqlite } = await import('../lib/local-db.mjs');
  setAdministrator('qa-office', 'QA office HTTP passphrase 123'); getSqlite().close(); delete globalThis[Symbol.for('pars.local.database')];
  const reservation = net.createServer(); await new Promise(resolve => reservation.listen(0, '0.0.0.0', resolve));
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  let child, output = '';
  function start() {
    child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '0.0.0.0', '--port', String(port)], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { output += chunk; });
    return child;
  }
  async function ready() {
    for (let n = 0; n < 100; n++) {
      if (child.exitCode !== null) throw new Error('Server stopped: ' + output);
      try { if ((await fetch(base + '/giris')).status === 200) return; } catch {}
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error('Server did not start: ' + output);
  }
  async function stop() { if (child && child.exitCode === null) { const closed = new Promise(resolve => child.once('exit', resolve)); child.kill('SIGTERM'); await closed; } }
  const request = (url, cookie, method = 'GET', body, origin = base) => fetch(url.startsWith('http') ? url : base + url, { method, headers: { ...(cookie ? { cookie } : {}), origin, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'manual' });
  async function ok(response, status = 200) { const value = await response.json(); assert.equal(response.status, status, JSON.stringify(value)); return value; }
  async function login(origin = base) {
    const response = await request(origin + '/api/auth/login', null, 'POST', { username: 'qa-office', password: 'QA office HTTP passphrase 123' }, origin);
    await ok(response); const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=strict/i); return cookie.split(';')[0];
  }
  try {
    start(); await ready();
    assert.equal((await request('/api/employees')).status, 401);
    assert.equal((await fetch(base + '/api/employees', { headers: { 'oai-authenticated-user-id': 'local-admin', 'oai-authenticated-user-email': 'forged@example.test' } })).status, 401);
    assert.equal((await request('/api/auth/login', null, 'POST', { username: 'qa-office', password: 'bad' })).status, 401);
    assert.equal((await request('/api/auth/login', null, 'POST', { username: 'qa-office', password: 'bad' }, 'null')).status, 403);
    const cookieA = await login(), cookieB = await login(); assert.notEqual(cookieA, cookieB);
    assert.deepEqual((await ok(await request('/api/employees', cookieA))).employees, []);
    const person = { id: crypto.randomUUID(), fullName: 'QA Ortak kayıt', department: 'Test', hireDate: '2020-01-01', active: true, notes: '', monthlyNetKurus: 3_500_000, internalRateKurus: null, internalRateMode: 'multiplier', internalMultiplierBps: 15000 };
    assert.equal((await request('/api/employees', cookieA, 'POST', person, 'https://foreign.test')).status, 403);
    await ok(await request('/api/employees', cookieA, 'POST', person), 201);
    assert.equal((await ok(await request('/api/employees', cookieB))).employees[0].fullName, person.fullName);
    {
      const lan = `http://localhost:${port}`, lanCookie = await login(lan);
      assert.equal((await ok(await request(lan + '/api/employees', lanCookie, 'GET', null, lan))).employees[0].id, person.id);
      await ok(await request(lan + '/api/employees/' + person.id, lanCookie, 'PATCH', { ...person, version: 1, notes: 'LAN güncelleme' }, lan));
    }
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const canonicalMonth = parts.find(p => p.type === 'year').value + '-' + parts.find(p => p.type === 'month').value;
    let data = await ok(await request('/api/payroll', cookieA, 'POST', { month: canonicalMonth }), 201);
    const newcomer = { ...person, id: crypto.randomUUID(), fullName: 'QA Yeni kişi' };
    await ok(await request('/api/employees', cookieA, 'POST', newcomer), 201);
    assert.equal((await ok(await request(`/api/payroll?month=${canonicalMonth}`, cookieA))).rows.length, 1);
    data = await ok(await request('/api/payroll/rows', cookieB, 'POST', { action: 'sync-active', month: canonicalMonth, periodVersion: data.period.version }));
    assert.equal(data.rows.length, 2);
    const row = data.rows.find(r => r.employeeId === newcomer.id);
    data = await ok(await request('/api/overtime', cookieA, 'POST', { id: crypto.randomUUID(), month: canonicalMonth, periodVersion: data.period.version, rowId: row.id, workDate: `${canonicalMonth}-01`, kind: 'field', minutes: 0, fieldDayAmountKurus: 123456, note: 'QA' }), 201);
    assert.equal(data.rows.find(r => r.id === row.id).fieldAmountKurus, 123456);
    await ok(await request('/api/employees/' + newcomer.id, cookieA, 'PATCH', { ...newcomer, version: 1, active: false }));
    assert.equal((await request('/api/absences', cookieB, 'POST', { id: crypto.randomUUID(), month: canonicalMonth, periodVersion: data.period.version, rowId: row.id, absenceDate: `${canonicalMonth}-01`, kind: 'paid_leave', dayUnits: 1, note: 'QA' })).status, 409);
    const backup = await ok(await request('/api/backups', cookieA)); assert.equal(backup.tables.employees.length, 2);
    const preview = await ok(await request('/api/backups/preview', cookieA, 'POST', { backup }));
    await ok(await request('/api/backups/restore', cookieA, 'POST', { backup, digest: preview.digest, expectedRevision: preview.expectedRevision, operationId: crypto.randomUUID(), confirmation: 'GERİ YÜKLE' }));
    assert.equal((await ok(await request('/api/employees', cookieB))).employees.length, 2, 'restoring business data preserves local sessions');
    await stop(); start(); await ready();
    assert.equal((await ok(await request('/api/employees', cookieB))).employees.length, 2);
    assert.equal((await request('/api/auth/logout', cookieA, 'POST', {})).status, 303);
    assert.equal((await request('/api/employees', cookieA)).status, 401);
    assert.equal((await request('/api/employees', cookieB)).status, 200);
  } finally { await stop(); delete process.env.PARS_DATA_DIR; rmSync(folder, { recursive: true, force: true }); }
});
