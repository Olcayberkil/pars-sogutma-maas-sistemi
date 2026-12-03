import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardOverview } from '../lib/dashboard-overview.ts';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import type { RawPayrollRow, SettlementEntry, RawOvertimeEntry } from '../lib/monthly-types.ts';

const base: RawPayrollRow = { id: 'a', month: '2026-11', employeeId: 'a', employeeName: 'QA Personel', department: '', hireDate: '2020-01-01', included: true, monthlyNetKurus: 4500000, internalRateKurus: null, internalRateMode: 'multiplier', internalMultiplierBps: 15000, monthlyHours: 225, fieldDayRateKurus: 100000, bonusKurus: 0, notes: '' };
const payment: SettlementEntry = { id: 'pay', rowId: 'a', employeeId: 'a', employeeName: 'QA Personel', month: '2026-11', kind: 'payment', amountKurus: 4600000, paidDate: '2026-11-01', method: 'bank', reference: '', note: '', version: 1, voidedAt: null, voidReason: null, createdAt: '', updatedAt: '' };

test('dashboard keeps known overpayments visible beside unknown wages and counts only included closed balances', () => {
  const rows = calculateMonthly([base, { ...base, id: 'b', employeeId: 'b', monthlyNetKurus: null }, { ...base, id: 'c', employeeId: 'c', monthlyNetKurus: 0 }, { ...base, id: 'd', employeeId: 'd', included: false }], [], [payment]).rows;
  const before = structuredClone(rows), display = dashboardOverview(rows);
  assert.equal(display.people, 3); assert.equal(display.closed, 1); assert.equal(display.completion, 33);
  assert.equal(display.missingCount, 1); assert.equal(display.knownOverpaidKurus, 100000);
  assert.deepEqual(rows, before);
});
test('dashboard work amounts preserve missing wages, real hours and the empty-state distinction', () => {
  const overtime: RawOvertimeEntry = { id: 'o', rowId: 'a', employeeId: 'a', employeeName: 'QA Personel', month: '2026-11', workDate: '2026-11-01', kind: 'internal', minutes: 150, note: '', version: 1, voidedAt: null, voidReason: null, createdAt: '', updatedAt: '' };
  const known = dashboardOverview(calculateMonthly([base], [overtime]).rows);
  assert.equal(known.internalMinutes, 150); assert.equal(known.internalKurus, 75000); assert.equal(known.completion, 0);
  const unknown = dashboardOverview(calculateMonthly([{ ...base, monthlyNetKurus: null }], [overtime]).rows);
  assert.equal(unknown.internalMinutes, 150); assert.equal(unknown.internalKurus, null);
  assert.equal(dashboardOverview([]).completion, null);
});
