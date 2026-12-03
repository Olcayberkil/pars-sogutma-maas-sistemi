import { internalOvertimeKurus } from './internal-rate.ts';
import { isDate } from './monthly-payroll.ts';
import { todayIstanbul } from './payroll.ts';
import { normalizeLeave } from './leave-records.ts';
import { isActivePayrollEmployee } from './personnel-availability.ts';
import type { MonthlyData, PayrollRow, RawPayrollRow } from './monthly-types';

export const BULK_OVERTIME_LIMIT = 100;
export type BulkOvertimeDraft = {
  id: string; month: string; periodVersion: number; rowIds: string[];
  workDate: string; kind: 'internal' | 'field'; minutes: number; note: string;
  fieldDayAmountKurus?: number | null;
};

export function overtimeDateIssue(workDate: string, row: RawPayrollRow, today = todayIstanbul()) {
  if (!isDate(workDate) || workDate.slice(0, 7) !== row.month) return 'Mesai tarihi seçilen ayın içinde olmalı.';
  if (workDate < row.hireDate) return 'İşe giriş tarihinden önce mesai kaydedilemez.';
  if (workDate > today) return 'Gelecek tarihe çalışılmış mesai kaydedilemez.';
  if (!row.included) return 'Önce personeli bu ayın maaş listesine dahil edin.';
  return null;
}

export function bulkOvertimeItem(data: MonthlyData, row: PayrollRow, draft: Pick<BulkOvertimeDraft, 'workDate' | 'kind' | 'minutes' | 'fieldDayAmountKurus'>, today = todayIstanbul()) {
  const dateIssue = overtimeDateIssue(draft.workDate, row, today);
  const duplicate = data.entries.some(e => !e.voidedAt && e.rowId === row.id && e.workDate === draft.workDate && e.kind === draft.kind);
  const absent = data.absences.some(e => !e.voidedAt && e.rowId === row.id && e.absenceDate === draft.workDate && normalizeLeave(e).dayUnits === 2);
  const issue = (!isActivePayrollEmployee(data, row) ? 'Personel pasif; yeni mesai kaydedilemez.' : null) || dateIssue || (absent ? 'Bu tarihte tam gün izin veya devamsızlık kaydı var.' : duplicate ? 'Bu tarih ve türde mesai zaten kayıtlı.' : null);
  const amountKurus = draft.kind === 'field' ? draft.fieldDayAmountKurus ?? null : internalOvertimeKurus(row, draft.minutes);
  const otherKindSameDate = data.entries.some(e => !e.voidedAt && e.rowId === row.id && e.workDate === draft.workDate && e.kind !== draft.kind);
  return { row, issue, amountKurus, otherKindSameDate };
}
