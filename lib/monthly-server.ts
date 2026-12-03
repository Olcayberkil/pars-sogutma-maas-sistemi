import { z } from "zod";
import { overtimeDateIssue } from "./bulk-overtime";
import { ApiError, employeeQuery, mapEmployee } from "./personnel-server";
import { LEGACY_FIELD_DAY_RATE_KURUS, MAX_MONEY_KURUS, todayIstanbul } from "./payroll";
import { calculateMonthly, isMonth, isDate } from "./monthly-payroll";
import type { MonthlyData, PayrollPeriod, RawPayrollRow, RawOvertimeEntry, SettlementEntry, RawAbsenceEntry } from "./monthly-types";

export const monthSchema = z.string().refine(isMonth, "Geçerli bir ay seçin.");
export const periodVersionSchema = z.number().int().positive();
export const optionalWageSchema = z.number().int().min(0).max(MAX_MONEY_KURUS).nullable();
export const optionalRateSchema = z.number().int().positive().max(MAX_MONEY_KURUS).nullable();
export const fieldDayAmountSchema = z.number().int().positive('Saha mesaisi tutarı sıfırdan büyük olmalı.').max(MAX_MONEY_KURUS).nullable().optional();

export function validateFieldDayAmount(kind: 'internal' | 'field', amount: number | null | undefined) {
  if (kind === 'field' && amount == null) throw new ApiError(400, 'Bu saha mesaisi için o günün ücretini girin.');
  if (kind === 'internal' && amount != null) throw new ApiError(400, 'Şirket içi mesaiye günlük saha tutarı girilemez.');
}

export async function readInput<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > 24_000) throw new ApiError(413, "Gönderilen kayıt çok büyük.");
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new ApiError(400, "Kayıt bilgileri okunamadı."); }
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiError(400, result.error.issues[0].message);
  return result.data;
}

export function parseMonth(value: unknown): string {
  const parsed = monthSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "Geçerli bir ay seçin.");
  return parsed.data;
}

const periodSelect = "SELECT month, status, version, created_at AS createdAt, updated_at AS updatedAt, locked_at AS lockedAt FROM payroll_periods WHERE month = ?";
export const rowSelect = `SELECT id, month, employee_id AS employeeId, employee_name AS employeeName, department, hire_date AS hireDate, monthly_net_kurus AS monthlyNetKurus, internal_rate_kurus AS internalRateKurus, internal_rate_mode AS internalRateMode, internal_multiplier_bps AS internalMultiplierBps, monthly_hours AS monthlyHours, field_day_rate_kurus AS fieldDayRateKurus, bonus_kurus AS bonusKurus, included, notes FROM payroll_rows`;
export const entrySelect = `SELECT o.id, o.row_id AS rowId, o.month, o.work_date AS workDate, o.kind, o.minutes, o.field_day_amount_kurus AS fieldDayAmountKurus, o.note, o.version, o.voided_at AS voidedAt, o.void_reason AS voidReason, o.created_at AS createdAt, o.updated_at AS updatedAt, r.employee_name AS employeeName, r.employee_id AS employeeId FROM overtime_entries o JOIN payroll_rows r ON r.id = o.row_id`;
export const settlementSelect = `SELECT s.id, s.month, s.row_id AS rowId, s.kind, s.amount_kurus AS amountKurus, s.paid_date AS paidDate, s.method, s.reference, s.note, s.version, s.voided_at AS voidedAt, s.void_reason AS voidReason, s.created_at AS createdAt, s.updated_at AS updatedAt, r.employee_name AS employeeName, r.employee_id AS employeeId FROM settlement_entries s JOIN payroll_rows r ON r.id = s.row_id`;
export const absenceSelect = `SELECT a.id, a.row_id AS rowId, a.month, a.absence_date AS absenceDate, a.kind, a.day_units AS dayUnits, a.note, a.version, a.voided_at AS voidedAt, a.void_reason AS voidReason, a.created_at AS createdAt, a.updated_at AS updatedAt, r.employee_name AS employeeName, r.employee_id AS employeeId FROM absence_entries a JOIN payroll_rows r ON r.id = a.row_id`;

