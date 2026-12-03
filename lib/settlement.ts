type MoneyRecord = { kind: "advance" | "payment"; amountKurus: number; voidedAt: string | null };

export function calculateSettlement(earnedKurus: number | null, entries: MoneyRecord[]) {
  const active = entries.filter((entry) => !entry.voidedAt);
  const advanceKurus = active.filter((entry) => entry.kind === "advance").reduce((sum, entry) => sum + entry.amountKurus, 0);
  const salaryPaymentsKurus = active.filter((entry) => entry.kind === "payment").reduce((sum, entry) => sum + entry.amountKurus, 0);
  // An advance is one payment in the common ledger, never an additional deduction.
  const totalPaidKurus = advanceKurus + salaryPaymentsKurus;
  const balanceKurus = earnedKurus === null ? null : earnedKurus - totalPaidKurus;
  const remainingKurus = balanceKurus === null ? null : Math.max(0, balanceKurus);
  const overpaidKurus = balanceKurus === null ? null : Math.max(0, -balanceKurus);
  const paymentStatus = balanceKurus === null ? "unknown" : balanceKurus < 0 ? "overpaid" : earnedKurus === 0 && totalPaidKurus === 0 ? "none" : balanceKurus === 0 ? "paid" : totalPaidKurus === 0 ? "unpaid" : "partial";
  return { advanceKurus, salaryPaymentsKurus, totalPaidKurus, balanceKurus, remainingKurus, overpaidKurus, paymentStatus, activePaymentCount: active.length } as const;
}

type SummaryRow = ReturnType<typeof calculateSettlement> & { totalKurus: number | null; included: boolean };
export function summarizeSettlements(rows: SummaryRow[]) {
  const included = rows.filter((row) => row.included);
  const missingCount = included.filter((row) => row.balanceKurus === null).length;
  const sum = (key: "advanceKurus" | "salaryPaymentsKurus" | "totalPaidKurus") => included.reduce((amount, row) => amount + row[key], 0);
  return {
    earnedKurus: missingCount ? null : included.reduce((sum, row) => sum + (row.totalKurus ?? 0), 0),
    advanceKurus: sum("advanceKurus"), salaryPaymentsKurus: sum("salaryPaymentsKurus"), totalPaidKurus: sum("totalPaidKurus"),
    // Amounts due to one employee are not offset by overpayments to another.
    remainingKurus: missingCount ? null : included.reduce((sum, row) => sum + (row.remainingKurus ?? 0), 0),
    overpaidKurus: missingCount ? null : included.reduce((sum, row) => sum + (row.overpaidKurus ?? 0), 0),
    missingCount, personCount: included.length,
  };
}
