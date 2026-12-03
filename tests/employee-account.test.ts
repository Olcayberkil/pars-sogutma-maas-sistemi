import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateMonthly} from '../lib/monthly-payroll.ts';
import {summarizeEmployeeAccount,type AccountMonth} from '../lib/employee-account.ts';
import type {RawPayrollRow,SettlementEntry} from '../lib/monthly-types.ts';
const raw:RawPayrollRow={id:'r',month:'2026-11',employeeId:'e',employeeName:'QA Hesap',department:'Test',hireDate:'2020-01-01',monthlyNetKurus:3000000,internalRateKurus:null,fieldDayRateKurus:100000,bonusKurus:0,included:true,notes:''};
const payment=(id:string,kind:'advance'|'payment',amountKurus:number,voidedAt:string|null=null):SettlementEntry=>({id,rowId:'r',month:raw.month,employeeId:'e',employeeName:raw.employeeName,kind,amountKurus,paidDate:'2026-11-01',method:'bank',reference:'',note:'',version:1,voidedAt,voidReason:null,createdAt:'',updatedAt:''});
const month=(m:string,salary:number|null,transactions:SettlementEntry[]=[],included=true):AccountMonth=>({...calculateMonthly([{...raw,month:m,monthlyNetKurus:salary,included}],[],transactions).rows[0],periodStatus:'locked',periodVersion:1,lockedAt:''});
test('the all-month account counts advances once and keeps amounts due separate from overpayments',()=>{
 const a=month('2026-10',3000000,[payment('a','advance',500000),payment('p','payment',2700000)]),b=month('2026-11',3500000,[payment('b','payment',1000000),payment('void','payment',9999999,'2026-11-02')]);
 const s=summarizeEmployeeAccount([a,b],'2026-11');assert.equal(s.earnedKurus,6500000);assert.equal(s.totalPaidKurus,4200000);assert.equal(s.knownRemainingKurus,2500000);assert.equal(s.knownOverpaidKurus,200000);assert.equal(s.monthCount,2);
});
test('unknown wages do not conceal known past-due or overpaid months and never become zero earnings',()=>{
 const a=month('2026-09',3000000,[payment('a','payment',3100000)]),b=month('2026-10',3500000),c=month('2026-11',null,[payment('c','advance',250000)]);
 const s=summarizeEmployeeAccount([a,b,c],'2026-11');assert.equal(s.earnedKurus,null);assert.equal(s.missingCount,1);assert.equal(s.totalPaidKurus,3350000);assert.equal(s.knownRemainingKurus,3500000);assert.equal(s.knownOverpaidKurus,100000);
});
test('future plans and excluded months do not inflate current balances; future actual payments remain visible separately',()=>{
 const a=month('2026-11',3000000),future=month('2026-12',4000000,[payment('a','advance',100000)]),excluded=month('2026-08',9000000,[],false);
 const s=summarizeEmployeeAccount([a,future,excluded],'2026-11');assert.equal(s.earnedKurus,3000000);assert.equal(s.totalPaidKurus,0);assert.equal(s.knownRemainingKurus,3000000);assert.equal(s.futureMonthCount,1);assert.equal(s.futurePaidKurus,100000);assert.equal(s.excludedMonthCount,1);
 const empty=summarizeEmployeeAccount([],'2026-11');assert.equal(empty.monthCount,0);assert.equal(empty.futureMonthCount,0);
});
