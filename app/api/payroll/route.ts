import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { parseMonth, readInput, monthlyData, createPeriodSchema, createPeriod, periodActionSchema, getPeriod, mutatePeriod } from "@/lib/monthly-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try { const { db } = await authorize(request); const month = parseMonth(new URL(request.url).searchParams.get("month")); return json(await monthlyData(db, month)); }
  catch (error) { return apiFailure(error); }
}

export async function POST(request: Request) {
  try { const { db, user } = await authorize(request); const { month } = await readInput(request, createPeriodSchema); await createPeriod(db, month, user.userId); return json(await monthlyData(db, month), 201); }
  catch (error) { return apiFailure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, periodActionSchema);
    await getPeriod(db, input.month, input.periodVersion, input.action === "lock" ? "open" : "locked");
    if (input.action === "lock") {
      const data = await monthlyData(db, input.month);
      const rows = data.rows.filter((row) => row.included);
      if (!rows.length) throw new ApiError(400, "Boş dönem kilitlenemez. Önce personel ekleyin.");
      const missing = rows.filter((row) => row.totalKurus === null);
      if (missing.length) throw new ApiError(400, `${missing.length} personelin maaş veya mesai ücreti eksik. Önce ücretleri tamamlayın.`);
    }
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: input.action === "lock" ? "period_locked" : "period_unlocked", detail: {}, expectedStatus: input.action === "lock" ? "open" : "locked", nextStatus: input.action === "lock" ? "locked" : "open" }, () => []);
    return json(await monthlyData(db, input.month));
  } catch (error) { return apiFailure(error); }
}
