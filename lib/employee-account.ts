import type { PayrollRow, SettlementEntry } from './monthly-types';
import { summarizeSettlements } from './settlement.ts';

export type AccountMonth = PayrollRow & { periodStatus: 'open'|'locked'; periodVersion: number; lockedAt: string|null };
export type EmployeeAccount = {
  employee: { id:string; fullName:string; department:string; hireDate:string; active:boolean };
  months: AccountMonth[]; transactions: SettlementEntry[]; asOfMonth:string; loadedAt:string;
};

export function summarizeEmployeeAccount(months: AccountMonth[], asOfMonth: string) {
  const included = months.filter(row => row.included);
  const actual = included.filter(row => row.month <= asOfMonth);
  const future = included.filter(row => row.month > asOfMonth);
  return {
    ...summarizeSettlements(actual),
    monthCount: actual.length,
    openCount: actual.filter(row => row.periodStatus === 'open').length,
    knownRemainingKurus: actual.reduce((sum,row)=>sum+(row.remainingKurus??0),0),
    knownOverpaidKurus: actual.reduce((sum,row)=>sum+(row.overpaidKurus??0),0),
    futureMonthCount: future.length,
    futurePaidKurus: future.reduce((sum,row)=>sum+row.totalPaidKurus,0),
    excludedMonthCount: months.length-included.length,
  };
}
