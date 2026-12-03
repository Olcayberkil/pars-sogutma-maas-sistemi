import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import { attendanceCalendar } from '../lib/attendance-calendar.ts';
import { normalizeLeave, deductibleDays } from '../lib/leave-records.ts';
import type { RawPayrollRow, RawAbsenceEntry, MonthlyData } from '../lib/monthly-types.ts';
const row:RawPayrollRow={id:'r',month:'2026-11',employeeId:'e',employeeName:'QA İzin',department:'Test',hireDate:'2020-01-01',monthlyNetKurus:3500000,internalRateKurus:10000,fieldDayRateKurus:100000,bonusKurus:0,included:true,notes:''};
const entry=(i:number,extra:Partial<RawAbsenceEntry>={}):RawAbsenceEntry=>({id:`a${i}`,rowId:'r',month:row.month,absenceDate:`2026-11-${String(i).padStart(2,'0')}`,note:'QA',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:row.employeeName,employeeId:'e',...extra});
const snapshot=(raw:RawPayrollRow[],absences:RawAbsenceEntry[]):MonthlyData=>({month:row.month,period:{month:row.month,status:'open',version:1,createdAt:'',updatedAt:'',lockedAt:null},...calculateMonthly(raw,[],[],absences),transactions:[],eligibleEmployees:[],months:[row.month]});
test('legacy full days retain their deduction while paid and half-day leave have explicit effects',()=>{
 assert.deepEqual(normalizeLeave({}),{kind:'absence',dayUnits:2});assert.equal(deductibleDays({kind:'paid_leave',dayUnits:2}),0);
 const result=calculateMonthly([row],[],[],[entry(1,{kind:'paid_leave',dayUnits:2}),entry(2,{kind:'unpaid_leave',dayUnits:1}),entry(3,{kind:'absence',dayUnits:1})]);
 assert.equal(result.rows[0].absenceDays,1);assert.equal(result.rows[0].absenceDeductionKurus,116667);assert.equal(result.rows[0].totalKurus,3383333);
 assert.deepEqual(result.absences.map(a=>a.amountKurus),[0,58333,58334]);assert.equal(calculateMonthly([row],[],[],[entry(1)]).rows[0].absenceDeductionKurus,116667);
});
test('paid leave has zero deduction even with unknown wages; cancellations and the salary cap remain consistent',()=>{
 const paid=entry(1,{kind:'paid_leave',dayUnits:1});const result=calculateMonthly([{...row,monthlyNetKurus:null}],[],[],[paid]);assert.equal(result.absences[0].amountKurus,0);assert.equal(result.rows[0].absenceDeductionKurus,0);assert.equal(result.rows[0].totalKurus,null);
 const missing=calculateMonthly([{...row,monthlyNetKurus:null}],[],[],[entry(2,{kind:'unpaid_leave',dayUnits:1})]);assert.equal(missing.absences[0].amountKurus,null);
 const cancelled=calculateMonthly([row],[],[],[entry(1,{kind:'unpaid_leave',dayUnits:1,voidedAt:'2026-11-02'})]);assert.equal(cancelled.rows[0].absenceDays,0);assert.equal(cancelled.rows[0].totalKurus,3500000);
 const many=Array.from({length:31},(_,i)=>entry(i+1));const capped=calculateMonthly([{...row,monthlyNetKurus:1,bonusKurus:5000}],[],[],many);assert.equal(capped.rows[0].totalKurus,5000);assert.equal(capped.absences.reduce((s,a)=>s+(a.amountKurus??0),0),1);
});
test('mixed half-day rounding is deterministic and sums exactly without paid days affecting the remainder',()=>{
 for(const salary of [1,29,31,3500050]){
  const leaves=Array.from({length:28},(_,i)=>entry(i+1,{kind:i%3===0?'paid_leave':'unpaid_leave',dayUnits:i%2===0?1:2}));
  const output=calculateMonthly([{...row,monthlyNetKurus:salary}],[],[],leaves);const reversed=calculateMonthly([{...row,monthlyNetKurus:salary}],[],[],leaves.toReversed());
  assert.equal(output.absences.reduce((s,a)=>s+(a.amountKurus??0),0),output.rows[0].absenceDeductionKurus);
  assert.deepEqual(output.absences.toSorted((a,b)=>a.id.localeCompare(b.id)),reversed.absences.toSorted((a,b)=>a.id.localeCompare(b.id)));
 }
});
test('calendar uses Monday columns, leap days and only explicit active included records',()=>{
 const data=snapshot([row,{...row,id:'excluded',employeeId:'x',included:false}],[entry(1,{kind:'paid_leave'}),entry(2,{voidedAt:'2026-11-03'}),entry(3,{rowId:'excluded',employeeId:'x'})]);
 const calendar=attendanceCalendar(data);assert.equal(calendar.leading,6);assert.equal(calendar.dates.length,30);assert.equal(calendar.dates[0].leaves.length,1);assert.equal(calendar.dates[1].leaves.length,0);assert.equal(calendar.dates[2].leaves.length,0);assert.equal(calendar.dates[10].leaves.length,0);assert.equal(attendanceCalendar(data,'other').dates[0].leaves.length,0);
 const leap=attendanceCalendar({...data,month:'2024-02'});assert.equal(leap.leading,3);assert.equal(leap.dates.length,29);assert.equal(leap.dates.at(-1)?.date,'2024-02-29');
});