export async function monthlyData(db: D1Database, month: string): Promise<MonthlyData> {
  // A single read batch gives the UI one coherent version of the month.
  const results = await db.batch([
    db.prepare(periodSelect).bind(month),
    db.prepare(`${rowSelect} WHERE month = ? ORDER BY employee_name COLLATE NOCASE`).bind(month),
    db.prepare(`${entrySelect} WHERE o.month = ? ORDER BY o.work_date DESC, o.created_at DESC, o.id`).bind(month),
    db.prepare(`${employeeQuery} WHERE substr(e.hire_date, 1, 7) <= ? ORDER BY e.active DESC, e.full_name COLLATE NOCASE`).bind(month, month),
    db.prepare("SELECT month FROM payroll_periods ORDER BY month DESC"),
    db.prepare(`${settlementSelect} WHERE s.month = ? ORDER BY s.paid_date DESC, s.created_at DESC, s.id`).bind(month),
    db.prepare(`${absenceSelect} WHERE a.month = ? ORDER BY a.absence_date DESC, a.created_at DESC, a.id`).bind(month),
  ]);
  const rawRows = (results[1].results as Record<string, unknown>[]).map((row) => ({ ...row, included: Boolean(row.included) })) as RawPayrollRow[];
  const transactions = results[5].results as SettlementEntry[];
  const calculated = calculateMonthly(rawRows, results[2].results as RawOvertimeEntry[], transactions, results[6].results as RawAbsenceEntry[]);
  return {
    month, period: (results[0].results[0] as PayrollPeriod | undefined) || null,
    ...calculated,
    transactions,
    eligibleEmployees: (results[3].results as Record<string, unknown>[]).map((raw) => { const employee = mapEmployee(raw); return { id: employee.id, fullName: employee.fullName, department: employee.department, hireDate: employee.hireDate, active: employee.active, monthlyNetKurus: employee.monthlyNetKurus, internalRateKurus: employee.internalRateKurus, internalRateMode: employee.internalRateMode, internalMultiplierBps: employee.internalMultiplierBps, monthlyHours: employee.monthlyHours, effectiveMonth: employee.effectiveMonth }; }),
    months: (results[4].results as { month: string }[]).map((row) => row.month),
  };
}

export async function getPeriod(db: D1Database, month: string, version?: number, expectedStatus = "open") {
  const period = await db.prepare(periodSelect).bind(month).first<PayrollPeriod>();
  if (!period) throw new ApiError(404, "Önce bu ayın maaş dönemini oluşturun.");
  if (expectedStatus !== "any" && period.status !== expectedStatus) throw new ApiError(409, expectedStatus === "open" ? "Bu dönem kilitli. Düzenlemek için önce dönemi açın." : "Bu dönem zaten düzenlemeye açık.");
  if (version !== undefined && period.version !== version) throw new ApiError(409, "Bu ayın kayıtları değişti. Pencereyi kapatıp listeyi yenileyin.");
  return period;
}

export async function getRow(db: D1Database, id: string) {
  const row = await db.prepare(`${rowSelect} WHERE id = ?`).bind(id).first<RawPayrollRow>();
  if (!row) throw new ApiError(404, "Aylık personel kaydı bulunamadı.");
  return { ...row, included: Boolean(row.included) };
}

export async function getEntry(db: D1Database, id: string) {
  const entry = await db.prepare(`${entrySelect} WHERE o.id = ?`).bind(id).first<RawOvertimeEntry>();
  if (!entry) throw new ApiError(404, "Mesai kaydı bulunamadı.");
  return entry;
}

export const mutationGuard = "EXISTS (SELECT 1 FROM payroll_periods WHERE month = ? AND mutation_key = ?)";

export async function mutatePeriod(db: D1Database, options: { month: string; version: number; actorId: string; action: string; detail: unknown; expectedStatus?: string; nextStatus?: string; activeEmployeeIds?: string[] }, statements: (key: string, now: string) => D1PreparedStatement[]) {
  const key = crypto.randomUUID(), now = new Date().toISOString();
  const expectedStatus = options.expectedStatus || "open";
  const nextStatus = options.nextStatus || expectedStatus;
  // Recheck availability atomically with the financial write, including a
  // deactivation that happened after the route's preflight validation.
  const activeGuard = options.activeEmployeeIds ? " AND NOT EXISTS (SELECT 1 FROM json_each(?) selected LEFT JOIN employees e ON e.id = selected.value WHERE COALESCE(e.active, 0) <> 1)" : "";
  const guard = db.prepare("UPDATE payroll_periods SET version = version + 1, mutation_key = ?, updated_at = ?, status = ?, locked_at = CASE WHEN status = ? THEN locked_at WHEN ? = 'locked' THEN ? ELSE NULL END WHERE month = ? AND version = ? AND status = ?" + activeGuard).bind(key, now, nextStatus, nextStatus, nextStatus, now, options.month, options.version, expectedStatus, ...(options.activeEmployeeIds ? [JSON.stringify(options.activeEmployeeIds)] : []));
  const audit = db.prepare(`INSERT INTO payroll_audit (id, month, action, detail, actor_id, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${mutationGuard}`).bind(crypto.randomUUID(), options.month, options.action, JSON.stringify(options.detail), options.actorId, now, options.month, key);
  try {
    const results = await db.batch([guard, ...statements(key, now), audit]);
    if (!results[0].meta.changes) throw new ApiError(409, options.activeEmployeeIds ? "Dönem veya personelin aktiflik durumu değişti. Pencereyi kapatıp listeyi yenileyin." : "Dönem değişti veya kilitlendi. Pencereyi kapatıp listeyi yenileyin.");
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) throw new ApiError(409, "Bu tarih veya kayıt için mevcut bir kayıt var. Listeyi yenileyip mevcut kaydı kontrol edin.");
    throw error;
  }
}

