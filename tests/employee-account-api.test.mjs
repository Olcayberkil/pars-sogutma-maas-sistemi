import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import {d1,project} from './test-runtime.mjs';
test('personal statements read one employee across historical, unknown, excluded and future months without writing records',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'pars-account-'));const file=path.join(dir,'db.sqlite');let sqlite=new DatabaseSync(file);sqlite.exec('PRAGMA foreign_keys=ON');
 const journal=JSON.parse(readFileSync(path.join(project,'drizzle/meta/_journal.json'),'utf8'));for(const m of journal.entries)sqlite.exec(readFileSync(path.join(project,`drizzle/${m.tag}.sql`),'utf8'));
 const RealDate=Date;class FixedDate extends RealDate{constructor(...args){super(...(args.length?args:['2026-11-05T12:00:00Z']));}static now(){return new RealDate('2026-11-05T12:00:00Z').getTime();}}globalThis.Date=FixedDate;
 const runtime={DB:d1(sqlite),PARS_ADMIN_USER_ID:'owner'};globalThis.__parsTest={env:runtime,headers:new Headers()};
 const route=await import('../app/api/employees/[id]/account/route.ts');const {summarizeEmployeeAccount}=await import('../lib/employee-account.ts');
 const a=crypto.randomUUID(),b=crypto.randomUUID(),empty=crypto.randomUUID();const ctx=id=>({params:Promise.resolve({id})});const req=new Request('https://pars.test/api');
 for(const [id,name,active]of[[a,'QA Asıl',0],[b,'QA Başka',1],[empty,'QA Kayıtsız',1]])sqlite.prepare('INSERT INTO employees(id,full_name,department,hire_date,active,mutation_key,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?)').run(id,name,'Test','2020-01-01',active,'q','','');
 for(const [month,status]of[['2026-08','open'],['2026-09','locked'],['2026-10','open'],['2026-11','open'],['2026-12','open']])sqlite.prepare('INSERT INTO payroll_periods(month,status,version,mutation_key,created_at,updated_at)VALUES(?,?,7,?,?,?)').run(month,status,'q','','');
 const row=(id,month,person,salary,included=1,bonus=0)=>sqlite.prepare('INSERT INTO payroll_rows(id,month,employee_id,employee_name,department,hire_date,monthly_net_kurus,internal_rate_kurus,bonus_kurus,included,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,month,person,person===a?'QA Eski ad':'QA Başka','Test','2020-01-01',salary,10000,bonus,included,'','');
 row('excluded','2026-08',a,9000000,0);row('sep','2026-09',a,3000000,1,50000);row('oct','2026-10',a,3500000);row('nov','2026-11',a,null);row('dec','2026-12',a,4000000);row('foreign','2026-10',b,9900000);
 sqlite.prepare("UPDATE payroll_rows SET internal_rate_mode='multiplier',internal_multiplier_bps=15000,monthly_hours=225,internal_rate_kurus=NULL WHERE id='oct'").run();
 sqlite.prepare('INSERT INTO wage_terms(employee_id,effective_month,monthly_net_kurus,internal_rate_kurus,created_at,actor_id)VALUES(?,?,?,?,?,?)').run(a,'2026-11',9990000,99900,'','owner');
 const overtime=(id,rowId,month,date,kind,minutes)=>sqlite.prepare('INSERT INTO overtime_entries(id,row_id,month,work_date,kind,minutes,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?)').run(id,rowId,month,date,kind,minutes,'','');
 overtime('o1','sep','2026-09','2026-09-02','internal',60);overtime('o2','sep','2026-09','2026-09-02','field',0);overtime('o3','oct','2026-10','2026-10-01','internal',120);overtime('of','foreign','2026-10','2026-10-02','field',0);
 for(const[id,kind,units,date]of[['abs','unpaid_leave',1,'2026-09-01'],['paid','paid_leave',2,'2026-09-03']])sqlite.prepare('INSERT INTO absence_entries(id,row_id,month,absence_date,kind,day_units,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?)').run(id,'sep','2026-09',date,kind,units,'','');
 const payment=(id,rowId,month,kind,n,voidedAt=null)=>sqlite.prepare('INSERT INTO settlement_entries(id,row_id,month,kind,amount_kurus,paid_date,method,voided_at,created_at,updated_at)VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,rowId,month,kind,n,'2026-11-04','cash',voidedAt,'','');
 payment('advance','sep','2026-09','advance',500000);payment('paid','sep','2026-09','payment',2700000);payment('unknown','nov','2026-11','advance',250000);payment('void','nov','2026-11','payment',9999999,'2026-11-04');payment('future','dec','2026-12','advance',100000);payment('other','foreign','2026-10','payment',9900000);
 const before=JSON.stringify(sqlite.prepare("SELECT total_changes() AS changes").get());
 try{
  assert.equal((await route.GET(req,ctx(a))).status,401);globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'other','oai-authenticated-user-email':'qa@example.test'});assert.equal((await route.GET(req,ctx(a))).status,403);
  globalThis.__parsTest.headers=new Headers({'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'qa@example.test'});
  assert.equal((await route.GET(req,ctx('bad'))).status,400);assert.equal((await route.GET(req,ctx(crypto.randomUUID()))).status,404);
  const response=await route.GET(req,ctx(a));assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);let data=await response.json();assert.equal(data.employee.active,false);assert.equal(data.employee.fullName,'QA Asıl');assert.equal(data.asOfMonth,'2026-11');
  assert.equal(data.months.length,5);assert.deepEqual(data.months.map(r=>r.month),['2026-12','2026-11','2026-10','2026-09','2026-08']);assert.ok(data.months.every(r=>r.employeeId===a));assert.ok(data.transactions.every(r=>r.employeeId===a));assert.equal(data.transactions.length,5);
  const sep=data.months.find(r=>r.month==='2026-09'),oct=data.months.find(r=>r.month==='2026-10'),nov=data.months.find(r=>r.month==='2026-11');assert.equal(sep.monthlyNetKurus,3000000);assert.equal(sep.totalKurus,3110000);assert.equal(sep.overpaidKurus,90000);assert.equal(sep.periodStatus,'locked');assert.equal(sep.periodVersion,7);assert.equal(oct.totalKurus,3546667);assert.equal(nov.totalKurus,null);assert.equal(nov.totalPaidKurus,250000);
  const s=summarizeEmployeeAccount(data.months,data.asOfMonth);assert.equal(s.earnedKurus,null);assert.equal(s.missingCount,1);assert.equal(s.knownRemainingKurus,3546667);assert.equal(s.knownOverpaidKurus,90000);assert.equal(s.totalPaidKurus,3450000);assert.equal(s.futurePaidKurus,100000);assert.equal(s.futureMonthCount,1);assert.equal(s.excludedMonthCount,1);assert.equal(JSON.stringify(sqlite.prepare('SELECT total_changes() AS changes').get()),before);
  const noRecords=await(await route.GET(req,ctx(empty))).json();assert.deepEqual(noRecords.months,[]);assert.deepEqual(noRecords.transactions,[]);
  sqlite.close();sqlite=new DatabaseSync(file);runtime.DB=d1(sqlite);data=await(await route.GET(req,ctx(a))).json();assert.equal(data.months.find(r=>r.id==='sep').overpaidKurus,90000);assert.equal(data.transactions.length,5);
 }finally{globalThis.Date=RealDate;sqlite.close();rmSync(dir,{recursive:true,force:true});delete globalThis.__parsTest;}
});
