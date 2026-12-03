import { authorize, parseEmployee, findEmployee, json, apiFailure, ApiError, wageValues, mapWage } from "@/lib/personnel-server";
import { currentMonth } from "@/lib/payroll";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user } = await authorize(request);
    const { id } = await context.params;
    const data = await parseEmployee(request);
    if (data.id !== id || !data.version) throw new ApiError(400, "Personel kimliği veya kayıt sürümü geçersiz.");
    const before = await findEmployee(db, id);
    const wage = wageValues(data,before);
    if (before.version !== data.version) throw new ApiError(409, "Bu kayıt başka bir oturumda değişti. Listeyi yenileyip tekrar açın.");
    const now = new Date().toISOString();
    const mutationKey = crypto.randomUUID();
    const statements = [db.prepare("UPDATE employees SET full_name = ?, department = ?, hire_date = ?, active = ?, phone = ?, iban = ?, notes = ?, version = version + 1, mutation_key = ?, updated_at = ? WHERE id = ? AND version = ?").bind(data.fullName, data.department, data.hireDate, Number(data.active), data.phone, data.iban, data.notes, mutationKey, now, id, data.version)];
    if (before.monthlyNetKurus !== wage.monthlyNetKurus || (before.internalRateMode === 'fixed' ? before.internalRateKurus : null) !== wage.internalRateKurus || before.internalRateMode !== wage.internalRateMode || before.internalMultiplierBps !== wage.internalMultiplierBps || before.monthlyHours !== wage.monthlyHours) {
      statements.push(db.prepare("INSERT INTO wage_terms (employee_id, effective_month, monthly_net_kurus, internal_rate_kurus, internal_rate_mode, internal_multiplier_bps, monthly_hours, created_at, actor_id) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM employees WHERE id = ? AND mutation_key = ?)").bind(id, currentMonth(), wage.monthlyNetKurus, wage.internalRateKurus, wage.internalRateMode, wage.internalMultiplierBps, wage.monthlyHours, now, user.userId, id, mutationKey));
    }
    const kind = before.active !== data.active ? data.active ? "activated" : "deactivated" : "updated";
    statements.push(db.prepare("INSERT INTO audit_events (id, employee_id, kind, actor_id, created_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM employees WHERE id = ? AND mutation_key = ?)").bind(crypto.randomUUID(), id, kind, user.userId, now, id, mutationKey));
    const results = await db.batch(statements);
    if (!results[0].meta.changes) throw new ApiError(409, "Kayıt değişti. Listeyi yenileyip tekrar deneyin.");
    return json({ employee: await findEmployee(db, id) });
  } catch (error) { return apiFailure(error); }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db } = await authorize(request);
    const { id } = await context.params;
    const employee = await findEmployee(db, id);
    const history = await db.prepare("SELECT sequence, effective_month AS effectiveMonth, monthly_net_kurus AS monthlyNetKurus, internal_rate_kurus AS internalRateKurus, internal_rate_mode AS internalRateMode, internal_multiplier_bps AS internalMultiplierBps, monthly_hours AS monthlyHours, created_at AS createdAt FROM wage_terms WHERE employee_id = ? ORDER BY effective_month DESC, sequence DESC").bind(id).all<Record<string,unknown>>();
    return json({ employee, history: history.results.map(mapWage) });
  } catch (error) { return apiFailure(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { db } = await authorize(request);
    const { id } = await context.params;
    await findEmployee(db, id);
    const used = await db.prepare("SELECT COUNT(*) AS count FROM payroll_rows WHERE employee_id = ?").bind(id).first<{ count: number }>();
    if (Number(used?.count ?? 0) > 0) {
      throw new ApiError(409, "Bu personelin maaş, mesai, izin veya ödeme geçmişi bulunduğu için silinemez. Bunun yerine personeli pasife alın.");
    }
    const results = await db.batch([
      db.prepare("DELETE FROM wage_terms WHERE employee_id = ? AND NOT EXISTS (SELECT 1 FROM payroll_rows WHERE employee_id = ?)").bind(id, id),
      db.prepare("DELETE FROM audit_events WHERE employee_id = ? AND NOT EXISTS (SELECT 1 FROM payroll_rows WHERE employee_id = ?)").bind(id, id),
      db.prepare("DELETE FROM employees WHERE id = ? AND NOT EXISTS (SELECT 1 FROM payroll_rows WHERE employee_id = ?)").bind(id, id),
    ]);
    if (!results[2].meta.changes) {
      throw new ApiError(409, "Bu personelin maaş, mesai, izin veya ödeme geçmişi bulunduğu için silinemez. Bunun yerine personeli pasife alın.");
    }
    return json({ deleted: true, id });
  } catch (error) { return apiFailure(error); }
}
