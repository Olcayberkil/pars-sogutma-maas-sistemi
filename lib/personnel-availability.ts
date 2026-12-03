import type { MonthlyData, PayrollRow } from './monthly-types';

export function isActivePayrollEmployee(data: MonthlyData, row: Pick<PayrollRow, 'employeeId'>) {
  return data.eligibleEmployees.some(employee => employee.id === row.employeeId && employee.active);
}

export function activeWorkRows(data: MonthlyData) {
  return data.rows.filter(row => row.included && isActivePayrollEmployee(data, row));
}

export function unlistedActiveEmployees(data: MonthlyData) {
  const listed = new Set(data.rows.map(row => row.employeeId));
  return data.eligibleEmployees.filter(employee => employee.active && !listed.has(employee.id));
}
