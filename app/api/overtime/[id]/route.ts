import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { monthSchema, periodVersionSchema, fieldDayAmountSchema, validateFieldDayAmount, readInput, getPeriod, getRow, getEntry, ensureActiveEmployee, ensureWorkDate, ensureNoAbsence, mutatePeriod, mutationGuard, monthlyData } from "@/lib/monthly-server";
import { isDate } from "@/lib/monthly-payroll";

const base = { month: monthSchema, periodVersion: periodVersionSchema, entryVersion: z.number().int().positive() };
const schema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("update"), workDate: z.string().refine(isDate, "Geçerli bir tarih girin."), minutes: z.number().int().min(0).max(1440), note: z.string().trim().max(1000), fieldDayAmountKurus: fieldDayAmountSchema }).strict(),
  z.object({ ...base, action: z.literal("void"), reason: z.string().trim().min(3, "İptal nedenini en az 3 karakterle belirtin.").max(500) }).strict(),
]);
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, schema);
    const { id } = await context.params;
    await getPeriod(db, input.month, input.periodVersion);
    const before = await getEntry(db, id);
    if (before.month !== input.month) throw new ApiError(400, "Mesai kaydı seçilen aya ait değil.");
    if (before.voidedAt) throw new ApiError(409, "Bu mesai kaydı zaten iptal edilmiş. Gerekirse yeni kayıt oluşturun.");
    if (before.version !== input.entryVersion) throw new ApiError(409, "Mesai kaydı değişti. Listeyi yenileyin.");
    const row = await getRow(db, before.rowId);
    if (input.action === "update") {
      await ensureActiveEmployee(db, row.employeeId);
      validateFieldDayAmount(before.kind, input.fieldDayAmountKurus);
      ensureWorkDate(input.workDate, row);
      await ensureNoAbsence(db,row.id,input.workDate);
      if (before.kind === "internal" && input.minutes === 0) throw new ApiError(400, "Şirket içi mesai süresi sıfırdan büyük olmalı.");
      if (before.kind === "field" && input.minutes !== 0) throw new ApiError(400, "Saha mesaisi saatle hesaplanmaz.");
    }
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: input.action === "void" ? "overtime_voided" : "overtime_updated", detail: { before, input }, activeEmployeeIds: input.action === "update" ? [row.employeeId] : undefined }, (key, now) => [input.action === "void"
      ? db.prepare(`UPDATE overtime_entries SET voided_at = ?, void_reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(now, input.reason, now, id, input.entryVersion, input.month, key)
      : db.prepare(`UPDATE overtime_entries SET work_date = ?, minutes = ?, field_day_amount_kurus = ?, note = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(input.workDate, input.minutes, input.fieldDayAmountKurus ?? null, input.note, now, id, input.entryVersion, input.month, key),
    ]);
    return json(await monthlyData(db, input.month));
  } catch (error) { return apiFailure(error); }
}
