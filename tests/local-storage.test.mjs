import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('local SQLite keeps atomic batches and durable data; password sessions expire, revoke and throttle', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'pars-local-storage-'));
  process.env.PARS_DATA_DIR = folder;
  const { getLocalDb, getSqlite } = await import('../lib/local-db.mjs');
  const { hasAdministrator, setAdministrator, signIn, readSession, signOut } = await import('../lib/local-auth.mjs');
  try {
    const db = getLocalDb();
    assert.equal(hasAdministrator(), false);
    assert.throws(() => setAdministrator('qa', 'short'));
    setAdministrator('qa-admin', 'QA local test passphrase 123');
    assert.equal(hasAdministrator(), true);
    assert.equal(signIn('qa-admin', 'wrong').ok, false);
    const a = signIn('qa-admin', 'QA local test passphrase 123'), b = signIn('qa-admin', 'QA local test passphrase 123');
    assert.ok(a.ok && b.ok); assert.notEqual(a.token, b.token);
    assert.equal(readSession(a.token).userId, 'local-admin');
    assert.equal(readSession('forged-token'), null);
    assert.ok(!JSON.stringify(getSqlite().prepare('SELECT * FROM local_admin').get()).includes('QA local test passphrase'));
    assert.ok(!JSON.stringify(getSqlite().prepare('SELECT * FROM local_sessions').all()).includes(a.token));
    await db.prepare('INSERT INTO app_config(key,value) VALUES (?,?)').bind('qa-existing', 'kept').run();
    await assert.rejects(db.batch([
      db.prepare('INSERT INTO app_config(key,value) VALUES (?,?)').bind('qa-rollback', 'must disappear'),
      db.prepare('INSERT INTO app_config(key,value) VALUES (?,?)').bind('qa-existing', 'duplicate'),
    ]));
    assert.equal(await db.prepare('SELECT value FROM app_config WHERE key=?').bind('qa-rollback').first(), null);
    assert.equal((await getLocalDb().prepare('SELECT value FROM app_config WHERE key=?').bind('qa-existing').first()).value, 'kept');
    signOut(a.token); assert.equal(readSession(a.token), null); assert.ok(readSession(b.token));
    getSqlite().prepare('UPDATE local_sessions SET expires_at=0').run(); assert.equal(readSession(b.token), null);
    for (let i = 0; i < 8; i++) assert.equal(signIn('qa-admin', 'wrong').ok, false);
    assert.equal(signIn('qa-admin', 'QA local test passphrase 123').status, 429);
    setAdministrator('qa-admin', 'QA replacement passphrase 456');
    assert.equal(readSession(b.token), null); assert.equal(signIn('qa-admin', 'QA replacement passphrase 456').ok, true);
  } finally { getSqlite().close(); delete globalThis[Symbol.for('pars.local.database')]; delete process.env.PARS_DATA_DIR; rmSync(folder, { recursive: true, force: true }); }
});
