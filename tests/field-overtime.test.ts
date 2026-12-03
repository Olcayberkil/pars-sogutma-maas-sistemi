import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import { calculateOvertime } from '../lib/payroll.ts';
import { bulkOvertimeItem } from '../lib/bulk-overtime.ts';
import type { RawPayrollRow, RawOvertimeEntry, MonthlyData } from '../lib/monthly-types';

const row: RawPayrollRow = { id:'r', employeeId:'e', employeeName:'QA Saha', month:'2026-11', department:'', hireDate:'2020-01-01', monthlyNetKurus:3500000, internalRateKurus:10000, internalRateMode:'fixed', internalMultiplierBps:null, monthlyHours:225, fieldDayRateKurus:100000, bonusKurus:0, included:true, notes:'' };
const work: RawOvertimeEntry = { id:'one', rowId:'r', employeeId:'e', employeeName:'QA Saha', month:row.month, workDate:'2026-11-01', kind:'field', minutes:0, note:'', version:1, voidedAt:null, voidReason:null, createdAt:'', updatedAt:'' };

test('different daily field amounts and historical snapshots contribute exact kuruş without changing records', () => {
  const entries = [{...work,fieldDayAmountKurus:150050},{...work,id:'two',workDate:'2026-11-02',fieldDayAmountKurus:260000},{...work,id:'old',workDate:'2026-11-03'},{...work,id:'void',workDate:'2026-11-04',fieldDayAmountKurus:900000,voidedAt:'2026-11-05'}];
  const before = JSON.stringify(entries), result = calculateMonthly([row],entries);
  assert.equal(result.rows[0].fieldDays,3);
  assert.equal(result.rows[0].fieldAmountKurus,510050);
  assert.equal(result.rows[0].totalKurus,4010050);
  assert.deepEqual(result.entries.slice(0,3).map(e=>e.amountKurus),[150050,260000,100000]);
  assert.equal(calculateMonthly([row],[{...work,fieldDayAmountKurus:190099},...entries.slice(1)]).rows[0].fieldAmountKurus,550099);
  assert.equal(JSON.stringify(entries),before);
});

test('bulk preview and example calculator do not substitute 1000 TL when no field amount is entered', () => {
  const calculated = calculateMonthly([row],[]);
  const data: MonthlyData = { month:row.month,period:null,...calculated,transactions:[],eligibleEmployees:[],months:[] };
  const draft = {workDate:work.workDate,kind:'field' as const,minutes:0};
  assert.equal(bulkOvertimeItem(data,calculated.rows[0],draft,'2026-11-27').amountKurus,null);
  assert.equal(bulkOvertimeItem(data,calculated.rows[0],{...draft,fieldDayAmountKurus:90025},'2026-11-27').amountKurus,90025);
  assert.equal(calculateOvertime(0,1,null,null).totalKurus,null);
  assert.equal(calculateOvertime(0,3,null,225050).fieldKurus,675150);
  assert.equal(calculateOvertime(0,0,null,null).totalKurus,0);
  for(const value of [-1,0,1.5,Infinity]) assert.throws(()=>calculateOvertime(0,1,null,value));
});
