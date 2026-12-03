import {authorize,json,apiFailure} from '@/lib/personnel-server';
import {makeWageDifference,type WageDifference} from '@/lib/wage-alerts';
import type {InternalRateMode} from '@/lib/internal-rate';

type ComparedRow={id:string;month:string;employeeId:string;employeeName:string;monthlyNetKurus:number|null;internalRateKurus:number|null;internalRateMode:InternalRateMode;internalMultiplierBps:number|null;monthlyHours:number;effectiveMonth:string;cardNet:number|null;cardRate:number|null;cardMode:InternalRateMode;cardMultiplier:number|null;cardHours:number};
export const dynamic='force-dynamic';
export async function GET(){
 try{
  const {db}=await authorize();
  // Compare each open month's snapshot with the definition applicable to that
  // month, never with today's wage indiscriminately. No financial record changes.
  const result=await db.prepare(`SELECT r.id,r.month,r.employee_id AS employeeId,r.employee_name AS employeeName,
    r.monthly_net_kurus AS monthlyNetKurus,r.internal_rate_kurus AS internalRateKurus,r.internal_rate_mode AS internalRateMode,r.internal_multiplier_bps AS internalMultiplierBps,r.monthly_hours AS monthlyHours,
    w.effective_month AS effectiveMonth,w.monthly_net_kurus AS cardNet,w.internal_rate_kurus AS cardRate,w.internal_rate_mode AS cardMode,w.internal_multiplier_bps AS cardMultiplier,w.monthly_hours AS cardHours
    FROM payroll_rows r JOIN payroll_periods p ON p.month=r.month
    JOIN wage_terms w ON w.sequence=(SELECT sequence FROM wage_terms WHERE employee_id=r.employee_id AND effective_month<=r.month ORDER BY effective_month DESC,sequence DESC LIMIT 1)
    WHERE p.status='open' AND r.included=1 ORDER BY r.month DESC,r.employee_name COLLATE NOCASE`).all<ComparedRow>();
  const alerts:WageDifference[]=result.results.flatMap(row=>{
   const difference=makeWageDifference(row,{monthlyNetKurus:row.cardNet,internalRateKurus:row.cardRate,internalRateMode:row.cardMode,internalMultiplierBps:row.cardMultiplier,monthlyHours:row.cardHours},row.effectiveMonth);
   return difference?[difference]:[];
  });
  return json({alerts,loadedAt:new Date().toISOString()});
 }catch(error){return apiFailure(error);}
}
