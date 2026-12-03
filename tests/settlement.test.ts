import test from "node:test";
import assert from "node:assert/strict";
import { calculateSettlement, summarizeSettlements } from "../lib/settlement.ts";

const record = (kind: "advance" | "payment", amountKurus: number, voidedAt: string | null = null) => ({ kind, amountKurus, voidedAt });

test("advance and partial payments are deducted once from the earned amount", () => {
  const result = calculateSettlement(3_500_000, [record("advance", 500_000), record("payment", 1_000_000)]);
  assert.equal(result.advanceKurus, 500_000); assert.equal(result.salaryPaymentsKurus, 1_000_000);
  assert.equal(result.totalPaidKurus, 1_500_000); assert.equal(result.balanceKurus, 2_000_000);
  assert.equal(result.paymentStatus, "partial");
  const completed = calculateSettlement(3_500_000, [record("advance", 500_000), record("payment", 1_000_000), record("payment", 2_000_000)]);
  assert.equal(completed.balanceKurus, 0); assert.equal(completed.paymentStatus, "paid");
});
test("cancelled entries remain outside totals without creating another deduction", () => {
  const result = calculateSettlement(3_500_000, [record("advance", 500_000, "2026-11-04"), record("payment", 3_000_000)]);
  assert.equal(result.advanceKurus, 0); assert.equal(result.balanceKurus, 500_000); assert.equal(result.activePaymentCount, 1);
});
test("overpayment remains visible and never offsets another employee's money due", () => {
  const extra = { ...calculateSettlement(10_000, [record("payment", 12_000)]), totalKurus: 10_000, included: true };
  const due = { ...calculateSettlement(5_000, []), totalKurus: 5_000, included: true };
  assert.equal(extra.balanceKurus, -2_000); assert.equal(extra.remainingKurus, 0); assert.equal(extra.overpaidKurus, 2_000);
  const summary = summarizeSettlements([extra, due]);
  assert.equal(summary.remainingKurus, 5_000); assert.equal(summary.overpaidKurus, 2_000);
});
test("missing wage and explicit zero wage produce distinct payment states", () => {
  const unknown = { ...calculateSettlement(null, [record("advance", 5_000)]), totalKurus: null, included: true };
  assert.equal(unknown.totalPaidKurus, 5_000); assert.equal(unknown.balanceKurus, null); assert.equal(unknown.paymentStatus, "unknown");
  assert.equal(summarizeSettlements([unknown]).remainingKurus, null);
  assert.equal(calculateSettlement(0, []).paymentStatus, "none");
  assert.equal(calculateSettlement(0, [record("advance", 1)]).paymentStatus, "overpaid");
});
