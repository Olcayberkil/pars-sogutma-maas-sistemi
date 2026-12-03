import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewMonth } from '../lib/month-review.ts';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import type { MonthlyData, RawPayrollRow, RawOvertimeEntry, SettlementEntry } from '../lib/monthly-types.ts';
const base: RawPayrollRow = {id:'r1',month:'2026-11',employeeId:'p1',employeeName:'QA 1',department:'',hireDate:'2026-11-03',monthlyNetKurus:3500000,internalRateKurus:null,fieldDayRateKurus:100000,bonusKurus:0,included:true,notes:''};
const overtime = (id: string, kind: 'internal' | 'field', rowId = base.id, voidedAt: string | null = null): RawOvertimeEntry => ({id,rowId,month:base.month,workDate:'2026-11-03',kind,minutes:kind==='internal' ? 60 : 0,note:'',version:1,voidedAt,voidReason:null,createdAt:'',updatedAt:'',employeeName:base.employeeName,employeeId:base.employeeId});
const payment: SettlementEntry = {id:'s1',month:base.month,rowId:base.id,employeeId:base.employeeId,employeeName:base.employeeName,kind:'advance',amountKurus:4000000,paidDate:'2026-11-03',method:'bank',reference:'',note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:''};
function month(rows: RawPayrollRow[], entries: RawOvertimeEntry[] = [], transactions: SettlementEntry[] = []): MonthlyData {
 return {month:base.month,period:{month:base.month,status:'open',version:1,createdAt:'',updatedAt:'',lockedAt:null},...calculateMonthly(rows,entries,transactions),transactions,eligibleEmployees:[],months:[base.month]};
}
test('empty and uncreated periods are not reported as calculable or ready for export', () => {
 const empty = month([]); assert.equal(reviewMonth(empty).canCalculate,false); assert.equal(reviewMonth(empty).canReport,false);
 const uncreated = {...month([base]),period:null}; assert.equal(reviewMonth(uncreated).canCalculate,false); assert.equal(reviewMonth(uncreated).canReport,false);
});
test('unknown unused hourly rate is pending; worked internal time makes it missing, explicit zero remains known', () => {
 const pending = reviewMonth(month([base])); assert.equal(pending.pendingRates.length,1); assert.equal(pending.missingWages.length,0); assert.equal(pending.canCalculate,true); assert.equal(pending.midMonthHires.length,1);
 const missing = reviewMonth(month([base],[overtime('i','internal')])); assert.equal(missing.missingWages.length,1); assert.equal(missing.pendingRates.length,0); assert.equal(missing.canCalculate,false);
 const zero = reviewMonth(month([{...base,monthlyNetKurus:0,hireDate:'2026-11-01'}])); assert.equal(zero.canCalculate,true); assert.equal(zero.zeroSalaryRows.length,1); assert.equal(zero.midMonthHires.length,0);
});
test('same-day checks use active records for the same person and ignore voided or excluded work', () => {
 const excluded = {...base,id:'r2',employeeId:'p2',included:false};
 const review = reviewMonth(month([base,excluded],[overtime('i','internal'),overtime('f','field'),overtime('iv','internal','r2'),overtime('fv','field','r2'),{...overtime('cancelled','field'),workDate:'2026-11-04',voidedAt:'2026-11-04'}]));
 assert.equal(review.sameDayBoth.length,1); assert.equal(review.activeOvertime.length,2); assert.equal(review.excludedCount,1);
 assert.equal(reviewMonth(month([base],[overtime('i','internal'),overtime('f','field',base.id,'2026-11-04')])).sameDayBoth.length,0);
});
test('unlisted and explicitly excluded staff stay distinct; known overpayments remain flagged beside missing salaries', () => {
 const data = month([base,{...base,id:'r2',employeeId:'p2',included:false},{...base,id:'r3',employeeId:'p3',monthlyNetKurus:null}],[ ],[payment,{...payment,id:'cancelled',amountKurus:9000000,voidedAt:'2026-11-04'}]);
 data.eligibleEmployees = ['p1','p2','p3','p4','p5'].map(id=>({id,fullName:id,department:'',hireDate:'2020-01-01',active:id!=='p5',monthlyNetKurus:null,internalRateKurus:null}));
 const before = JSON.stringify(data); const review = reviewMonth(data);
 assert.deepEqual(review.unlisted.map(p=>p.id),['p4']); assert.equal(review.overpaidRows.length,1); assert.equal(review.summary.remainingKurus,null); assert.equal(review.summary.totalPaidKurus,4000000); assert.equal(review.activePayments.length,1); assert.equal(JSON.stringify(data),before);
});
