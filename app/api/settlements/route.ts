import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { readInput, getPeriod, monthlyData, mutatePeriod, mutationGuard } from "@/lib/monthly-server";
import { newSettlementSchema, getSettlement, sameSettlement, checkSettlement } from "@/lib/settlement-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, newSettlementSchema);
    const existing = await getSettlement(db, input.id);
    if (existing) {
      if (!existing.voidedAt && sameSettlement(existing, input)) return json(await monthlyData(db, input.month));
      throw new ApiError(409, "Bu kayıt kimliği zaten kullanılmış. Listeyi yenileyip yeni kayıt açın.");
    }
    const period = await getPeriod(db, input.month, input.periodVersion, "any");
    await checkSettlement(db, input);
    try {
      await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: input.kind === "advance" ? "advance_recorded" : "payment_recorded", detail: input, expectedStatus: period.status }, (key, now) => [
        db.prepare(`INSERT INTO settlement_entries (id, month, row_id, kind, amount_kurus, paid_date, method, reference, note, version, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ? WHERE ${mutationGuard}`).bind(input.id, input.month, input.rowId, input.kind, input.amountKurus, input.paidDate, input.method, input.reference, input.note, now, now, input.month, key),
      ]);
    } catch (error) {
      // An in-flight retry can lose the period-version race after the first copy commits.
      const recorded = await getSettlement(db, input.id);
      if (recorded && !recorded.voidedAt && sameSettlement(recorded, input)) return json(await monthlyData(db, input.month));
      throw error;
    }
    return json(await monthlyData(db, input.month), 201);
  } catch (error) { return apiFailure(error); }
}
