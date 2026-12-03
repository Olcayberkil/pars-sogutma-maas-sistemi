import type { MonthlyData } from './monthly-types';
import { summarizeSettlements } from './settlement.ts';

// Observations from existing records, not a claim that all real-world work or
// payments have been entered. No write, confirmation, or financial side effect.
export function reviewMonth(data: MonthlyData) {
  const rows = data.rows.filter(row => row.included);
  const includedIds = new Set(rows.map(row => row.id));
  const allEmployeeIds = new Set(data.rows.map(row => row.employeeId));
  const activeOvertime = data.entries.filter(entry => !entry.voidedAt && includedIds.has(entry.rowId));
  const activeAbsences = data.absences.filter(entry => !entry.voidedAt && includedIds.has(entry.rowId));
  const activePayments = data.transactions.filter(entry => !entry.voidedAt && includedIds.has(entry.rowId));
  const byDay = new Map<string, { employeeName: string; workDate: string; kinds: Set<string> }>();
  for (const entry of activeOvertime) {
    const key = `${entry.rowId}:${entry.workDate}`;
    const day = byDay.get(key) || { employeeName: entry.employeeName, workDate: entry.workDate, kinds: new Set<string>() };
    day.kinds.add(entry.kind); byDay.set(key, day);
  }
  const sameDayBoth = [...byDay.values()].filter(day => day.kinds.size > 1).map(({ employeeName, workDate }) => ({ employeeName, workDate }));
  const missingWages = rows.filter(row => row.totalKurus === null);
  const pendingRates = rows.filter(row => row.internalRateKurus === null && row.internalMinutes === 0);
  const midMonthHires = rows.filter(row => row.hireDate.startsWith(`${data.month}-`) && row.hireDate.slice(-2) !== '01');
  return {
    rows, activeOvertime, activePayments, activeAbsences, sameDayBoth, missingWages, pendingRates, midMonthHires,
    eligibleActiveCount: data.eligibleEmployees.filter(person => person.active).length,
    unlisted: data.period ? data.eligibleEmployees.filter(person => person.active && !allEmployeeIds.has(person.id)) : [],
    excludedCount: data.rows.length - rows.length,
    zeroSalaryRows: rows.filter(row => row.monthlyNetKurus === 0),
    overpaidRows: rows.filter(row => (row.overpaidKurus ?? 0) > 0),
    // A period and at least one included row are required even if the sums are 0.
    canReport: Boolean(data.period) && rows.length > 0,
    canCalculate: Boolean(data.period) && rows.length > 0 && missingWages.length === 0,
    summary: summarizeSettlements(rows),
  };
}
