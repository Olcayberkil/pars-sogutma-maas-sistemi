import { z } from 'zod';
import { authorize, json, apiFailure, ApiError } from '@/lib/personnel-server';
import { monthSchema, periodVersionSchema, fieldDayAmountSchema, validateFieldDayAmount, readInput, getPeriod, mutatePeriod, mutationGuard, monthlyData } from '@/lib/monthly-server';
import { isDate } from '@/lib/monthly-payroll';
import { BULK_OVERTIME_LIMIT, bulkOvertimeItem } from '@/lib/bulk-overtime';
import type { RawOvertimeEntry } from '@/lib/monthly-types';

const schema = z.object({
  id: z.string().uuid(), month: monthSchema, periodVersion: periodVersionSchema,
  rowIds: z.array(z.string().min(1).max(100)).min(1, 'En az bir personel seçin.').max(BULK_OVERTIME_LIMIT)
    .refine(ids => new Set(ids).size === ids.length, 'Aynı personel birden fazla kez seçilemez.'),
  workDate: z.string().refine(isDate, 'Geçerli bir tarih girin.'),
  kind: z.enum(['internal', 'field']), minutes: z.number().int().min(0).max(1440),
  note: z.string().trim().max(1000), fieldDayAmountKurus: fieldDayAmountSchema,
}).strict();
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { db, user } = await authorize(request);
    const input = await readInput(request, schema);
    validateFieldDayAmount(input.kind, input.fieldDayAmountKurus);
    if (input.kind === 'internal' && input.minutes === 0) throw new ApiError(400, "Şirket içi mesai süresi 0'dan büyük ve en fazla 24 saat olmalı.");
    if (input.kind === 'field' && input.minutes !== 0) throw new ApiError(400, 'Saha mesaisi saatle hesaplanmaz; her tarih bir gündür.');

    // A stable request ID gives every selected person a stable entry ID. A lost
    // response can be retried without repeating wages, audits or version bumps.
    const previous = await db.prepare(`SELECT id, row_id AS rowId, month, work_date AS workDate, kind, minutes, field_day_amount_kurus AS fieldDayAmountKurus, note, version, voided_at AS voidedAt FROM overtime_entries WHERE id LIKE ?`).bind(`${input.id}:%`).all<RawOvertimeEntry>();
    if (previous.results.length) {
      const selected = new Set(input.rowIds);
      const same = previous.results.length === selected.size && previous.results.every(e => selected.has(e.rowId) && e.month === input.month && e.workDate === input.workDate && e.kind === input.kind && e.minutes === input.minutes && e.note === input.note && (e.fieldDayAmountKurus ?? null) === (input.fieldDayAmountKurus ?? null) && e.version === 1 && !e.voidedAt);
      if (!same) throw new ApiError(409, 'Bu toplu işlemin kayıtları farklı veya sonradan değişmiş. Listeyi yenileyip mevcut kayıtları kontrol edin.');
      return json(await monthlyData(db, input.month));
    }

    await getPeriod(db, input.month, input.periodVersion);
    const data = await monthlyData(db, input.month);
    if (data.period?.version !== input.periodVersion) throw new ApiError(409, 'Bu ayın kayıtları değişti. Pencereyi kapatıp listeyi yenileyin.');
    for (const rowId of input.rowIds) {
      const row = data.rows.find(r => r.id === rowId);
      if (!row) throw new ApiError(400, 'Seçilen personellerden biri bu ayın maaş listesinde bulunamadı.');
      const item = bulkOvertimeItem(data, row, input);
      if (item.issue) throw new ApiError(409, `${row.employeeName}: ${item.issue} Toplu kayıt oluşturulmadı.`);
    }

    await mutatePeriod(db, { month: input.month, version: input.periodVersion, actorId: user.userId, action: 'overtime_bulk_created', detail: input, activeEmployeeIds: data.rows.filter(row => input.rowIds.includes(row.id)).map(row => row.employeeId) }, (key, now) => [
      // One insert plus the existing period guard and audit is one D1 batch.
      // A uniqueness failure rolls the entire operation back, including its lock.
      db.prepare(`INSERT INTO overtime_entries (id, row_id, month, work_date, kind, minutes, field_day_amount_kurus, note, version, created_at, updated_at)
        SELECT ? || ':' || r.id, r.id, r.month, ?, ?, ?, ?, ?, 1, ?, ? FROM payroll_rows r
        WHERE r.month = ? AND r.included = 1 AND r.id IN (SELECT value FROM json_each(?)) AND ${mutationGuard}`)
        .bind(input.id, input.workDate, input.kind, input.minutes, input.fieldDayAmountKurus ?? null, input.note, now, now, input.month, JSON.stringify(input.rowIds), input.month, key),
    ]);
    return json(await monthlyData(db, input.month), 201);
  } catch (error) { return apiFailure(error); }
}
