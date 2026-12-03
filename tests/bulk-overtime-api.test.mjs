import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { d1, project } from './test-runtime.mjs';

test('bulk overtime is atomic, personal, retry safe, version guarded and individually correctable',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'pars-bulk-'));const file=path.join(dir,'db.sqlite');let sqlite=new DatabaseSync(file);sqlite.exec('PRAGMA foreign_keys=ON');
 const journal=JSON.parse(readFileSync(path.join(project,'drizzle/meta/_journal.json'),'utf8'));for(const migration of journal.entries)sqlite.exec(readFileSync(path.join(project,`drizzle/${migration.tag}.sql`),'utf8'));
 const RealDate=Date;class FixtureDate extends RealDate {constructor(...args){super(...(args.length?args:['2026-11-05T12:00:00Z']));}static now(){return new RealDate('2026-11-05T12:00:00Z').getTime();}}globalThis.Date=FixtureDate;
 const runtime={DB:d1(sqlite),PARS_ADMIN_USER_ID:'qa-owner'};globalThis.__parsTest={env:runtime,headers:new Headers()};
 const personnel=await import('../app/api/employees/route.ts'),payroll=await import('../app/api/payroll/route.ts'),bulk=await import('../app/api/overtime/bulk/route.ts'),rowItem=await import('../app/api/payroll/rows/[id]/route.ts'),workItem=await import('../app/api/overtime/[id]/route.ts'),absences=await import('../app/api/absences/route.ts');
 const month='2026-11';let data;
 const request=(body,origin='https://pars.test')=>new Request('https://pars.test/api/overtime/bulk',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
 const context=id=>({params:Promise.resolve({id})});
 const accept=async(response,status=200)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;};
 const load=async()=>{data=await accept(await payroll.GET(new Request(`https://pars.test/api/payroll?month=${month}`)));return data;};
 const auditCount=()=>sqlite.prepare('SELECT count(*) AS n FROM payroll_audit').get().n;
 const count=()=>sqlite.prepare('SELECT count(*) AS n FROM overtime_entries').get().n;
 const make=(ids,changes={})=>({id:crypto.randomUUID(),month,periodVersion:data?.period.version??1,rowIds:ids,workDate:`${month}-01`,kind:'internal',minutes:120,note:'QA toplu çalışma',...changes});
 const employee=(name,changes={})=>({id:crypto.randomUUID(),fullName:name,department:'QA',hireDate:'2020-01-01',active:true,notes:'',monthlyNetKurus:4500000,internalRateKurus:null,internalRateMode:'multiplier',internalMultiplierBps:20000,...changes});
 const a=employee('QA A'),b=employee('QA B',{monthlyNetKurus:3500000,internalMultiplierBps:15000}),c=employee('QA C',{monthlyNetKurus:null,internalMultiplierBps:null}),d=employee('QA Yeni',{hireDate:`${month}-03`}),e=employee('QA Dönem dışı');
 const rowFor=p=>data.rows.find(r=>r.employeeId===p.id);
 try {
  assert.equal((await bulk.POST(request(make(['missing'])))).status,401);
  globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'not-owner','oai-authenticated-user-email':'qa@example.test'});
  assert.equal((await bulk.POST(request(make(['missing'])))).status,403);
  globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'qa-owner','oai-authenticated-user-email':'qa@example.test'});
  assert.equal((await bulk.POST(request(make(['missing']),'https://other.test'))).status,403);
  for(const person of [a,b,c,d,e])await accept(await personnel.POST(request(person)),201);
  data=await accept(await payroll.POST(request({month})),201);
  let excluded=rowFor(e);data=await accept(await rowItem.PATCH(request({action:'update',month,periodVersion:data.period.version,monthlyNetKurus:excluded.monthlyNetKurus,internalRateKurus:null,bonusKurus:0,included:false,notes:''}),context(excluded.id)));
  const ar=rowFor(a).id,br=rowFor(b).id,cr=rowFor(c).id,dr=rowFor(d).id,er=rowFor(e).id;
  const first=make([ar,br]);const initialVersion=data.period.version,auditBefore=auditCount();
  data=await accept(await bulk.POST(request(first)),201);
  assert.equal(data.period.version,initialVersion+1);assert.equal(count(),2);assert.equal(auditCount(),auditBefore+1);
  assert.equal(rowFor(a).internalAmountKurus,80000);assert.equal(rowFor(b).internalAmountKurus,46667);
  assert.equal(data.entries.find(x=>x.rowId===ar).id,`${first.id}:${ar}`);
  const bulkAudit=sqlite.prepare("SELECT detail FROM payroll_audit WHERE action='overtime_bulk_created'").get();assert.equal(JSON.parse(bulkAudit.detail).rowIds.length,2);
  const v=data.period.version,n=auditCount();data=await accept(await bulk.POST(request({...first,rowIds:[br,ar]})));assert.equal(data.period.version,v);assert.equal(auditCount(),n);assert.equal(count(),2);
  assert.equal((await bulk.POST(request({...first,minutes:60}))).status,409);assert.equal(count(),2);
  for(const body of [make([ar,cr]),make([cr,dr]),make([cr,er])]) { const v=data.period.version,n=auditCount();assert.equal((await bulk.POST(request(body))).status,409);await load();assert.equal(data.period.version,v);assert.equal(auditCount(),n);assert.equal(count(),2); }
  assert.equal((await bulk.POST(request(make([cr,'not-in-month'])))).status,400);
  data=await accept(await absences.POST(request({id:crypto.randomUUID(),month,periodVersion:data.period.version,rowId:br,absenceDate:`${month}-02`,note:'QA'})),201);
  const before=count(),blockedVersion=data.period.version;assert.equal((await bulk.POST(request(make([ar,br],{workDate:`${month}-02`})))).status,409);await load();assert.equal(count(),before);assert.equal(data.period.version,blockedVersion);
  for(const changes of [{rowIds:[]},{rowIds:[ar,ar]},{rowIds:Array.from({length:101},(_,i)=>`r${i}`)},{minutes:0},{minutes:-1},{minutes:1441},{minutes:1.5},{kind:'field',minutes:60},{workDate:'2026-11-31'}])assert.equal((await bulk.POST(request(make([ar],changes)))).status,400);
  for(const workDate of ['2026-10-31','2026-11-06'])assert.equal((await bulk.POST(request(make([ar],{workDate})))).status,409);
  assert.equal((await bulk.POST(request(make([cr],{periodVersion:initialVersion})))).status,409);
  const field=make([ar,cr],{kind:'field',minutes:0,fieldDayAmountKurus:100000});data=await accept(await bulk.POST(request(field)),201);assert.equal(data.entries.filter(x=>x.kind==='field').length,2);assert.equal(rowFor(a).fieldAmountKurus,100000);assert.equal(rowFor(c).fieldAmountKurus,100000);
  data=await accept(await bulk.POST(request(make([cr],{workDate:`${month}-03`,minutes:60}))),201);assert.equal(rowFor(c).internalAmountKurus,null);assert.equal(rowFor(c).totalKurus,null);

  // Simulate a storage failure after validation. The multi-row insert, version
  // increment and audit must roll back together even if another row was valid.
  sqlite.prepare(`CREATE TRIGGER qa_bulk_failure BEFORE INSERT ON overtime_entries WHEN NEW.row_id = '${br}' AND NEW.work_date = '${month}-04' BEGIN SELECT RAISE(ABORT,'QA storage failure'); END`).run();
  const beforeFail={version:data.period.version,count:count(),audit:auditCount()};assert.equal((await bulk.POST(request(make([ar,br],{workDate:`${month}-04`})))).status,500);await load();assert.deepEqual({version:data.period.version,count:count(),audit:auditCount()},beforeFail);sqlite.exec('DROP TRIGGER qa_bulk_failure');
  const aid=`${first.id}:${ar}`,bid=`${first.id}:${br}`;
  data=await accept(await workItem.PATCH(request({action:'void',month,periodVersion:data.period.version,entryVersion:1,reason:'QA yanlış seçim'}),context(aid)));assert.equal(rowFor(a).internalAmountKurus,0);assert.equal(rowFor(b).internalAmountKurus,46667);
  assert.equal((await bulk.POST(request(first))).status,409);
  data=await accept(await workItem.PATCH(request({action:'update',month,periodVersion:data.period.version,entryVersion:1,workDate:`${month}-01`,minutes:60,note:'QA süre düzeltme'}),context(bid)));assert.equal(rowFor(b).internalAmountKurus,23333);
  data=await accept(await bulk.POST(request(make([ar],{minutes:90}))),201);assert.equal(rowFor(a).internalAmountKurus,60000);
  const cRow=rowFor(c);data=await accept(await rowItem.PATCH(request({action:'update',month,periodVersion:data.period.version,monthlyNetKurus:4500000,internalRateKurus:null,internalRateMode:'multiplier',internalMultiplierBps:10000,bonusKurus:0,included:true,notes:''}),context(cRow.id)));assert.equal(rowFor(c).internalAmountKurus,20000);
  data=await accept(await payroll.PATCH(request({action:'lock',month,periodVersion:data.period.version})));assert.equal(data.period.status,'locked');
  assert.equal((await bulk.POST(request(make([ar],{workDate:`${month}-04`})))).status,409);
  const lockedVersion=data.period.version;data=await accept(await bulk.POST(request(field)));assert.equal(data.period.version,lockedVersion);
  const finalCount=count();sqlite.close();sqlite=new DatabaseSync(file);runtime.DB=d1(sqlite);await load();assert.equal(count(),finalCount);assert.equal(data.period.status,'locked');assert.equal(rowFor(a).internalAmountKurus,60000);assert.equal(rowFor(b).internalAmountKurus,23333);assert.ok(data.entries.find(x=>x.id===aid).voidedAt);
 } finally {globalThis.Date=RealDate;sqlite.close();rmSync(dir,{recursive:true,force:true});delete globalThis.__parsTest;}
});
