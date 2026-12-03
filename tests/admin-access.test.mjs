import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { d1, project } from './test-runtime.mjs';

test('owner recovery rejects arbitrary visitors, replaces no records, binds exactly once and survives restart', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'pars-admin-access-'));
  const databasePath = path.join(directory, 'access.sqlite');
  let sqlite = new DatabaseSync(databasePath);
  const migrations=JSON.parse(readFileSync(path.join(project,'drizzle/meta/_journal.json'),'utf8')); for(const migration of migrations.entries) sqlite.exec(readFileSync(path.join(project,`drizzle/${migration.tag}.sql`),'utf8'));
  sqlite.prepare("INSERT INTO app_config (key,value) VALUES ('owner_user_id',?)").run('legacy-unrelated-visitor');
  const fixtureId = crypto.randomUUID();
  sqlite.prepare("INSERT INTO employees (id,full_name,department,hire_date,active,notes,version,mutation_key,created_at,updated_at) VALUES (?, 'Existing QA person', '', '2020-01-01', 1, '', 1, 'fixture', '', '')").run(fixtureId);
  const runtime = { DB:d1(sqlite) };
  globalThis.__parsTest = {env:runtime,headers:new Headers()};
  const collection = await import('../app/api/employees/route.ts');
  const request = (method='GET', body, origin='https://pars.test') => new Request('https://pars.test/api/employees', {method,headers:{origin,'content-type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})});
  const signIn = (id,email) => { globalThis.__parsTest.headers = new Headers({'oai-authenticated-user-id':id,'oai-authenticated-user-email':email}); };
  const getConfig = key => sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key)?.value;
  try {
    assert.equal((await collection.GET(request())).status,401);
    signIn('legacy-unrelated-visitor','other@example.test');
    assert.equal((await collection.GET(request())).status,503); // Missing config never captures a visitor.
    assert.equal(getConfig('administrator_user_id'),undefined);
    runtime.PARS_OWNER_BOOTSTRAP_EMAIL = '  OWNER@example.test ';
    assert.equal((await collection.GET(request())).status,403);
    assert.equal(getConfig('administrator_user_id'),undefined);
    signIn('correct-site-owner','owner@example.test');
    assert.equal((await collection.POST(request('POST',{},'https://foreign.test'))).status,403);
    assert.equal(getConfig('administrator_user_id'),undefined); // CSRF fails before provisioning.
    let response = await collection.GET(request());
    assert.equal(response.status,200);
    assert.equal((await response.json()).employees[0].id,fixtureId);
    assert.equal(getConfig('administrator_user_id'),'correct-site-owner');
    assert.equal(getConfig('owner_user_id'),'legacy-unrelated-visitor'); // Retained for diagnosis.
    assert.equal(JSON.parse(getConfig('administrator_binding')).userId,'correct-site-owner');
    const binding = getConfig('administrator_binding');
    await Promise.all([collection.GET(request()),collection.GET(request())]);
    assert.equal(getConfig('administrator_binding'),binding);
    signIn('other-identity','owner@example.test'); // Same email cannot rebind a claimed ID.
    assert.equal((await collection.GET(request())).status,403);
    signIn('legacy-unrelated-visitor','owner@example.test');
    assert.equal((await collection.GET(request())).status,403);
    assert.equal(getConfig('administrator_user_id'),'correct-site-owner');
    delete runtime.PARS_OWNER_BOOTSTRAP_EMAIL;
    sqlite.close(); sqlite = new DatabaseSync(databasePath); runtime.DB = d1(sqlite);
    signIn('correct-site-owner','changed-display-email@example.test');
    assert.equal((await collection.GET(request())).status,200); // Stable ID, not mutable display email.
    runtime.PARS_ADMIN_USER_ID = 'explicitly-configured-owner';
    assert.equal((await collection.GET(request())).status,403);
    signIn('explicitly-configured-owner','owner@example.test');
    assert.equal((await collection.GET(request())).status,200);
    signIn('third-person','someone@example.test');
    assert.equal((await collection.GET(request())).status,403);
    assert.equal(sqlite.prepare('SELECT count(*) AS count FROM employees').get().count,1);
    assert.equal(getConfig('administrator_user_id'),'correct-site-owner');
  } finally { sqlite.close(); rmSync(directory,{recursive:true,force:true}); delete globalThis.__parsTest; }
});
