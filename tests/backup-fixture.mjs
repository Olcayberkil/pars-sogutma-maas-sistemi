// Synthetic records only; never import these into a production Site.
export const personId = 'a0774a09-dcc3-4f32-a324-980636041c30';
export function backupFixture() {
 const stamp='2026-11-05T10:00:00.000Z', month='2026-11';
 const wage={monthly_net_kurus:4500000,internal_rate_kurus:null,internal_rate_mode:'multiplier',internal_multiplier_bps:20000,monthly_hours:225};
 const entry={row_id:'row-1',month,note:'Örnek açıklama',version:7,voided_at:null,void_reason:null,created_at:stamp,updated_at:stamp};
 return {format:'pars-payroll-backup',version:1,siteId:'appgprj_6aeae738b8508191bdbe8a0073d09fe6',exportedAt:stamp,tables:{
  employees:[{id:personId,full_name:'QA Şule Işık',department:'Üretim',hire_date:'2020-01-01',active:1,notes:'Sentetik kayıt',version:5,mutation_key:'old-employee-key',created_at:stamp,updated_at:stamp},{id:'legacy-opaque-id',full_name:'QA Pasif',department:'',hire_date:'2020-01-01',active:0,notes:'',version:1,mutation_key:'old-inactive-key',created_at:'',updated_at:''}],
  wage_terms:[{sequence:1,employee_id:personId,effective_month:'2026-01',...wage,monthly_hours:240,created_at:stamp,actor_id:'historical-actor'},{sequence:2,employee_id:personId,effective_month:month,...wage,created_at:stamp,actor_id:'historical-actor'}],
  audit_events:[{id:'employee-event',employee_id:personId,kind:'employee_created',actor_id:'historical-actor',created_at:stamp}],
  payroll_periods:[{month:'2026-10',status:'locked',version:2,mutation_key:'old-period-key-oct',created_at:stamp,updated_at:stamp,locked_at:stamp},{month,status:'open',version:9,mutation_key:'old-period-key-nov',created_at:stamp,updated_at:stamp,locked_at:null}],
  payroll_rows:[{id:'row-1',month,employee_id:personId,employee_name:'QA Tarihî ad',department:'Üretim',hire_date:'2020-01-01',...wage,field_day_rate_kurus:100000,bonus_kurus:20000,included:1,notes:'Aylık not',created_at:stamp,updated_at:stamp}],
  overtime_entries:[{...entry,id:'ot-1',kind:'internal',work_date:'2026-11-01',minutes:120},{...entry,id:'ot-field',kind:'field',work_date:'2026-11-02',minutes:0},{...entry,id:'ot-void',kind:'internal',work_date:'2026-11-01',minutes:60,voided_at:stamp,void_reason:'Yanlış kayıt'}],
  settlement_entries:[{...entry,id:'advance',kind:'advance',amount_kurus:500000,paid_date:'2026-11-01',method:'cash',reference:''},{...entry,id:'payment',kind:'payment',amount_kurus:2000000,paid_date:'2026-11-02',method:'bank',reference:'QA-001'},{...entry,id:'payment-void',kind:'payment',amount_kurus:90000,paid_date:'2026-10-31',method:'other',reference:'',voided_at:stamp,void_reason:'Düzeltme'}],
  absence_entries:[{...entry,id:'half-leave',kind:'unpaid_leave',absence_date:'2026-11-03',day_units:1},{...entry,id:'paid-leave',kind:'paid_leave',absence_date:'2026-11-04',day_units:2},{...entry,id:'leave-void',kind:'absence',absence_date:'2026-11-03',day_units:2,voided_at:stamp,void_reason:'Ücretli izin düzeltmesi'}],
  payroll_audit:[{id:'audit-1',month,action:'settlement_updated',detail:JSON.stringify({before:{note:'Eski açıklama'},after:{note:'Yeni açıklama'}}),actor_id:'historical-actor',created_at:stamp}],
 }};
}
