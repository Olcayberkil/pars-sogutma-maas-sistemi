export const ABSENCE_DAY_DIVISOR = 30;

// Apply the agreed monthly-net / 30 rule, rounded once for the whole month.
// Only the salary component is reduced; bonuses and overtime are separate.
export function absenceDeduction(monthlyNetKurus: number | null, days: number) {
  if (!days) return 0;
  if (monthlyNetKurus === null) return null;
  return Math.min(monthlyNetKurus, Math.round(monthlyNetKurus * days / ABSENCE_DAY_DIVISOR));
}
