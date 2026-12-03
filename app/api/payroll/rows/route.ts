import { z } from "zod";
import { authorize, json, apiFailure, ApiError } from "@/lib/personnel-server";
import { monthSchema, periodVersionSchema, readInput, getPeriod, applicableEmployee, mutatePeriod, mutationGuard, monthlyData } from "@/lib/monthly-server";
import { LEGACY_FIELD_DAY_RATE_KURUS } from "@/lib/payroll";
import { unlistedActiveEmployees } from "@/lib/personnel-availability";

const base = { month: monthSchema, periodVersion: periodVersionSchema };
const schema = z.union([
  z.object({ ...base, employeeId: z.string().uuid() }).strict(),
  z.object({ ...base, action: z.literal('sync-active') }).strict(),
]);
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, schema);
    await getPeriod(db, input.month, input.periodVersion);
    if ('action' in input) {
      const data = await monthlyData(db, input.month);
      const missing = unlistedActiveEmployees(data);
      if (!missing.length) return json(data);
      const employeeIds = missing.map(employee => employee.id);
      await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: 'active_employees_added', detail: { employeeIds }, activeEmployeeIds: employeeIds }, (key, now) => [
        db.prepare(`INSERT INTO payroll_rows (id, month, employee_id, employee_name, department, hire_date, monthly_net_kurus, internal_rate_kurus, internal_rate_mode, internal_multiplier_bps, monthly_hours, field_day_rate_kurus, bonus_kurus, included, notes, created_at, updated_at)
          SELECT ? || ':' || e.id, ?, e.id, e.full_name, e.department, e.hire_date, w.monthly_net_kurus, w.internal_rate_kurus, COALESCE(w.internal_rate_mode, 'fixed'), w.internal_multiplier_bps, 225, ?, 0, 1, '', ?, ? FROM employees e
          LEFT JOIN wage_terms w ON w.sequence = (SELECT sequence FROM wage_terms WHERE employee_id = e.id AND effective_month <= ? ORDER BY effective_month DESC, sequence DESC LIMIT 1)
          WHERE e.active = 1 AND substr(e.hire_date, 1, 7) <= ? AND e.id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM payroll_rows r WHERE r.month = ? AND r.employee_id = e.id) AND ${mutationGuard}`)
          .bind(input.month, input.month, LEGACY_FIELD_DAY_RATE_KURUS, now, now, input.month, input.month, JSON.stringify(employeeIds), input.month, input.month, key),
      ]);
      return json(await monthlyData(db, input.month));
    }
    const employee = await applicableEmployee(db, input.employeeId, input.month);
    if (await db.prepare("SELECT id FROM payroll_rows WHERE month = ? AND employee_id = ?").bind(input.month, employee.id).first()) throw new ApiError(409, "Bu personel dönemde zaten var. Dönem dışındaysa aylık kaydından yeniden dahil edin.");
    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: "row_added", detail: { employeeId: employee.id } }, (key, now) => [
      db.prepare(`INSERT INTO payroll_rows (id, month, employee_id, employee_name, department, hire_date, monthly_net_kurus, internal_rate_kurus, internal_rate_mode, internal_multiplier_bps, monthly_hours, field_day_rate_kurus, bonus_kurus, included, notes, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, '', ?, ? WHERE ${mutationGuard}`).bind(`${input.month}:${employee.id}`, input.month, employee.id, employee.fullName, employee.department, employee.hireDate, employee.monthlyNetKurus, employee.internalRateMode === 'fixed' ? employee.internalRateKurus : null, employee.internalRateMode, employee.internalMultiplierBps, employee.monthlyHours, LEGACY_FIELD_DAY_RATE_KURUS, now, now, input.month, key),
    ]);
    return json(await monthlyData(db, input.month), 201);
  } catch (error) { return apiFailure(error); }
}
