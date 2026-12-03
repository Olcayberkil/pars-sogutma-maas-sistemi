import { z } from 'zod';
import { authorize, json, apiFailure, ApiError } from '@/lib/personnel-server';
import { monthSchema, periodVersionSchema, readInput, getPeriod, getRow, ensureActiveEmployee, ensureAbsenceDate, ensureNoOvertime, mutatePeriod, mutationGuard, monthlyData } from '@/lib/monthly-server';
import { isDate } from '@/lib/monthly-payroll';
import { LEAVE_KINDS, normalizeLeave } from '@/lib/leave-records';

const schema = z.object({ id:z.string().uuid(), month:monthSchema, periodVersion:periodVersionSchema, rowId:z.string().min(1).max(100), absenceDate:z.string().refine(isDate,'Geçerli bir tarih girin.'), note:z.string().trim().max(1000), kind:z.enum(LEAVE_KINDS).optional(), dayUnits:z.union([z.literal(1),z.literal(2)]).optional() }).strict();
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const {db,user} = await authorize(request);
    const input = await readInput(request,schema);
    await getPeriod(db,input.month,input.periodVersion);
    const row = await getRow(db,input.rowId);
    if (row.month !== input.month) throw new ApiError(400,'Personel seçilen aya ait değil.');
    ensureAbsenceDate(input.absenceDate,row);
    await ensureActiveEmployee(db,row.employeeId);
    const leave = normalizeLeave(input);
    await ensureNoOvertime(db,row.id,input.absenceDate,leave.dayUnits);
    await mutatePeriod(db,{month:input.month,version:input.periodVersion,actorId:user.userId,action:'absence_created',detail:{...input,...leave},activeEmployeeIds:[row.employeeId]},(key,now)=>[
      db.prepare(`INSERT INTO absence_entries (id,row_id,month,absence_date,kind,day_units,note,version,created_at,updated_at) SELECT ?,?,?,?,?,?,?,1,?,? WHERE ${mutationGuard}`).bind(input.id,input.rowId,input.month,input.absenceDate,leave.kind,leave.dayUnits,input.note,now,now,input.month,key),
    ]);
    return json(await monthlyData(db,input.month),201);
  } catch (error) { return apiFailure(error); }
}
