import type { RawPayrollRow, RawOvertimeEntry, PayrollRow, OvertimeEntry, SettlementEntry, RawAbsenceEntry, AbsenceEntry } from "./monthly-types";
import { calculateSettlement } from "./settlement.ts";
import { absenceDeduction } from "./absence-calculation.ts";
import { effectiveInternalRate, internalOvertimeKurus, normalizedRate } from './internal-rate.ts';
import { normalizeLeave, deductibleDays } from './leave-records.ts';

export function isMonth(value: string) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= "2000-01" && value <= "2100-12"; }
export function isDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value; }
export function labelMonth(value: string) { return new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date(`${value}-15T12:00:00Z`)); }
export function durationLabel(minutes: number) { const hours = Math.floor(minutes / 60), remainder = minutes % 60; return remainder ? `${hours ? `${hours} sa ` : ""}${remainder} dk` : `${hours} saat`; }
export function monthEnd(value: string) { const [year, month] = value.split("-").map(Number); return new Date(Date.UTC(year, month, 0, 12)).toISOString().slice(0, 10); }

export function calculateMonthly(rows: RawPayrollRow[], entries: RawOvertimeEntry[], transactions: SettlementEntry[] = [], rawAbsences: RawAbsenceEntry[] = []): { rows: PayrollRow[]; entries: OvertimeEntry[]; absences: AbsenceEntry[] } {
  const rowMap = new Map(rows.map((row) => [row.id, row]));
  const enriched: OvertimeEntry[] = entries.map((entry) => {
    const row = rowMap.get(entry.rowId);
    const amountKurus = !row ? null : entry.kind === "field" ? entry.fieldDayAmountKurus ?? row.fieldDayRateKurus : internalOvertimeKurus(row, entry.minutes);
    return { ...entry, amountKurus };
  });
  const grouped = new Map<string, OvertimeEntry[]>();
  for (const entry of enriched) if (!entry.voidedAt) grouped.set(entry.rowId, [...(grouped.get(entry.rowId) || []), entry]);
  const paymentGroups = new Map<string, SettlementEntry[]>();
  for (const entry of transactions) { const group = paymentGroups.get(entry.rowId); if (group) group.push(entry); else paymentGroups.set(entry.rowId, [entry]); }
  const absenceGroups = new Map<string, RawAbsenceEntry[]>();
  for (const entry of rawAbsences) if (!entry.voidedAt) { const group = absenceGroups.get(entry.rowId); if (group) group.push(entry); else absenceGroups.set(entry.rowId, [entry]); }
  const absenceAmounts = new Map<string, number | null>();
  for (const [rowId, group] of absenceGroups) {
    const salary = rowMap.get(rowId)?.monthlyNetKurus ?? null;
    // Allocate rounding by date so visible lines sum to exactly the monthly cut.
    let days = 0;
    group.sort((a,b) => a.absenceDate.localeCompare(b.absenceDate) || a.id.localeCompare(b.id)).forEach((entry) => {
      const cutDays = deductibleDays(entry);
      const before = absenceDeduction(salary,days), after = absenceDeduction(salary,days + cutDays);
      absenceAmounts.set(entry.id, !cutDays ? 0 : before === null || after === null ? null : after - before);
      days += cutDays;
    });
  }
  const absences = rawAbsences.map(entry => ({ ...entry, ...normalizeLeave(entry), amountKurus: entry.voidedAt ? null : absenceAmounts.get(entry.id) ?? null }));
  return { entries: enriched, absences, rows: rows.map((row) => {
    const active = grouped.get(row.id) || [];
    const internal = active.filter((entry) => entry.kind === "internal");
    const field = active.filter((entry) => entry.kind === "field");
    const internalMinutes = internal.reduce((total, entry) => total + entry.minutes, 0);
    const internalAmountKurus = internal.some((entry) => entry.amountKurus === null) ? null : internal.reduce((total, entry) => total + (entry.amountKurus ?? 0), 0);
    const fieldAmountKurus = field.reduce((total, entry) => total + (entry.amountKurus ?? 0), 0);
    const absenceDays = (absenceGroups.get(row.id) || []).reduce((sum, entry) => sum + deductibleDays(entry), 0);
    const absenceDeductionKurus = absenceDeduction(row.monthlyNetKurus,absenceDays);
    const netAfterAbsenceKurus = row.monthlyNetKurus === null || absenceDeductionKurus === null ? null : row.monthlyNetKurus - absenceDeductionKurus;
    const totalKurus = netAfterAbsenceKurus === null || internalAmountKurus === null ? null : netAfterAbsenceKurus + row.bonusKurus + internalAmountKurus + fieldAmountKurus;
    return { ...row, ...normalizedRate(row), internalRateKurus: effectiveInternalRate(row), absenceDays, absenceDeductionKurus, netAfterAbsenceKurus, internalMinutes, fieldDays: field.length, internalAmountKurus, fieldAmountKurus, totalKurus, activeEntryCount: active.length, ...calculateSettlement(totalKurus, paymentGroups.get(row.id) || []) };
  }) };
}
