import test from 'node:test';
import assert from 'node:assert/strict';
import { bulkOvertimeItem, overtimeDateIssue } from '../lib/bulk-overtime.ts';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import type { MonthlyData, RawPayrollRow, OvertimeEntry, AbsenceEntry } from '../lib/monthly-types.ts';

const raw: RawPayrollRow = { id:'r',month:'2026-11',employeeId:'e',employeeName:'QA Personel',department:'Üretim',hireDate:'2020-01-01',monthlyNetKurus:3500000,internalRateKurus:null,internalRateMode:'multiplier',internalMultiplierBps:15000,monthlyHours:225,fieldDayRateKurus:100000,bonusKurus:0,included:true,notes:'' };
const data: MonthlyData = { month:raw.month,period:{month:raw.month,status:'open',version:1,createdAt:'',updatedAt:'',lockedAt:null},...calculateMonthly([raw],[]),transactions:[],eligibleEmployees:[{id:raw.employeeId,fullName:raw.employeeName,department:raw.department,hireDate:raw.hireDate,active:true,monthlyNetKurus:raw.monthlyNetKurus,internalRateKurus:raw.internalRateKurus,internalRateMode:raw.internalRateMode,internalMultiplierBps:raw.internalMultiplierBps,monthlyHours:225}],months:[raw.month] };
const draft = {workDate:'2026-11-01',kind:'internal' as const,minutes:120};
const work: OvertimeEntry = {id:'o',rowId:'r',month:raw.month,employeeId:'e',employeeName:raw.employeeName,workDate:draft.workDate,kind:'internal',minutes:120,note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',amountKurus:46667};

test('bulk preview uses each personal salary basis and final entry rounding, while unknown remains unknown',()=>{
  assert.equal(bulkOvertimeItem(data,data.rows[0],draft,'2026-11-05').amountKurus,46667);
  const second=calculateMonthly([{...raw,monthlyNetKurus:4500000,internalMultiplierBps:20000}],[]).rows[0];
  assert.equal(bulkOvertimeItem(data,second,draft,'2026-11-05').amountKurus,80000);
  assert.equal(bulkOvertimeItem(data,{...second,internalMultiplierBps:null},draft,'2026-11-05').amountKurus,null);
  assert.equal(bulkOvertimeItem(data,{...second,internalMultiplierBps:null},{...draft,kind:'field',minutes:0,fieldDayAmountKurus:100000},'2026-11-05').amountKurus,100000);
});
test('bulk and individual overtime share calendar, hire, inclusion and future date validation',()=>{
  assert.equal(overtimeDateIssue('2026-11-01',raw,'2026-11-05'),null);
  for(const date of ['2026-11-31','2026-10-31','2026-11-06',''])assert.ok(overtimeDateIssue(date,raw,'2026-11-05'));
  assert.ok(overtimeDateIssue('2026-11-01',{...raw,hireDate:'2026-11-03'},'2026-11-05'));
  assert.ok(overtimeDateIssue('2026-11-01',{...raw,included:false},'2026-11-05'));
});
test('preview distinguishes active conflicts, cancellations and the allowed other kind on the same date',()=>{
  assert.ok(bulkOvertimeItem({...data,entries:[work]},data.rows[0],draft,'2026-11-05').issue);
  assert.equal(bulkOvertimeItem({...data,entries:[{...work,voidedAt:'2026-11-02'}]},data.rows[0],draft,'2026-11-05').issue,null);
  const other=bulkOvertimeItem({...data,entries:[{...work,kind:'field',minutes:0}]},data.rows[0],draft,'2026-11-05');
  assert.equal(other.issue,null);assert.equal(other.otherKindSameDate,true);
  const absence:AbsenceEntry={kind:'absence',dayUnits:2,id:'a',rowId:'r',month:raw.month,employeeId:'e',employeeName:raw.employeeName,absenceDate:draft.workDate,note:'',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',amountKurus:116667};
  assert.ok(bulkOvertimeItem({...data,absences:[absence]},data.rows[0],{...draft,kind:'field',minutes:0},'2026-11-05').issue);
  assert.equal(bulkOvertimeItem({...data,absences:[{...absence,dayUnits:1}]},data.rows[0],{...draft,kind:'field',minutes:0},'2026-11-05').issue,null);
  assert.equal(bulkOvertimeItem({...data,absences:[{...absence,voidedAt:'2026-11-02'}]},data.rows[0],draft,'2026-11-05').issue,null);
});
