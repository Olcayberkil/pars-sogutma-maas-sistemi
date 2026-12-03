import type { InternalRateMode, RateConfig } from './internal-rate';
import type { LeaveKind } from './leave-records';
export type PayrollPeriod = { month: string; status: "open" | "locked"; version: number; createdAt: string; updatedAt: string; lockedAt: string | null };

export type PayrollRow = {
  id: string; month: string; employeeId: string; employeeName: string; department: string; hireDate: string;
  monthlyNetKurus: number | null; internalRateKurus: number | null; fieldDayRateKurus: number;
  internalRateMode: InternalRateMode; internalMultiplierBps: number | null; monthlyHours: number;
  bonusKurus: number; included: boolean; notes: string;
  absenceDays: number; absenceDeductionKurus: number | null; netAfterAbsenceKurus: number | null;
  internalMinutes: number; fieldDays: number; internalAmountKurus: number | null;
  fieldAmountKurus: number; totalKurus: number | null; activeEntryCount: number;
  advanceKurus: number; salaryPaymentsKurus: number; totalPaidKurus: number;
  balanceKurus: number | null; remainingKurus: number | null; overpaidKurus: number | null;
  paymentStatus: "unknown" | "unpaid" | "partial" | "paid" | "overpaid" | "none";
  activePaymentCount: number;
};

export type OvertimeEntry = {
  id: string; rowId: string; month: string; workDate: string; kind: "internal" | "field";
  minutes: number; note: string; version: number; voidedAt: string | null; voidReason: string | null;
  createdAt: string; updatedAt: string; employeeName: string; employeeId: string;
  amountKurus: number | null;
  fieldDayAmountKurus?: number | null;
};

export type EligibleEmployee = { id: string; fullName: string; department: string; hireDate: string; active: boolean; monthlyNetKurus: number | null; internalRateKurus: number | null; effectiveMonth?:string|null } & RateConfig;
export type SettlementEntry = {
  id: string; month: string; rowId: string; employeeId: string; employeeName: string;
  kind: "advance" | "payment"; amountKurus: number; paidDate: string; method: "bank" | "cash" | "other";
  reference: string; note: string; version: number; voidedAt: string | null; voidReason: string | null;
  createdAt: string; updatedAt: string;
};
export type SettlementHistory = { id: string; action: string; createdAt: string; reason: string | null; before: { amountKurus: number; paidDate: string; method: string; reference: string; note: string } | null; after: { amountKurus: number; paidDate: string; method: string; reference: string; note: string } | null };
export type AbsenceEntry = {
  id: string; rowId: string; month: string; absenceDate: string; note: string; version: number;
  kind: LeaveKind; dayUnits: 1 | 2;
  voidedAt: string | null; voidReason: string | null; createdAt: string; updatedAt: string;
  employeeName: string; employeeId: string; amountKurus: number | null;
};
export type MonthlyData = { month: string; period: PayrollPeriod | null; rows: PayrollRow[]; entries: OvertimeEntry[]; transactions: SettlementEntry[]; absences: AbsenceEntry[]; eligibleEmployees: EligibleEmployee[]; months: string[] };

export type RawPayrollRow = Omit<PayrollRow, "internalRateMode" | "internalMultiplierBps" | "monthlyHours" | "absenceDays" | "absenceDeductionKurus" | "netAfterAbsenceKurus" | "internalMinutes" | "fieldDays" | "internalAmountKurus" | "fieldAmountKurus" | "totalKurus" | "activeEntryCount" | "advanceKurus" | "salaryPaymentsKurus" | "totalPaidKurus" | "balanceKurus" | "remainingKurus" | "overpaidKurus" | "paymentStatus" | "activePaymentCount"> & RateConfig;
export type RawOvertimeEntry = Omit<OvertimeEntry, "amountKurus">;
export type RawAbsenceEntry = Omit<AbsenceEntry, "amountKurus" | "kind" | "dayUnits"> & { kind?: LeaveKind; dayUnits?: number };
