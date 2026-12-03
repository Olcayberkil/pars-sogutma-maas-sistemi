import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {d1,project} from './test-runtime.mjs';
import {backupFixture,personId} from './backup-fixture.mjs';
const {TABLES,tableColumns,validateBackup,backupDigest}=await import('../lib/backup-format.ts');
const sharedEnv={};globalThis.__parsTest={env:sharedEnv,headers:new Headers()};
const exportRoute=await import('../app/api/backups/route.ts'),statusRoute=await import('../app/api/backups/status/route.ts'),previewRoute=await import('../app/api/backups/preview/route.ts'),restoreRoute=await import('../app/api/backups/restore/route.ts'),historyRoute=await import('../app/api/backups/history/[id]/route.ts');
const payroll=await import('../app/api/payroll/route.ts'),personItem=await import('../app/api/employees/[id]/route.ts'),overtimeItem=await import('../app/api/overtime/[id]/route.ts');
const url='https://pars.test/api/backups';
const get=new Request(url);
const post=body=>new Request(url,{method:'POST',headers:{origin:'https://pars.test','content-type':'application/json'},body:JSON.stringify(body)});
const ctx=id=>({params:Promise.resolve({id})});
const ok=async response=>{const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body;};
const patch=body=>new Request(url,{method:'PATCH',headers:{origin:'https://pars.test','content-type':'application/json'},body:JSON.stringify(body)});
function setup(data=backupFixture()){
 data=validateBackup(data);
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 const journal=JSON.parse(readFileSync(path.join(project,'drizzle/meta/_journal.json'),'utf8'));for(const migration of journal.entries)sqlite.exec(readFileSync(path.join(project,`drizzle/${migration.tag}.sql`),'utf8'));
 for(const table of TABLES){const cols=tableColumns(table);for(const row of data.tables[table])sqlite.prepare(`INSERT INTO ${table}(${cols.join(',')})VALUES(${cols.map(()=>'?').join(',')})`).run(...cols.map(col=>row[col]));}
 sqlite.prepare('INSERT INTO app_config(key,value)VALUES(?,?)').run('administrator_user_id','owner');sqlite.prepare('INSERT INTO app_config(key,value)VALUES(?,?)').run('administrator_binding','protected-owner-binding');
 Object.assign(sharedEnv,{DB:d1(sqlite),PARS_ADMIN_USER_ID:'owner'});globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'qa@example.test'});return{sqlite,env:sharedEnv,close(){sqlite.close();sharedEnv.DB=undefined;globalThis.__parsTest.headers=new Headers();}};
}
async function prepare(candidate){return ok(await previewRoute.POST(post({backup:candidate})));}
const restoreInput=(backup,preview,id=crypto.randomUUID())=>({backup,digest:preview.digest,expectedRevision:preview.expectedRevision,operationId:id,confirmation:'GERİ YÜKLE'});
async function exported(){return validateBackup(await ok(await exportRoute.GET(get)));}
test('backup endpoints are owner-only, CSRF guarded, bounded and previews never mutate records',async()=>{
 const{sqlite,close}=setup();try{
  const revision=sqlite.prepare('SELECT revision FROM backup_state').get().revision;
  globalThis.__parsTest.headers=new Headers();for(const route of[exportRoute,statusRoute])assert.equal((await route.GET(get)).status,401);
  globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'other','oai-authenticated-user-email':'other@example.test'});assert.equal((await exportRoute.GET(get)).status,403);assert.equal((await restoreRoute.POST(post({}))).status,403);
  globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'qa@example.test'});
  const cross=new Request(url,{method:'POST',headers:{origin:'https://foreign.test'},body:'{}'});assert.equal((await restoreRoute.POST(cross)).status,403);
  const response=await exportRoute.GET(get);assert.match(response.headers.get('cache-control'),/no-store/);const data=await response.json();assert.deepEqual(Object.keys(data.tables).sort(),[...TABLES].sort());assert.ok(!JSON.stringify(data).includes('protected-owner-binding'));
  const preview=await prepare(data);assert.equal(preview.expectedRevision,revision);assert.ok(preview.differences.every(x=>!x.added&&!x.changed&&!x.removed));assert.equal(sqlite.prepare('SELECT revision FROM backup_state').get().revision,revision);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,0);
  const foreign=structuredClone(data);foreign.siteId='foreign';assert.equal((await previewRoute.POST(post({backup:foreign}))).status,400);
  const invalid=restoreInput(data,preview);invalid.confirmation='yes';assert.equal((await restoreRoute.POST(post(invalid))).status,400);
  const corrupted=restoreInput(data,preview);corrupted.backup.tables.employees[0].full_name='Changed after preview';assert.equal((await restoreRoute.POST(post(corrupted))).status,400);
  const oversized=new Request(url,{method:'POST',headers:{origin:new URL(url).origin},body:' '.repeat(4*1024*1024+65537)});assert.equal((await previewRoute.POST(oversized)).status,413);
  assert.equal((await historyRoute.GET(get,ctx(crypto.randomUUID()))).status,404);assert.equal(sqlite.prepare('SELECT revision FROM backup_state').get().revision,revision);
 }finally{close();}
});
test('restore replaces every business table atomically, keeps identity and full recovery history, rebases stale clients and safely retries',async()=>{
 const fixture=backupFixture();fixture.tables.payroll_audit[0].detail='x'.repeat(63800)+'😀'.repeat(70000);
 const{sqlite,close}=setup(fixture);try{
  const saved=await exported(),beforeCalculation=await ok(await payroll.GET(new Request('https://pars.test/api/payroll?month=2026-11')));
  assert.equal(beforeCalculation.rows[0].totalKurus,4625000);assert.equal(beforeCalculation.rows[0].remainingKurus,2125000);
  sqlite.exec("UPDATE employees SET full_name='QA Sonradan değişti',version=version+1;UPDATE payroll_rows SET bonus_kurus=123000;UPDATE payroll_periods SET version=90 WHERE month='2026-11';INSERT INTO employees(id,full_name,hire_date,mutation_key,created_at,updated_at)VALUES('later','QA Sonradan eklendi','2020-01-01','later-key','','');");
  const beforeRestore=await exported(),preview=await prepare(saved);assert.equal(preview.differences.find(x=>x.table==='employees').removed,1);
  const oldEmployee=beforeRestore.tables.employees.find(x=>x.id===personId),oldPeriod=90,oldOvertime=7;
  const input=restoreInput(saved,preview);let result=await ok(await restoreRoute.POST(post(input)));assert.equal(result.repeated,false);
  const after=await exported();assert.deepEqual(after.tables.wage_terms,saved.tables.wage_terms);assert.deepEqual(after.tables.payroll_rows,saved.tables.payroll_rows);assert.deepEqual(after.tables.payroll_audit,saved.tables.payroll_audit);assert.equal(after.tables.employees.length,2);
  for(const table of['employees','payroll_periods','overtime_entries','settlement_entries','absence_entries'])assert.ok(after.tables[table].every(row=>row.version>90));
  assert.notEqual(after.tables.employees[0].mutation_key,saved.tables.employees[0].mutation_key);assert.equal(sqlite.prepare("SELECT value FROM app_config WHERE key='administrator_user_id'").get().value,'owner');assert.equal(sqlite.prepare("SELECT value FROM app_config WHERE key='administrator_binding'").get().value,'protected-owner-binding');
  const nowCalculation=await ok(await payroll.GET(new Request('https://pars.test/api/payroll?month=2026-11')));assert.equal(nowCalculation.rows[0].totalKurus,beforeCalculation.rows[0].totalKurus);assert.equal(nowCalculation.rows[0].remainingKurus,beforeCalculation.rows[0].remainingKurus);assert.equal(nowCalculation.entries.length,3);assert.equal(nowCalculation.absences.length,3);
  assert.equal((await payroll.PATCH(patch({action:'lock',month:'2026-11',periodVersion:oldPeriod}))).status,409);
  assert.equal((await overtimeItem.PATCH(patch({action:'void',month:'2026-11',periodVersion:nowCalculation.period.version,entryVersion:oldOvertime,reason:'Eski sekme'}),ctx('ot-1'))).status,409);
  assert.equal((await personItem.PATCH(patch({id:personId,version:oldEmployee.version,fullName:'QA Eski sekme',department:'',hireDate:'2020-01-01',active:true,notes:'',monthlyNetKurus:4500000,internalRateKurus:null,internalRateMode:'multiplier',internalMultiplierBps:20000}),ctx(personId))).status,409);
  const recovery=await ok(await historyRoute.GET(get,ctx(input.operationId)));assert.deepEqual(recovery.tables,beforeRestore.tables);const recoveryBefore=sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshot_chunks').get().n;assert.ok(recoveryBefore>1);
  sqlite.exec("UPDATE employees SET notes='Post-restore update' WHERE id='legacy-opaque-id'");const touched=await exported();result=await ok(await restoreRoute.POST(post(input)));assert.equal(result.repeated,true);assert.deepEqual((await exported()).tables,touched.tables);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,1);
  const undoPreview=await prepare(recovery);await ok(await restoreRoute.POST(post(restoreInput(recovery,undoPreview))));const undone=await exported();assert.equal(undone.tables.employees.length,3);assert.equal(undone.tables.employees.find(x=>x.id===personId).full_name,'QA Sonradan değişti');assert.equal(undone.tables.payroll_rows[0].bonus_kurus,123000);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,2);
  assert.equal((await ok(await statusRoute.GET(get))).recoveryPoints.length,2);assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{close();}
});
test('writes after preview and a race at the transaction guard cannot overwrite current data',async()=>{
 const{sqlite,env,close}=setup();try{
  const candidate=await exported();const preview=await prepare(candidate);sqlite.exec("UPDATE employees SET notes='new live change' WHERE id='legacy-opaque-id'");assert.equal((await restoreRoute.POST(post(restoreInput(candidate,preview)))).status,409);
  const fresh=await prepare(candidate),base=d1(sqlite);let restorePrepared=false;
  env.DB={...base,prepare(sql){if(sql.startsWith('UPDATE backup_state SET revision = revision + 1'))restorePrepared=true;return base.prepare(sql);},async batch(statements){if(restorePrepared){restorePrepared=false;sqlite.exec("UPDATE employees SET notes='concurrent winner' WHERE id='legacy-opaque-id'");}return base.batch(statements);}};
  assert.equal((await restoreRoute.POST(post(restoreInput(candidate,fresh)))).status,409);env.DB=base;
  assert.equal(sqlite.prepare("SELECT notes FROM employees WHERE id='legacy-opaque-id'").get().notes,'concurrent winner');assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,0);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM employees').get().n,2);assert.equal(sqlite.prepare('SELECT mutation_key FROM backup_state').get().mutation_key,'');
 }finally{close();}
});
test('a failed SQL write rolls back deletion, imports, revision and automatic snapshot together',async()=>{
 const{sqlite,close}=setup();try{
  const candidate=await exported();candidate.tables.payroll_rows[0].bonus_kurus=99900;const preview=await prepare(candidate),before=await exported();const revision=sqlite.prepare('SELECT revision FROM backup_state').get().revision;
  sqlite.exec("CREATE TRIGGER simulate_storage_failure BEFORE INSERT ON settlement_entries BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END;");
  assert.equal((await restoreRoute.POST(post(restoreInput(candidate,preview)))).status,500);assert.deepEqual((await exported()).tables,before.tables);assert.equal(sqlite.prepare('SELECT revision FROM backup_state').get().revision,revision);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,0);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshot_chunks').get().n,0);assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{close();}
});
test('removed periods recreated after restore cannot reuse a stale browser version, even after an empty restore',async()=>{
 const{sqlite,close}=setup();try{
  const candidate=await exported();candidate.tables.payroll_periods=candidate.tables.payroll_periods.filter(x=>x.month==='2026-10');
  for(const table of['payroll_rows','overtime_entries','settlement_entries','absence_entries','payroll_audit'])candidate.tables[table]=[];
  await ok(await restoreRoute.POST(post(restoreInput(candidate,await prepare(candidate)))));
  const floor=sqlite.prepare('SELECT version_floor FROM backup_state').get().version_floor;assert.ok(floor>9);
  const response=await payroll.POST(post({month:'2026-11'}));assert.equal(response.status,201);const month=await response.json();assert.ok(month.period.version>=floor);
  assert.equal((await payroll.PATCH(patch({action:'lock',month:'2026-11',periodVersion:9}))).status,409);
  const empty=structuredClone(candidate);for(const table of TABLES)empty.tables[table]=[];
  await ok(await restoreRoute.POST(post(restoreInput(empty,await prepare(empty)))));
  const nextFloor=sqlite.prepare('SELECT version_floor FROM backup_state').get().version_floor;assert.ok(nextFloor>floor);
  sqlite.exec("INSERT INTO employees(id,full_name,hire_date,mutation_key,created_at,updated_at)VALUES('new','QA Yeni kayıt','2020-01-01','new-key','','');");
  assert.equal(sqlite.prepare("SELECT version FROM employees WHERE id='new'").get().version,nextFloor);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM backup_snapshots').get().n,2);
 }finally{close();}
});