export async function applicableEmployee(db: D1Database, employeeId: string, month: string) {
  const row = await db.prepare(`${employeeQuery} WHERE e.id = ? AND substr(e.hire_date, 1, 7) <= ?`).bind(month, employeeId, month).first<Record<string, unknown>>();
  if (!row) throw new ApiError(400, "Personel bulunamadı veya seçili ayda henüz işe başlamamış.");
  return mapEmployee(row);
}

export async function ensureActiveEmployee(db: D1Database, employeeId: string) {
  const employee = await db.prepare("SELECT active FROM employees WHERE id = ?").bind(employeeId).first<{ active: number }>();
  if (!employee || !employee.active) throw new ApiError(409, "Pasif personele mesai, izin veya devamsızlık kaydedilemez. Önce personeli aktif hale getirin.");
}

export function ensureWorkDate(workDate: string, row: RawPayrollRow) {
  const issue = overtimeDateIssue(workDate, row);
  if (issue) throw new ApiError(400, issue);
}

export async function ensureNoAbsence(db: D1Database, rowId: string, workDate: string) {
  if (await db.prepare("SELECT id FROM absence_entries WHERE row_id = ? AND absence_date = ? AND day_units = 2 AND voided_at IS NULL LIMIT 1").bind(rowId, workDate).first()) throw new ApiError(409, "Bu tarihte tam gün izin veya devamsızlık kaydı var. Mesai girmek için önce bu kaydı düzeltin.");
}

export function ensureAbsenceDate(date: string, row: RawPayrollRow) {
  if (!isDate(date) || date.slice(0,7) !== row.month) throw new ApiError(400, "Devamsızlık tarihi seçilen ayın içinde olmalı.");
  if (date < row.hireDate) throw new ApiError(400, "İşe giriş tarihinden önce devamsızlık kaydedilemez.");
  if (date > todayIstanbul()) throw new ApiError(400, "Gelecek tarihe gerçekleşmiş devamsızlık kaydedilemez.");
  if (!row.included) throw new ApiError(400, "Önce personeli bu ayın maaş listesine dahil edin.");
}

export async function ensureNoOvertime(db: D1Database, rowId: string, date: string, dayUnits = 2) {
  if (dayUnits === 1) return;
  if (await db.prepare("SELECT id FROM overtime_entries WHERE row_id = ? AND work_date = ? AND voided_at IS NULL LIMIT 1").bind(rowId,date).first()) throw new ApiError(409, "Bu tarihte şirket içi veya saha mesaisi var. Tam gün izin veya devamsızlık girmek için önce mesai kaydını kontrol edin.");
}

export const createPeriodSchema = z.object({ month: monthSchema }).strict();
export const periodActionSchema = z.object({ month: monthSchema, periodVersion: periodVersionSchema, action: z.enum(["lock", "unlock"]) }).strict();

export async function createPeriod(db: D1Database, month: string, actorId: string) {
  if (await db.prepare("SELECT month FROM payroll_periods WHERE month = ?").bind(month).first()) throw new ApiError(409, "Bu ayın dönemi zaten var. Listeyi yenileyin.");
  const now = new Date().toISOString(), key = crypto.randomUUID();
  try {
    await db.batch([
      db.prepare("INSERT INTO payroll_periods (month, status, version, mutation_key, created_at, updated_at) VALUES (?, 'open', 1, ?, ?, ?)").bind(month, key, now, now),
      db.prepare(`INSERT INTO payroll_rows (id, month, employee_id, employee_name, department, hire_date, monthly_net_kurus, internal_rate_kurus, internal_rate_mode, internal_multiplier_bps, monthly_hours, field_day_rate_kurus, bonus_kurus, included, notes, created_at, updated_at)
       SELECT ? || ':' || e.id, ?, e.id, e.full_name, e.department, e.hire_date, w.monthly_net_kurus, w.internal_rate_kurus, COALESCE(w.internal_rate_mode, 'fixed'), w.internal_multiplier_bps, 225, ?, 0, 1, '', ?, ? FROM employees e
       LEFT JOIN wage_terms w ON w.sequence = (SELECT sequence FROM wage_terms WHERE employee_id = e.id AND effective_month <= ? ORDER BY effective_month DESC, sequence DESC LIMIT 1)
       WHERE e.active = 1 AND substr(e.hire_date, 1, 7) <= ? AND ${mutationGuard}`).bind(month, month, LEGACY_FIELD_DAY_RATE_KURUS, now, now, month, month, month, key),
      db.prepare("INSERT INTO payroll_audit (id, month, action, detail, actor_id, created_at) VALUES (?, ?, 'period_created', '{}', ?, ?)").bind(crypto.randomUUID(), month, actorId, now),
    ]);
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) throw new ApiError(409, "Bu ayın dönemi başka bir oturumda oluşturuldu. Listeyi yenileyin.");
    throw error;
  }
}
