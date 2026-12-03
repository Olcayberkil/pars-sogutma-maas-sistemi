import { z } from "zod";
import { authorize, json, apiFailure, ApiError, rateInputFields, wageValues } from "@/lib/personnel-server";
import { monthSchema, periodVersionSchema, optionalWageSchema, optionalRateSchema, readInput, getPeriod, getRow, applicableEmployee, mutatePeriod, mutationGuard, monthlyData } from "@/lib/monthly-server";
import { MAX_MONEY_KURUS } from "@/lib/payroll";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), month: monthSchema, periodVersion: periodVersionSchema, monthlyNetKurus: optionalWageSchema, internalRateKurus: optionalRateSchema, bonusKurus: z.number().int().min(0).max(MAX_MONEY_KURUS), included: z.boolean(), notes: z.string().trim().max(2000), ...rateInputFields }).strict(),
  z.object({ action: z.literal("refresh"), month: monthSchema, periodVersion: periodVersionSchema }).strict(),
]);
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, schema);
    const { id } = await context.params;
    await getPeriod(db, input.month, input.periodVersion);
    const before = await getRow(db, id);
    if (before.month !== input.month) throw new ApiError(400, "Personel kaydı seçilen aya ait değil.");
    let values = { ...wageValues(before), bonusKurus: before.bonusKurus, included: before.included, notes: before.notes };
    if (input.action === "refresh") { const employee = await applicableEmployee(db, before.employeeId, input.month); values = { ...values, ...wageValues(employee) }; }
    else { values = { ...wageValues(input,before), bonusKurus: input.bonusKurus, included: input.included, notes: input.notes }; }
    if (!values.included && await db.prepare("SELECT id FROM overtime_entries WHERE row_id = ? AND voided_at IS NULL LIMIT 1").bind(id).first()) throw new ApiError(400, "Aktif mesai kayıtları olan personel dönem dışına çıkarılamaz. Önce mesai kayıtlarını kontrol edin.");
    if (!values.included && await db.prepare("SELECT id FROM settlement_entries WHERE row_id = ? AND voided_at IS NULL LIMIT 1").bind(id).first()) throw new ApiError(400, "Aktif avans veya ödeme kaydı olan personel dönem dışına çıkarılamaz. Önce ödeme kayıtlarını kontrol edin.");
    if (!values.included && await db.prepare("SELECT id FROM absence_entries WHERE row_id = ? AND voided_at IS NULL LIMIT 1").bind(id).first()) throw new ApiError(400, "Aktif devamsızlık kaydı olan personel dönem dışına çıkarılamaz. Önce devamsızlık kayıtlarını kontrol edin.");
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: input.action === "refresh" ? "row_refreshed" : "row_updated", detail: { rowId: id, before, after: values } }, (key, now) => [
      db.prepare(`UPDATE payroll_rows SET monthly_net_kurus = ?, internal_rate_kurus = ?, internal_rate_mode = ?, internal_multiplier_bps = ?, monthly_hours = ?, bonus_kurus = ?, included = ?, notes = ?, updated_at = ? WHERE id = ? AND ${mutationGuard}`).bind(values.monthlyNetKurus, values.internalRateKurus, values.internalRateMode, values.internalMultiplierBps, values.monthlyHours, values.bonusKurus, Number(values.included), values.notes, now, id, input.month, key),
    ]);
    return json(await monthlyData(db, input.month));
  } catch (error) { return apiFailure(error); }
}
