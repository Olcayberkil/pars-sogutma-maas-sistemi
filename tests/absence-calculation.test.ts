import test from 'node:test';
import assert from 'node:assert/strict';
import { absenceDeduction } from '../lib/absence-calculation.ts';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import { createReport } from '../lib/report-model.ts';
import type { RawPayrollRow, RawAbsenceEntry, SettlementEntry } from '../lib/monthly-types.ts';
const row:RawPayrollRow={id:'r',month:'2026-10',employeeId:'e',employeeName:'QA Kesinti',department:'Test',hireDate:'2020-01-01',monthlyNetKurus:3000000,internalRateKurus:10000,fieldDayRateKurus:100000,bonusKurus:50000,included:true,notes:''};
const absent=(i:number,voidedAt:string|null=null):RawAbsenceEntry=>({id:`a${i}`,rowId:'r',month:row.month,absenceDate:`2026-10-${String(i).padStart(2,'0')}`,note:'QA',version:1,voidedAt,voidReason:voidedAt?'Test iptali':null,createdAt:'',updatedAt:'',employeeName:row.employeeName,employeeId:'e'});
const advance:SettlementEntry={id:'s',rowId:'r',month:row.month,employeeId:'e',employeeName:row.employeeName,kind:'advance',amountKurus:500000,paidDate:'2026-10-01',method:'bank',reference:'',note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:''};
test('net / 30 absences automatically reduce earnings and balances without deducting advances twice',()=>{
 const output=calculateMonthly([row],[],[advance],[absent(1),absent(2),absent(3,'2026-10-04')]);
 const r=output.rows[0];assert.equal(r.absenceDays,2);assert.equal(r.absenceDeductionKurus,200000);assert.equal(r.netAfterAbsenceKurus,2800000);assert.equal(r.totalKurus,2850000);assert.equal(r.balanceKurus,2350000);assert.equal(r.advanceKurus,500000);assert.equal(row.monthlyNetKurus,3000000);
 const report=createReport({month:row.month,period:{month:row.month,status:'open',version:1,createdAt:'',updatedAt:'',lockedAt:null},...output,transactions:[advance],eligibleEmployees:[],months:[row.month]},'',true,'2026-11-04T12:00:00Z');
 assert.equal(report.absenceDays,2);assert.equal(report.absenceDeductionKurus,200000);assert.equal(report.tables[0].rows[0][4],2000);assert.equal(report.tables[0].rows[0][11],28500);assert.equal(report.tables[4].rows.length,3);assert.equal(report.tables[4].rows[2][3],'Toplama dahil değil');
});
test('rounding is allocated deterministically so every line sums to the monthly amount',()=>{
 for(const salary of [0,1,2,29,31,10000,3500050])for(let days=0;days<=31;days++){
   const absences=Array.from({length:days},(_,i)=>absent(i+1));
   const output=calculateMonthly([{...row,monthlyNetKurus:salary}],[],[],absences.toReversed());
   assert.equal(output.absences.reduce((sum,a)=>sum+(a.amountKurus??0),0),absenceDeduction(salary,days));
   assert.ok(output.rows[0].netAfterAbsenceKurus!>=0);
   const ordered=calculateMonthly([{...row,monthlyNetKurus:salary}],[],[],absences);
   assert.deepEqual(output.absences.toSorted((a,b)=>a.id.localeCompare(b.id)),ordered.absences.toSorted((a,b)=>a.id.localeCompare(b.id)));
 }
});
test('31 absent days cannot consume bonuses; missing salary stays unknown while explicit zero stays known',()=>{
 const capped=calculateMonthly([row],[],[],Array.from({length:31},(_,i)=>absent(i+1))).rows[0];assert.equal(capped.absenceDeductionKurus,3000000);assert.equal(capped.totalKurus,50000);
 const unknown=calculateMonthly([{...row,monthlyNetKurus:null}],[],[],[absent(1)]);assert.equal(unknown.rows[0].absenceDeductionKurus,null);assert.equal(unknown.absences[0].amountKurus,null);assert.equal(unknown.rows[0].balanceKurus,null);
 assert.equal(calculateMonthly([{...row,monthlyNetKurus:null}],[]).rows[0].absenceDeductionKurus,0);
 const zero=calculateMonthly([{...row,monthlyNetKurus:0}],[],[],[absent(1)]).rows[0];assert.equal(zero.absenceDeductionKurus,0);assert.equal(zero.totalKurus,50000);
});
test('recorded payments are preserved and excess payment becomes visible after a salary deduction',()=>{
 const r=calculateMonthly([{...row,bonusKurus:0}],[],[{...advance,kind:'payment',amountKurus:3000000}],[absent(1)]).rows[0];assert.equal(r.totalPaidKurus,3000000);assert.equal(r.overpaidKurus,100000);assert.equal(r.remainingKurus,0);assert.equal(r.paymentStatus,'overpaid');
});
