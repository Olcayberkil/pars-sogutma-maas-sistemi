import test from "node:test";
import assert from "node:assert/strict";
import { parseMoneyKurus, calculateOvertime, parseHoursToMinutes } from "../lib/payroll.ts";

test("Turkish salary input preserves kuruş and rejects ambiguous/negative amounts", () => {
  assert.equal(parseMoneyKurus("35.000,50"), 3_500_050);
  assert.equal(parseMoneyKurus("35000.50"), 3_500_050);
  assert.equal(parseMoneyKurus("1.000"), 100_000);
  assert.equal(parseMoneyKurus("125,5"), 12_550);
  assert.equal(parseMoneyKurus(""), null);
  for (const value of ["-10", "1,000", "1e6", "1.23.456", "Infinity", "999999999999999"]) assert.throws(() => parseMoneyKurus(value));
});

test("internal overtime is hourly, field overtime uses the daily amount entered manually", () => {
  assert.deepEqual(calculateOvertime(parseHoursToMinutes("2,5"), 3, 12_500, 150_000), { internalKurus: 31_250, fieldKurus: 450_000, totalKurus: 481_250 });
  assert.equal(calculateOvertime(0, 2, null, 100_000).totalKurus, 200_000);
  assert.equal(calculateOvertime(60, 2, null, 100_000).fieldKurus, 200_000);
});

test("missing internal rate never silently becomes zero for worked hours", () => {
  assert.deepEqual(calculateOvertime(120, 1, null, 100_000), { internalKurus: null, fieldKurus: 100_000, totalKurus: null });
  assert.throws(() => calculateOvertime(60, 1.5, 10_000, 100_000));
  assert.throws(() => calculateOvertime(-1, 1, 10_000, 100_000));
  assert.throws(() => parseHoursToMinutes("745"));
});
