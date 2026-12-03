import { authorize, parseEmployee, employeeQuery, mapEmployee, findEmployee, json, apiFailure, ApiError, wageValues } from "@/lib/personnel-server";
import { currentMonth } from "@/lib/payroll";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { db } = await authorize(request);
    const rows = await db.prepare(`${employeeQuery} ORDER BY e.active DESC, e.full_name COLLATE NOCASE`).bind(currentMonth()).all<Record<string, unknown>>();
    return json({ employees: rows.results.map(mapEmployee), month: currentMonth() });
  } catch (error) { return apiFailure(error); }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const data = await parseEmployee(request);
    const wage = wageValues(data);
    const existing = await db.prepare("SELECT id FROM employees WHERE id = ?").bind(data.id).first();
    if (existing) throw new ApiError(409, "Bu kayıt zaten oluşturulmuş. Listeyi yenileyin.");
    const now = new Date().toISOString();
    const mutationKey = crypto.randomUUID();
    await db.batch([
      db.prepare("INSERT INTO employees (id, full_name, department, hire_date, active, phone, iban, notes, version, mutation_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)").bind(data.id, data.fullName, data.department, data.hireDate, Number(data.active), data.phone, data.iban, data.notes, mutationKey, now, now),
      db.prepare("INSERT INTO wage_terms (employee_id, effective_month, monthly_net_kurus, internal_rate_kurus, internal_rate_mode, internal_multiplier_bps, monthly_hours, created_at, actor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(data.id, currentMonth(), wage.monthlyNetKurus, wage.internalRateKurus, wage.internalRateMode, wage.internalMultiplierBps, wage.monthlyHours, now, user.userId),
      db.prepare("INSERT INTO audit_events (id, employee_id, kind, actor_id, created_at) VALUES (?, ?, 'created', ?, ?)").bind(crypto.randomUUID(), data.id, user.userId, now),
    ]);
    return json({ employee: await findEmployee(db, data.id) }, 201);
  } catch (error) { return apiFailure(error); }
}
