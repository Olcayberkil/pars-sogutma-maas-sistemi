import { z } from 'zod';
import { authorize, json, apiFailure, ApiError } from '@/lib/personnel-server';
import { rowSelect, entrySelect, absenceSelect, settlementSelect } from '@/lib/monthly-server';
import { calculateMonthly } from '@/lib/monthly-payroll';
import { currentMonth } from '@/lib/payroll';
import type { EmployeeAccount, AccountMonth } from '@/lib/employee-account';
import type { RawPayrollRow, RawOvertimeEntry, RawAbsenceEntry, SettlementEntry } from '@/lib/monthly-types';

export const dynamic = 'force-dynamic';
export async function GET(_request:Request,context:{params:Promise<{id:string}>}) {
  try {
    const {db}=await authorize();
    const {id}=await context.params;
    if(!z.string().uuid().safeParse(id).success)throw new ApiError(400,'Geçerli bir personel seçin.');
    // All financial reads use one D1 batch and filter by this employee's row
    // identity. Current profile wages never replace a historical month snapshot.
    const result=await db.batch([
      db.prepare('SELECT id,full_name AS fullName,department,hire_date AS hireDate,active FROM employees WHERE id=?').bind(id),
      db.prepare(`SELECT snapshot.*,p.status AS periodStatus,p.version AS periodVersion,p.locked_at AS lockedAt
        FROM (${rowSelect} WHERE employee_id=?) snapshot JOIN payroll_periods p ON p.month=snapshot.month ORDER BY snapshot.month DESC`).bind(id),
      db.prepare(`${entrySelect} WHERE r.employee_id=? ORDER BY o.work_date DESC,o.id`).bind(id),
      db.prepare(`${settlementSelect} WHERE r.employee_id=? ORDER BY s.paid_date DESC,s.created_at DESC,s.id`).bind(id),
      db.prepare(`${absenceSelect} WHERE r.employee_id=? ORDER BY a.absence_date,a.id`).bind(id),
    ]);
    const person=result[0].results[0] as EmployeeAccount['employee']|undefined;
    if(!person)throw new ApiError(404,'Personel kaydı bulunamadı.');
    const raw=(result[1].results as Record<string,unknown>[]).map(row=>({...row,included:Boolean(row.included)})) as (RawPayrollRow & Pick<AccountMonth,'periodStatus'|'periodVersion'|'lockedAt'>)[];
    const transactions=result[3].results as SettlementEntry[];
    const calculated=calculateMonthly(raw,result[2].results as RawOvertimeEntry[],transactions,result[4].results as RawAbsenceEntry[]);
    const periods=new Map(raw.map(row=>[row.id,{periodStatus:row.periodStatus,periodVersion:row.periodVersion,lockedAt:row.lockedAt}]));
    const account:EmployeeAccount={employee:{...person,active:Boolean(person.active)},months:calculated.rows.map(row=>({...row,...periods.get(row.id)!})),transactions,asOfMonth:currentMonth(),loadedAt:new Date().toISOString()};
    return json(account);
  }catch(error){return apiFailure(error);}
}
