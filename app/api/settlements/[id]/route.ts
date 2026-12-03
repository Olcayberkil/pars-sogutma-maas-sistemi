import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { readInput, getPeriod, monthlyData, mutatePeriod, mutationGuard } from "@/lib/monthly-server";
import { changeSettlementSchema, getSettlement, checkSettlement } from "@/lib/settlement-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db } = await authorize(request);
    const { id } = await context.params;
    const entry = await getSettlement(db, id);
    if (!entry) throw new ApiError(404, "Ödeme kaydı bulunamadı.");
    const events = await db.prepare("SELECT id, action, detail, created_at AS createdAt FROM payroll_audit WHERE month = ? AND (json_extract(detail, '$.id') = ? OR json_extract(detail, '$.before.id') = ?) ORDER BY created_at DESC, rowid DESC").bind(entry.month, id, id).all<{ id: string; action: string; detail: string; createdAt: string }>();
    const history = events.results.map((event) => {
      const detail = JSON.parse(event.detail);
      return { id: event.id, action: event.action, createdAt: event.createdAt, reason: detail.input?.reason || null, before: detail.before || null, after: detail.input?.action === "void" ? null : detail.input || detail };
    });
    return json({ entry, history });
  } catch (error) { return apiFailure(error); }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, changeSettlementSchema);
    const { id } = await context.params;
    const period = await getPeriod(db, input.month, input.periodVersion, "any");
    const before = await getSettlement(db, id);
    if (!before || before.month !== input.month) throw new ApiError(404, "Seçilen ayda bu ödeme kaydı bulunamadı.");
    if (before.voidedAt) throw new ApiError(409, "Bu kayıt zaten iptal edilmiş; geçmişte korunuyor.");
    if (before.version !== input.entryVersion) throw new ApiError(409, "Ödeme kaydı değişti. Listeyi yenileyin.");
    if (input.action === "update") await checkSettlement(db, { ...input, rowId: before.rowId, kind: before.kind }, before);
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: input.action === "void" ? "settlement_voided" : "settlement_corrected", detail: { before, input }, expectedStatus: period.status }, (key, now) => [input.action === "void"
      ? db.prepare(`UPDATE settlement_entries SET voided_at = ?, void_reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(now, input.reason, now, id, input.entryVersion, input.month, key)
      : db.prepare(`UPDATE settlement_entries SET amount_kurus = ?, paid_date = ?, method = ?, reference = ?, note = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(input.amountKurus, input.paidDate, input.method, input.reference, input.note, now, id, input.entryVersion, input.month, key),
    ]);
    return json(await monthlyData(db, input.month));
  } catch (error) { return apiFailure(error); }
}
