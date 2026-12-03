import { z } from 'zod';
import { authorize, json, apiFailure, ApiError } from '@/lib/personnel-server';
import { monthSchema, periodVersionSchema, readInput, getPeriod, getRow, ensureActiveEmployee, ensureAbsenceDate, ensureNoOvertime, mutatePeriod, mutationGuard, monthlyData, absenceSelect } from '@/lib/monthly-server';
import { isDate } from '@/lib/monthly-payroll';
import { LEAVE_KINDS, normalizeLeave } from '@/lib/leave-records';
import type { RawAbsenceEntry } from '@/lib/monthly-types';

const base = {month:monthSchema,periodVersion:periodVersionSchema,entryVersion:z.number().int().positive()};
const schema = z.discriminatedUnion('action',[
  z.object({...base,action:z.literal('update'),absenceDate:z.string().refine(isDate,'Geçerli bir tarih girin.'),note:z.string().trim().max(1000),kind:z.enum(LEAVE_KINDS).optional(),dayUnits:z.union([z.literal(1),z.literal(2)]).optional()}).strict(),
  z.object({...base,action:z.literal('void'),reason:z.string().trim().min(3,'İptal nedenini en az 3 karakterle belirtin.').max(500)}).strict(),
]);
export const dynamic = 'force-dynamic';
export async function PATCH(request:Request,context:{params:Promise<{id:string}>}) {
  try {
    const {db,user} = await authorize(request);
    const input = await readInput(request,schema); const {id} = await context.params;
    await getPeriod(db,input.month,input.periodVersion);
    const before = await db.prepare(`${absenceSelect} WHERE a.id = ?`).bind(id).first<RawAbsenceEntry>();
    if (!before) throw new ApiError(404,'Devamsızlık kaydı bulunamadı.');
    if (before.month !== input.month) throw new ApiError(400,'Devamsızlık kaydı seçilen aya ait değil.');
    if (before.voidedAt) throw new ApiError(409,'Bu devamsızlık zaten iptal edilmiş. Gerekirse yeni kayıt oluşturun.');
    if (before.version !== input.entryVersion) throw new ApiError(409,'Devamsızlık kaydı değişti. Listeyi yenileyin.');
    const leave = normalizeLeave(input.action === 'update' ? {kind:input.kind ?? before.kind,dayUnits:input.dayUnits ?? before.dayUnits} : before);
    const row = await getRow(db,before.rowId);
    if (input.action === 'update') { await ensureActiveEmployee(db,row.employeeId); ensureAbsenceDate(input.absenceDate,row); await ensureNoOvertime(db,row.id,input.absenceDate,leave.dayUnits); }
    await mutatePeriod(db,{month:input.month,version:input.periodVersion,actorId:user.userId,action:input.action === 'void' ? 'absence_voided' : 'absence_updated',detail:{before,input:{...input,...leave}},activeEmployeeIds:input.action === 'update' ? [row.employeeId] : undefined},(key,now)=>[input.action === 'void'
      ? db.prepare(`UPDATE absence_entries SET voided_at = ?, void_reason = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(now,input.reason,now,id,input.entryVersion,input.month,key)
      : db.prepare(`UPDATE absence_entries SET absence_date = ?, kind = ?, day_units = ?, note = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ? AND ${mutationGuard}`).bind(input.absenceDate,leave.kind,leave.dayUnits,input.note,now,id,input.entryVersion,input.month,key),
    ]);
    return json(await monthlyData(db,input.month));
  } catch (error) { return apiFailure(error); }
}
