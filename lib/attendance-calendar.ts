import type { MonthlyData } from './monthly-types';

export function attendanceCalendar(data: MonthlyData, employeeId = '') {
  const included = new Set(data.rows.filter(r => r.included && (!employeeId || r.employeeId === employeeId)).map(r => r.id));
  const [year, month] = data.month.split('-').map(Number);
  const days = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
  const leading = (new Date(Date.UTC(year, month - 1, 1, 12)).getUTCDay() + 6) % 7;
  const dates = Array.from({ length: days }, (_, index) => {
    const date = `${data.month}-${String(index + 1).padStart(2, '0')}`;
    return { date, leaves: data.absences.filter(a => !a.voidedAt && included.has(a.rowId) && a.absenceDate === date), overtime: data.entries.filter(e => !e.voidedAt && included.has(e.rowId) && e.workDate === date) };
  });
  return { leading, dates };
}
