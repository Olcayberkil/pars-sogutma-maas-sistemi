import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMultiplier, multiplierInput, MONTHLY_BASE_HOURS, effectiveInternalRate, internalOvertimeKurus, baseHourlyKurus } from '../lib/internal-rate.ts';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import type { RawPayrollRow, RawOvertimeEntry, RawAbsenceEntry } from '../lib/monthly-types.ts';
const row:RawPayrollRow={id:'r',month:'2026-10',employeeId:'e',employeeName:'QA Katsayı',department:'Test',hireDate:'2020-01-01',monthlyNetKurus:4500000,internalRateKurus:999999,internalRateMode:'multiplier',internalMultiplierBps:20000,monthlyHours:225,fieldDayRateKurus:100000,bonusKurus:0,included:true,notes:''};
const overtime:RawOvertimeEntry={id:'o',rowId:'r',month:row.month,workDate:'2026-10-02',kind:'internal',minutes:150,note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:row.employeeName,employeeId:row.employeeId};
const absence:RawAbsenceEntry={id:'a',rowId:'r',month:row.month,absenceDate:'2026-10-01',note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:row.employeeName,employeeId:row.employeeId};
test('manual multipliers preserve four decimal places and validate hourly conversion inputs',()=>{
 assert.equal(parseMultiplier('1,5'),15000);assert.equal(parseMultiplier('1.25'),12500);assert.equal(parseMultiplier('0,0001'),1);assert.equal(parseMultiplier('100'),1000000);assert.equal(parseMultiplier(''),null);assert.equal(multiplierInput(12500),'1,25');assert.equal(MONTHLY_BASE_HOURS,225);
 for(const value of ['0','-1','1,23456','100,0001','1e2','Infinity','1.000,50'])assert.throws(()=>parseMultiplier(value));
});
test('personal hourly salary and factor yield different overtime rates for each employee',()=>{
 assert.equal(baseHourlyKurus(row),20000);assert.equal(effectiveInternalRate(row),40000);assert.equal(internalOvertimeKurus(row,150),100000);
 assert.equal(effectiveInternalRate({...row,internalMultiplierBps:15000}),30000);
 assert.equal(effectiveInternalRate({...row,monthlyHours:240}),37500); // Preserve the basis of an already saved historical snapshot.
 const output=calculateMonthly([row,{...row,id:'r2',employeeId:'e2',internalMultiplierBps:15000}], [overtime,{...overtime,id:'o2',rowId:'r2'}],[],[absence]);
 assert.equal(output.rows[0].internalAmountKurus,100000);assert.equal(output.rows[1].internalAmountKurus,75000);assert.equal(output.rows[0].absenceDeductionKurus,150000);assert.equal(output.rows[0].totalKurus,4450000);assert.equal(output.rows[0].internalRateKurus,40000); // Absence does not lower the base hourly salary.
});
test('round the final amount once, not the displayed hourly salary or displayed overtime rate',()=>{
 const config={...row,monthlyNetKurus:3500000,internalMultiplierBps:15000};assert.equal(baseHourlyKurus(config),15556);assert.equal(effectiveInternalRate(config),23333);assert.equal(internalOvertimeKurus(config,120),46667);
 const output=calculateMonthly([config],[{...overtime,minutes:120},{...overtime,id:'extra',minutes:1}],[],[]);assert.equal(output.entries[0].amountKurus,46667);assert.equal(output.rows[0].internalAmountKurus,47056);
 assert.equal(internalOvertimeKurus({...row,monthlyNetKurus:10000000000,internalMultiplierBps:1000000},1440),106666666667);
});
test('legacy fixed rates, unknown multipliers and explicit zero salary remain distinct',()=>{
 assert.equal(internalOvertimeKurus({...row,internalRateMode:'fixed',internalRateKurus:12500},120),25000);
 assert.equal(internalOvertimeKurus({...row,internalMultiplierBps:null},60),null);assert.equal(internalOvertimeKurus({...row,internalMultiplierBps:null},0),0);assert.equal(internalOvertimeKurus({...row,monthlyNetKurus:null},60),null);assert.equal(internalOvertimeKurus({...row,monthlyNetKurus:0},60),0);
 assert.equal(calculateMonthly([{...row,internalMultiplierBps:null}],[]).rows[0].totalKurus,4500000);
 assert.equal(calculateMonthly([{...row,internalMultiplierBps:null}],[overtime]).rows[0].totalKurus,null);
});
