export const LEAVE_KINDS = ['absence', 'paid_leave', 'unpaid_leave'] as const;
export type LeaveKind = typeof LEAVE_KINDS[number];
export type LeaveValue = { kind?: LeaveKind; dayUnits?: number };
export const leaveLabels: Record<LeaveKind, string> = { absence: 'Devamsızlık', paid_leave: 'Ücretli izin', unpaid_leave: 'Ücretsiz izin' };
export function normalizeLeave(value: LeaveValue): { kind: LeaveKind; dayUnits: 1 | 2 } {
  return { kind: value.kind ?? 'absence', dayUnits: value.dayUnits === 1 ? 1 : 2 };
}
export function leaveDays(value: LeaveValue) { return normalizeLeave(value).dayUnits / 2; }
export function deductibleDays(value: LeaveValue) { return normalizeLeave(value).kind === 'paid_leave' ? 0 : leaveDays(value); }
export function leaveDuration(value: LeaveValue) { return normalizeLeave(value).dayUnits === 1 ? 'Yarım gün' : 'Tam gün'; }
export function dayLabel(days: number) { return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(days); }
