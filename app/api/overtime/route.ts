import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { monthSchema, periodVersionSchema, fieldDayAmountSchema, validateFieldDayAmount, readInput, getPeriod, getRow, ensureActiveEmployee, ensureWorkDate, ensureNoAbsence, mutatePeriod, mutationGuard, monthlyData } from "@/lib/monthly-server";
import { isDate } from "@/lib/monthly-payroll";

const schema = z.object({ id: z.string().uuid(), month: monthSchema, periodVersion: periodVersionSchema, rowId: z.string().min(1).max(100), workDate: z.string().refine(isDate, "Geçerli bir tarih girin."), kind: z.enum(["internal", "field"]), minutes: z.number().int().min(0).max(1440), note: z.string().trim().max(1000), fieldDayAmountKurus: fieldDayAmountSchema }).strict();
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, schema);
    validateFieldDayAmount(input.kind, input.fieldDayAmountKurus);
    await getPeriod(db, input.month, input.periodVersion);
    const row = await getRow(db, input.rowId);
    if (row.month !== input.month) throw new ApiError(400, "Personel seçilen aya ait değil.");
    ensureWorkDate(input.workDate, row);
    await ensureActiveEmployee(db, row.employeeId);
    await ensureNoAbsence(db,row.id,input.workDate);
    if (input.kind === "internal" && input.minutes === 0) throw new ApiError(400, "Şirket içi mesai süresi sıfırdan büyük olmalı.");
    if (input.kind === "field" && input.minutes !== 0) throw new ApiError(400, "Saha mesaisi saatle hesaplanmaz; her tarih bir gündür.");
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: "overtime_created", detail: input, activeEmployeeIds: [row.employeeId] }, (key, now) => [
      db.prepare(`INSERT INTO overtime_entries (id, row_id, month, work_date, kind, minutes, field_day_amount_kurus, note, version, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ? WHERE ${mutationGuard}`).bind(input.id, input.rowId, input.month, input.workDate, input.kind, input.minutes, input.fieldDayAmountKurus ?? null, input.note, now, now, input.month, key),
    ]);
    return json(await monthlyData(db, input.month), 201);
  } catch (error) { return apiFailure(error); }
}
