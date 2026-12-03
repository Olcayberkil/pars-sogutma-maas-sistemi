import './test-runtime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {backupFixture} from './backup-fixture.mjs';
const {validateBackup,backupDigest,backupDifferences,insertChunks,utf8Bytes}=await import('../lib/backup-format.ts');
const {encryptBackup,decryptBackup}=await import('../lib/backup-crypto.ts');
test('full backup validates every table, preserves history and rejects foreign, protected or inconsistent data',async()=>{
 const data=validateBackup(backupFixture());
 assert.equal(data.tables.wage_terms[0].monthly_hours,240);assert.equal(data.tables.employees.find(x=>x.active===0).id,'legacy-opaque-id');
 const invalid=[
  b=>b.siteId='another-site',b=>b.version=99,b=>b.tables.app_config=[],b=>b.tables.employees[0].administrator=true,
  b=>delete b.tables.payroll_audit,b=>b.tables.wage_terms[0].employee_id='missing',
  b=>b.tables.payroll_rows.push({...b.tables.payroll_rows[0],id:'duplicate-row'}),
  b=>b.tables.overtime_entries.push({...b.tables.overtime_entries[0],id:'duplicate-work'}),
  b=>b.tables.absence_entries.push({...b.tables.absence_entries[0],id:'duplicate-leave'}),
  b=>b.tables.settlement_entries[0].row_id='missing-row',b=>b.tables.overtime_entries[0].month='2026-10',
  b=>b.tables.payroll_rows[0].monthly_net_kurus=1.5,b=>b.tables.payroll_rows[0].monthly_net_kurus=-1,
  b=>b.tables.payroll_periods[0].status='archived',b=>b.tables.absence_entries[0].day_units=3,
 ];
 for(const mutate of invalid){const value=backupFixture();mutate(value);assert.throws(()=>validateBackup(value));}
 const reordered=structuredClone(data);reordered.tables.wage_terms.reverse();assert.equal(await backupDigest(validateBackup(reordered)),await backupDigest(data));
 const next=structuredClone(data);next.tables.employees[0].version+=10;next.tables.employees[0].mutation_key='new-key';assert.equal(backupDifferences(data,next).find(x=>x.table==='employees').changed,0);
 next.tables.employees[0].full_name='QA Yeni ad';assert.equal(backupDifferences(data,next).find(x=>x.table==='employees').changed,1);
});
test('encrypted backup round-trips Unicode and detects wrong password, damaged ciphertext and hostile parameters',async()=>{
 const data=validateBackup(backupFixture()),password='QA-strong-password-2026';
 const encrypted=await encryptBackup(data,password),again=await encryptBackup(data,password);
 assert.notEqual(encrypted,again);assert.ok(!encrypted.includes('Şule'));assert.ok(!encrypted.includes('4500000'));
 assert.deepEqual(await decryptBackup(encrypted,password),data);
 await assert.rejects(()=>decryptBackup(encrypted,'incorrect-password'),/Şifre yanlış/);
 const broken=JSON.parse(encrypted),bytes=Buffer.from(broken.ciphertext,'base64');bytes[20]^=1;broken.ciphertext=bytes.toString('base64');
 await assert.rejects(()=>decryptBackup(JSON.stringify(broken),password),/bozulmuş/);
 const hostile=JSON.parse(encrypted);hostile.iterations=2147483647;await assert.rejects(()=>decryptBackup(JSON.stringify(hostile),password),/bozulmuş/);
 await assert.rejects(()=>decryptBackup(encrypted.slice(0,-10),password));await assert.rejects(()=>encryptBackup(data,'short'));
 const large=structuredClone(data);large.tables.payroll_audit[0].detail='Ş😀'.repeat(50000);const checked=validateBackup(large);
 assert.deepEqual(await decryptBackup(await encryptBackup(checked,password),password),checked);
});
test('JSON insert chunks honor UTF-8 limits and never silently truncate records',()=>{
 const rows=Array.from({length:16},(_,id)=>({id,note:'😀'.repeat(1000)}));const chunks=insertChunks(rows,10000);
 assert.ok(chunks.length>1);for(const chunk of chunks)assert.ok(utf8Bytes(chunk)<=10000);assert.deepEqual(chunks.flatMap(x=>JSON.parse(x)),rows);
 assert.throws(()=>insertChunks([{id:'large',note:'x'.repeat(10000)}],100));assert.deepEqual(insertChunks([]),[]);
});

test('legacy backup field fees remain historical and version 2 preserves manually entered fees', async()=>{
 const old=validateBackup(backupFixture());
 assert.equal(old.version,1);assert.ok(old.tables.overtime_entries.every(e=>e.field_day_amount_kurus===null));
 const next=structuredClone(old);next.version=2;
 next.tables.overtime_entries.find(e=>e.kind==='field').field_day_amount_kurus=175025;
 const normalized=validateBackup(next),password='QA-new-field-password';
 assert.deepEqual(await decryptBackup(await encryptBackup(normalized,password),password),normalized);
 assert.equal(normalized.tables.payroll_rows[0].field_day_rate_kurus,100000);
 const invalid=structuredClone(next);invalid.tables.overtime_entries.find(e=>e.kind==='internal').field_day_amount_kurus=12345;
 assert.throws(()=>validateBackup(invalid));
});
