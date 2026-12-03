import { normalizedRate, effectiveInternalRate, type WageConfig } from './internal-rate.ts';
import type { MonthlyData, PayrollRow } from './monthly-types';

export type WageSnapshot = ReturnType<typeof normalizedRate> & { monthlyNetKurus:number|null; internalRateKurus:number|null };
export type WageDifference = {
  rowId:string; month:string; employeeId:string; employeeName:string; effectiveMonth:string;
  changes:string[]; snapshot:WageSnapshot; card:WageSnapshot;
};
function snapshot(wage:WageConfig):WageSnapshot {
  return {...normalizedRate(wage),monthlyNetKurus:wage.monthlyNetKurus,internalRateKurus:effectiveInternalRate(wage)};
}
export function wageChanges(before:WageConfig,after:WageConfig) {
  const a=snapshot(before),b=snapshot(after),changes:string[]=[];
  if(a.monthlyNetKurus!==b.monthlyNetKurus)changes.push('Net maaş');
  if(a.internalRateMode!==b.internalRateMode)changes.push('Mesai hesaplama yöntemi');
  if(a.internalRateMode===b.internalRateMode) {
    if(a.internalRateMode==='fixed'&&a.internalRateKurus!==b.internalRateKurus)changes.push('Sabit mesai saat ücreti');
    if(a.internalRateMode==='multiplier'&&a.internalMultiplierBps!==b.internalMultiplierBps)changes.push('Mesai katsayısı');
    if(a.internalRateMode==='multiplier'&&a.monthlyHours!==b.monthlyHours)changes.push('Mesai hesabı');
  }
  return changes;
}
export function makeWageDifference(row:Pick<PayrollRow,'id'|'month'|'employeeId'|'employeeName'> & WageConfig,card:WageConfig,effectiveMonth:string):WageDifference|null {
  const changes=wageChanges(row,card);
  return changes.length?{rowId:row.id,month:row.month,employeeId:row.employeeId,employeeName:row.employeeName,effectiveMonth,changes,snapshot:snapshot(row),card:snapshot(card)}:null;
}
export function monthlyWageDifferences(data:Pick<MonthlyData,'period'|'rows'|'eligibleEmployees'>):WageDifference[] {
  if(data.period?.status!=='open')return [];
  return data.rows.filter(row=>row.included).flatMap(row=>{
    const card=data.eligibleEmployees.find(person=>person.id===row.employeeId);
    if(!card?.effectiveMonth || card.effectiveMonth>row.month)return [];
    const difference=makeWageDifference(row,card,card.effectiveMonth);
    return difference?[difference]:[];
  });
}
