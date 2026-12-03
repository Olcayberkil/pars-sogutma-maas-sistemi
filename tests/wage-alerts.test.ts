import test from 'node:test';
import assert from 'node:assert/strict';
import {wageChanges,monthlyWageDifferences} from '../lib/wage-alerts.ts';
import {calculateMonthly} from '../lib/monthly-payroll.ts';
import type {MonthlyData,RawPayrollRow} from '../lib/monthly-types.ts';
const wage={monthlyNetKurus:4500000,internalRateKurus:null,internalRateMode:'multiplier' as const,internalMultiplierBps:20000,monthlyHours:225};
const raw:RawPayrollRow={...wage,id:'r',month:'2026-11',employeeId:'e',employeeName:'QA Fark',department:'Test',hireDate:'2020-01-01',fieldDayRateKurus:100000,bonusKurus:50000,included:true,notes:'Bu aya özel'};
const data:MonthlyData={month:raw.month,period:{month:raw.month,status:'open',version:1,createdAt:'',updatedAt:'',lockedAt:null},...calculateMonthly([raw],[]),transactions:[],eligibleEmployees:[{...wage,id:'e',fullName:raw.employeeName,department:'Test',hireDate:raw.hireDate,active:true,effectiveMonth:'2026-11'}],months:[raw.month]};
test('wage differences compare the definition, not a rounded hourly result or monthly bonus',()=>{
 assert.deepEqual(wageChanges(wage,{...wage,internalRateKurus:40000}),[]);
 assert.deepEqual(wageChanges({...wage,monthlyNetKurus:3000000,internalMultiplierBps:30000},wage),['Net maaş','Mesai katsayısı']); // Both effective rates are 400 TL.
 assert.deepEqual(wageChanges({...wage,internalRateMode:'fixed',internalRateKurus:40000},{...wage,internalRateMode:'fixed',internalRateKurus:40000,internalMultiplierBps:999,monthlyHours:240}),[]);
 assert.deepEqual(wageChanges({...wage,internalRateMode:'fixed',internalRateKurus:10000},{...wage,internalRateMode:'fixed',internalRateKurus:12500}),['Sabit mesai saat ücreti']);
 assert.deepEqual(wageChanges({...wage,monthlyNetKurus:null},{...wage,monthlyNetKurus:0}),['Net maaş']);assert.deepEqual(monthlyWageDifferences(data),[]);
});
test('only open included months with an applicable card definition raise a comparison',()=>{
 const changed={...data,eligibleEmployees:[{...data.eligibleEmployees[0],monthlyNetKurus:5000000}]};
 assert.equal(monthlyWageDifferences(changed).length,1);assert.equal(monthlyWageDifferences(changed)[0].snapshot.monthlyNetKurus,4500000);
 assert.deepEqual(monthlyWageDifferences({...changed,period:{...data.period!,status:'locked'}}),[]);
 assert.deepEqual(monthlyWageDifferences({...changed,rows:[{...data.rows[0],included:false}]}),[]);
 assert.deepEqual(monthlyWageDifferences({...changed,eligibleEmployees:[{...changed.eligibleEmployees[0],effectiveMonth:null}]}),[]);
 assert.deepEqual(monthlyWageDifferences({...changed,eligibleEmployees:[{...changed.eligibleEmployees[0],effectiveMonth:'2026-12'}]}),[]);
});
test('payroll rows and card values remain untouched by comparison',()=>{
 const changed={...data,eligibleEmployees:[{...data.eligibleEmployees[0],internalMultiplierBps:15000}]};const before=JSON.stringify(changed);
 const alerts=monthlyWageDifferences(changed);assert.equal(alerts[0].card.internalRateKurus,30000);assert.equal(alerts[0].snapshot.internalRateKurus,40000);assert.deepEqual(alerts[0].changes,['Mesai katsayısı']);assert.equal(JSON.stringify(changed),before);
});
