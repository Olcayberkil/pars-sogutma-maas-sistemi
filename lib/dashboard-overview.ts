import type { PayrollRow } from './monthly-types';

// Display-only aggregates of saved, included monthly rows. Unknown wages are
// kept unknown; a known overpayment never cancels another employee's balance.
export function dashboardOverview(rows: PayrollRow[]) {
  const included = rows.filter(row => row.included);
  const sumKnown = (key: 'internalAmountKurus' | 'absenceDeductionKurus') => included.some(row => row[key] === null) ? null : included.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  const closed = included.filter(row => row.paymentStatus === 'paid' || row.paymentStatus === 'none').length;
  return {
    people: included.length, closed,
    completion: included.length ? Math.round(closed * 100 / included.length) : null,
    internalMinutes: included.reduce((sum, row) => sum + row.internalMinutes, 0),
    internalKurus: sumKnown('internalAmountKurus'),
    fieldDays: included.reduce((sum, row) => sum + row.fieldDays, 0),
    fieldKurus: included.reduce((sum, row) => sum + row.fieldAmountKurus, 0),
    absenceDays: included.reduce((sum, row) => sum + row.absenceDays, 0),
    absenceKurus: sumKnown('absenceDeductionKurus'),
    bonusKurus: included.reduce((sum, row) => sum + row.bonusKurus, 0),
    knownOverpaidKurus: included.reduce((sum, row) => sum + (row.overpaidKurus ?? 0), 0),
    missingCount: included.filter(row => row.balanceKurus === null).length,
  };
}
