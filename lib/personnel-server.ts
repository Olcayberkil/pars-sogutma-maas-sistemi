import { env } from "@/lib/local-env";
import { getLocalUser } from "@/app/local-auth";
import { isSameOrigin } from './local-origin';
import { currentMonth, MAX_MONEY_KURUS } from "./payroll";
import { z } from "zod";
import type { Employee } from "./personnel-types";
import { MONTHLY_BASE_HOURS, MULTIPLIER_SCALE, normalizedRate, effectiveInternalRate, type RateConfig, type WageConfig } from './internal-rate';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function authorize(request?: Request) {
  const user = await getLocalUser();
  if (!user) throw new ApiError(401, "Kayıtlarınıza erişmek için giriş yapın.");
  if (request && !["GET", "HEAD"].includes(request.method)) {
    if (!isSameOrigin(request)) {
      throw new ApiError(403, "İşleme izin verilmedi.");
    }
  }
  const db = env.DB;
  if (!db) throw new ApiError(503, "Kayıt hizmetine şu anda ulaşılamıyor.");
  // Authenticated active user from app_users (multi-user full access).
  return { db, user };
}

export const rateInputFields = {
  internalRateMode: z.enum(['fixed','multiplier']).optional(),
  internalMultiplierBps: z.number().int().min(1, 'Mesai katsayısı sıfırdan büyük olmalı.').max(100 * MULTIPLIER_SCALE).nullable().optional(),
  monthlyHours: z.number().int().refine(value => value === MONTHLY_BASE_HOURS, 'Aylık esas saat 225 olarak sabittir.').optional(),
};

export const employeeInput = z.object({
  id: z.string().uuid(),
  fullName: z.string().trim().min(2, "Ad soyad en az 2 karakter olmalı.").max(120),
  department: z.string().trim().max(80),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s, "Geçerli bir işe giriş tarihi girin."),
  active: z.boolean(),
  phone: z.string().trim().max(40).optional().default(""),
  iban: z.string().trim().max(40).optional().default(""),
  notes: z.string().trim().max(2000),
  monthlyNetKurus: z.number().int().min(1, "Maaş sıfırdan büyük olmalı; bilinmiyorsa boş bırakın.").max(MAX_MONEY_KURUS).nullable(),
  internalRateKurus: z.number().int().min(1, "Saat ücreti sıfırdan büyük olmalı; bilinmiyorsa boş bırakın.").max(MAX_MONEY_KURUS).nullable(),
  ...rateInputFields,
  version: z.number().int().min(1).optional(),
}).strict();

export function wageValues(input: WageConfig, fallback?: RateConfig) {
  const rate = normalizedRate({
    internalRateMode: input.internalRateMode ?? fallback?.internalRateMode ?? 'fixed',
    internalMultiplierBps: input.internalMultiplierBps === undefined ? fallback?.internalMultiplierBps ?? null : input.internalMultiplierBps,
    monthlyHours: MONTHLY_BASE_HOURS,
  });
  return { ...rate, monthlyNetKurus: input.monthlyNetKurus, internalRateKurus: rate.internalRateMode === 'fixed' ? input.internalRateKurus : null };
}

export async function parseEmployee(request: Request) {
  const text = await request.text();
  if (text.length > 24_000) throw new ApiError(413, "Gönderilen kayıt çok büyük.");
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new ApiError(400, "Kayıt bilgileri okunamadı."); }
  const parsed = employeeInput.safeParse(body);
  if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
  return parsed.data;
}

export const employeeQuery = `SELECT e.id, e.full_name AS fullName, e.department,
 e.hire_date AS hireDate, e.active, COALESCE(e.phone, '') AS phone, COALESCE(e.iban, '') AS iban, e.notes, e.version,
 e.created_at AS createdAt, e.updated_at AS updatedAt,
 w.monthly_net_kurus AS monthlyNetKurus, w.internal_rate_kurus AS internalRateKurus,
 COALESCE(w.internal_rate_mode, 'fixed') AS internalRateMode, w.internal_multiplier_bps AS internalMultiplierBps, COALESCE(w.monthly_hours, 225) AS monthlyHours,
 w.effective_month AS effectiveMonth
 FROM employees e LEFT JOIN wage_terms w ON w.sequence = (
 SELECT sequence FROM wage_terms WHERE employee_id = e.id AND effective_month <= ?
 ORDER BY effective_month DESC, sequence DESC LIMIT 1)`;

export function mapEmployee(row: Record<string, unknown>): Employee {
  return { ...mapWage(row), active: Boolean(row.active) } as Employee;
}

export function mapWage(row: Record<string, unknown>) {
  const wage = row as unknown as WageConfig;
  return { ...row, ...normalizedRate(wage), internalRateKurus: effectiveInternalRate(wage) };
}

export async function findEmployee(db: D1Database, id: string) {
  const row = await db.prepare(`${employeeQuery} WHERE e.id = ?`).bind(currentMonth(), id).first<Record<string, unknown>>();
  if (!row) throw new ApiError(404, "Personel kaydı bulunamadı.");
  return mapEmployee(row);
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" } });
}

export function apiFailure(error: unknown) {
  if (error instanceof ApiError) return json({ error: error.message }, error.status);
  console.error("Personnel request failed", error instanceof Error ? error.name : "UnknownError");
  return json({ error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." }, 500);
}
