import test from "node:test";
import assert from "node:assert/strict";
import { calculateMonthly, isDate, isMonth, monthEnd } from "../lib/monthly-payroll.ts";
import type { RawPayrollRow, RawOvertimeEntry } from "../lib/monthly-types.ts";

const row: RawPayrollRow = { id: "row", month: "2026-11", employeeId: "employee", employeeName: "QA", department: "", hireDate: "2020-01-01", monthlyNetKurus: 3_500_000, internalRateKurus: 100, fieldDayRateKurus: 100_000, bonusKurus: 0, included: true, notes: "" };
const entry = (id: string, minutes: number, kind: "internal" | "field" = "internal", voidedAt: string | null = null): RawOvertimeEntry => ({ id, rowId: row.id, month: row.month, workDate: "2026-11-01", kind, minutes, note: "", version: 1, voidedAt, voidReason: null, createdAt: "", updatedAt: "", employeeName: "QA", employeeId: row.employeeId });
test("monthly totals equal the displayed per-entry kuruş totals and exclude voided records", () => {
  const result = calculateMonthly([row], [entry("a", 1), entry("b", 1), entry("c", 1), entry("field", 0, "field"), entry("void", 60, "internal", "2026-11-02")]);
  assert.equal(result.rows[0].internalAmountKurus, 6); // Three displayed entries of 2 kuruş each.
  assert.equal(result.rows[0].fieldAmountKurus, 100_000);
  assert.equal(result.rows[0].totalKurus, 3_600_006);
  assert.equal(result.rows[0].activeEntryCount, 4);
});
test("unknown hourly rate blocks only worked internal overtime, while explicit zero net salary remains distinct from missing salary", () => {
  assert.equal(calculateMonthly([{ ...row, internalRateKurus: null }], []).rows[0].totalKurus, 3_500_000);
  assert.equal(calculateMonthly([{ ...row, internalRateKurus: null }], [entry("a", 60)]).rows[0].totalKurus, null);
  assert.equal(calculateMonthly([{ ...row, monthlyNetKurus: null }], []).rows[0].totalKurus, null);
  assert.equal(calculateMonthly([{ ...row, monthlyNetKurus: 0 }], []).rows[0].totalKurus, 0);
});
test("month/date validation handles calendar boundaries and leap years", () => {
  assert.equal(isMonth("2026-13"), false); assert.equal(isMonth("2026-11"), true);
  assert.equal(isDate("2026-02-29"), false); assert.equal(isDate("2028-02-29"), true);
  assert.equal(monthEnd("2028-02"), "2028-02-29");
});
