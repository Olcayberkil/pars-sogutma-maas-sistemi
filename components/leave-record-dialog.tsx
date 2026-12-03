"use client";
import { useState, type FormEvent } from 'react';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import Modal from './app-modal';
import { BalanceAmount } from './settlement-labels';
import { newId } from '@/lib/new-id';
import { activeWorkRows } from '@/lib/personnel-availability';
import { calculateMonthly, monthEnd, labelMonth } from '@/lib/monthly-payroll';
import { todayIstanbul, money } from '@/lib/payroll';
import { normalizeLeave, leaveLabels, LEAVE_KINDS, dayLabel, type LeaveKind } from '@/lib/leave-records';
import type { AbsenceEntry, MonthlyData, RawAbsenceEntry } from '@/lib/monthly-types';

export type LeaveDraft={id:string;rowId:string;absenceDate:string;kind:LeaveKind;dayUnits:1|2;note:string;periodVersion:number;existing?:AbsenceEntry};
export default function LeaveRecordDialog({data,initial,busy,error,onClose,onSave}:{data:MonthlyData;initial:{date:string;rowId:string;existing?:AbsenceEntry};busy:boolean;error:string;onClose:()=>void;onSave:(draft:LeaveDraft)=>Promise<void>}) {
  const [form,setForm]=useState<LeaveDraft>(()=>({id:initial.existing?.id??newId(),rowId:initial.rowId,absenceDate:initial.date,...normalizeLeave(initial.existing??{}),note:initial.existing?.note??'',periodVersion:data.period?.version??0,existing:initial.existing}));
  const workRows=activeWorkRows(data);
  const selected=workRows.find(r=>r.id===form.rowId);
  const duplicate=data.absences.some(a=>!a.voidedAt&&a.id!==form.id&&a.rowId===form.rowId&&a.absenceDate===form.absenceDate);
  const worked=data.entries.some(e=>!e.voidedAt&&e.rowId===form.rowId&&e.workDate===form.absenceDate);
  const conflict=worked&&form.dayUnits===2;
  const candidate:RawAbsenceEntry={...form,month:data.month,version:form.existing?.version??1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeId:selected?.employeeId??'',employeeName:selected?.employeeName??''};
  const preview=selected?calculateMonthly([selected],data.entries.filter(e=>e.rowId===selected.id),data.transactions.filter(e=>e.rowId===selected.id),[...data.absences.filter(a=>a.rowId===selected.id&&a.id!==form.id),candidate]).rows[0]:null;
  const cut=(n:number|null)=>n===null?'Hesaplanamıyor':money(n);
  function submit(event:FormEvent){event.preventDefault();if(!busy&&selected&&!duplicate&&!conflict)void onSave(form);}
  return <Modal title={form.existing?'İzin / devamsızlığı düzenle':'İzin / devamsızlık ekle'} eyebrow={labelMonth(data.month)} busy={busy} onClose={onClose}>
    <form onSubmit={submit}><div className="modal-body"><p className="form-intro">Gerçekleşen günü ve kayıt türünü seçin. Ücretli izin kesinti oluşturmaz. Ücretsiz izin ve devamsızlık, seçilen süre kadar maaştan düşülür.</p>
      <fieldset className="leave-form-fields" disabled={busy}><div className="form-grid">
        <label className="form-field full">Personel <span className="required">*</span><select aria-label="İzin personeli" required disabled={!!form.existing} value={form.rowId} onChange={e=>setForm({...form,rowId:e.target.value})}><option value="">Personel seçin</option>{!selected&&form.rowId&&<option value={form.rowId} disabled>Personel pasif veya dönem dışında</option>}{workRows.map(r=><option key={r.id} value={r.id}>{r.employeeName}</option>)}</select></label>
        <label className="form-field full">Kayıt türü<select aria-label="İzin kayıt türü" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as LeaveKind})}>{LEAVE_KINDS.map(kind=><option key={kind} value={kind}>{leaveLabels[kind]}{kind==='paid_leave'?' · kesintisiz':' · maaştan düşülür'}</option>)}</select></label>
        <label className="form-field">Tarih <span className="required">*</span><input aria-label="İzin tarihi" type="date" required value={form.absenceDate} min={selected&&selected.hireDate>`${data.month}-01`?selected.hireDate:`${data.month}-01`} max={monthEnd(data.month)<todayIstanbul()?monthEnd(data.month):todayIstanbul()} onChange={e=>setForm({...form,absenceDate:e.target.value})}/></label>
        <label className="form-field">Süre<select aria-label="İzin süresi" value={form.dayUnits} onChange={e=>setForm({...form,dayUnits:Number(e.target.value) as 1|2})}><option value={2}>Tam gün</option><option value={1}>Yarım gün</option></select></label>
        <label className="form-field full">Neden / not <span className="optional">İsteğe bağlı</span><textarea aria-label="İzin açıklaması" rows={2} maxLength={1000} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
      </div></fieldset>
      {preview&&<div className="absence-preview" aria-live="polite"><div><span>Bu kaydın maaşa etkisi</span><strong>{form.kind==='paid_leave'?'Kesinti yok':`${form.dayUnits===1?'Yarım':'Tam'} gün kesinti`}</strong></div><div><span>Bu ay kesintili toplam gün</span><strong>{dayLabel(preview.absenceDays)} gün</strong></div><div><span>Bu ay toplam kesinti</span><strong>{cut(preview.absenceDeductionKurus)}</strong></div><div><span>Kesinti sonrası hakediş</span><strong>{cut(preview.totalKurus)}</strong></div><div><span>Ödemeler sonrası kalan</span><BalanceAmount balance={preview.balanceKurus}/></div>{selected?.monthlyNetKurus===null&&form.kind!=='paid_leave'&&<p>Maaş henüz bilinmiyor. Ücret tamamlanınca kesinti hesaplanır.</p>}</div>}
      {duplicate&&<p className="form-error" role="alert">Bu personelin aynı tarihte başka izin/devamsızlık kaydı var.</p>}{conflict&&<p className="form-error" role="alert">Aynı tarihte mesai var. Tam gün kayıt için önce mesaiyi kontrol edin.</p>}{worked&&form.dayUnits===1&&<p className="leave-form-hint">Aynı gün mesai de var. Yarım gün kaydı ve mesai süresini birlikte kontrol edin.</p>}{error&&<p className="form-error" role="alert"><CircleAlert size={16}/>{error}</p>}
    </div><div className="modal-footer"><button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Vazgeç</button><button type="submit" className="btn primary" disabled={busy||!selected||duplicate||conflict}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {busy?'Kaydediliyor…':'Kaydı kaydet'}</button></div></form>
  </Modal>;
}
