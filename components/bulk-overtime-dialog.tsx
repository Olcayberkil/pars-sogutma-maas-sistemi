"use client";

import { useState, type FormEvent } from 'react';
import { Check, Clock3, MapPin, Search, Users, CircleAlert, LoaderCircle } from 'lucide-react';
import Modal from './app-modal';
import FieldDayAmountInput from './field-day-amount-input';
import { BULK_OVERTIME_LIMIT, bulkOvertimeItem, type BulkOvertimeDraft } from '@/lib/bulk-overtime';
import { rateDescription } from '@/lib/internal-rate';
import { activeWorkRows } from '@/lib/personnel-availability';
import { newId } from '@/lib/new-id';
import { currentMonth, todayIstanbul, money, parseMoneyKurus, parseHoursToMinutes } from '@/lib/payroll';
import { labelMonth, monthEnd } from '@/lib/monthly-payroll';
import type { MonthlyData } from '@/lib/monthly-types';

export default function BulkOvertimeDialog({ data, busy, error, onClose, onSave }: {
  data: MonthlyData; busy: boolean; error: string; onClose: () => void;
  onSave: (draft: BulkOvertimeDraft) => Promise<void>;
}) {
  const [id] = useState(newId);
  const [periodVersion] = useState(data.period?.version ?? 0);
  const [workDate, setWorkDate] = useState(data.month === currentMonth() ? todayIstanbul() : `${data.month}-01`);
  const [kind, setKind] = useState<'internal' | 'field'>('internal');
  const [hours, setHours] = useState('');
  const [fieldAmount, setFieldAmount] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [selectionError, setSelectionError] = useState('');
  let minutes = 0, durationError = '';
  if (kind === 'internal') {
    try { minutes = parseHoursToMinutes(hours); if (!minutes || minutes > 1440) durationError = "Şirket içi mesai süresi 0'dan büyük ve en fazla 24 saat olmalı."; }
    catch (caught) { durationError = caught instanceof Error ? caught.message : 'Süreyi kontrol edin.'; }
  }
  let fieldDayAmountKurus: number | null = null, amountError = "";
  if (kind === "field") { try { fieldDayAmountKurus = parseMoneyKurus(fieldAmount); if (fieldDayAmountKurus === null || fieldDayAmountKurus <= 0) amountError = "Günlük saha tutarını girin."; } catch (caught) { amountError = caught instanceof Error ? caught.message : "Tutarı kontrol edin."; } }
  const draft = { workDate, kind, minutes, fieldDayAmountKurus };
  const candidates = activeWorkRows(data).map(row => bulkOvertimeItem(data, row, draft));
  const query = search.trim().toLocaleLowerCase('tr-TR');
  const visible = candidates.filter(({ row }) => !query || `${row.employeeName} ${row.department}`.toLocaleLowerCase('tr-TR').includes(query));
  const chosen = candidates.filter(({ row }) => selected.includes(row.id));
  const conflicts = chosen.filter(item => item.issue);
  const unknown = chosen.filter(item => item.amountKurus === null);
  const bothKinds = chosen.filter(item => item.otherKindSameDate);
  const total = unknown.length || conflicts.length || durationError || amountError ? null : chosen.reduce((sum, item) => sum + (item.amountKurus ?? 0), 0);
  const dateValid = workDate >= `${data.month}-01` && workDate <= (todayIstanbul() < monthEnd(data.month) ? todayIstanbul() : monthEnd(data.month));
  const canSave = Boolean(data.period?.status === 'open' && chosen.length && chosen.length === selected.length && !conflicts.length && !durationError && !amountError && dateValid && !busy);

  function toggle(rowId: string) {
    setSelectionError('');
    if (selected.includes(rowId)) setSelected(selected.filter(id => id !== rowId));
    else if (selected.length >= BULK_OVERTIME_LIMIT) setSelectionError(`Tek işlemde en fazla ${BULK_OVERTIME_LIMIT} personel seçebilirsiniz.`);
    else setSelected([...selected, rowId]);
  }
  function selectVisible() {
    const next = [...new Set([...selected, ...visible.filter(item => !item.issue).map(item => item.row.id)])];
    if (next.length > BULK_OVERTIME_LIMIT) { setSelectionError(`Tek işlemde en fazla ${BULK_OVERTIME_LIMIT} personel seçebilirsiniz. Arama ile listeyi daraltın.`); return; }
    setSelected(next); setSelectionError('');
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) void onSave({ id, month: data.month, periodVersion, rowIds: selected, workDate, kind, minutes, fieldDayAmountKurus, note });
  }

  return <Modal title="Toplu mesai girişi" eyebrow={labelMonth(data.month)} wide busy={busy} onClose={onClose}>
    <form onSubmit={submit}>
      <div className="modal-body bulk-overtime-body">
        <p className="form-intro">Şirket içinde aynı süreyi, sahada aynı günlük tutarı alacak personelleri seçin. Her kişi için ayrı mesai kaydı oluşturulur.</p>
        <fieldset className="bulk-controls" disabled={busy}>
          <legend className="sr-only">Ortak mesai bilgileri</legend>
          <div className="bulk-kind-switch" role="group" aria-label="Toplu mesai türü">
            <button type="button" aria-pressed={kind === 'internal'} onClick={() => setKind('internal')}><Clock3 size={16}/> Şirket içi</button>
            <button type="button" aria-pressed={kind === 'field'} onClick={() => setKind('field')}><MapPin size={16}/> Saha</button>
          </div>
          <div className="form-grid">
            <label className="form-field">Mesai tarihi <span className="required">*</span><input aria-label="Toplu mesai tarihi" required type="date" min={`${data.month}-01`} max={todayIstanbul() < monthEnd(data.month) ? todayIstanbul() : monthEnd(data.month)} value={workDate} onChange={event => setWorkDate(event.target.value)}/></label>
            {kind === 'internal' ? <label className="form-field">Kişi başına mesai süresi <span className="required">*</span><div className="money-input"><input aria-label="Toplu şirket içi mesai saati" inputMode="decimal" required placeholder="Örn. 2,5" value={hours} onChange={event => setHours(event.target.value)}/><span>saat</span></div><small>Herkese aynı süre; tutarlar kişiye özeldir.</small></label> : <FieldDayAmountInput value={fieldAmount} onChange={setFieldAmount} label="Bu gün kişi başına saha ücreti" description="Girdiğiniz tutar seçili her personelin bu tarihteki saha kaydına yazılır."/>}
          </div>
          {amountError && fieldAmount && <p className="bulk-inline-error" role="status">{amountError}</p>}
          {durationError && hours && <p className="bulk-inline-error" role="status">{durationError}</p>}
          <label className="form-field bulk-common-note">Ortak açıklama <span className="optional">İsteğe bağlı</span><textarea aria-label="Toplu mesai açıklaması" rows={2} maxLength={1000} value={note} placeholder="Yapılan iş veya saha projesi…" onChange={event => setNote(event.target.value)}/></label>

          <div className="bulk-selection-heading"><h3><Users size={16}/> Personeller</h3><span>{selected.length} seçildi</span></div>
          <label className="search-box bulk-person-search"><Search size={16}/><input aria-label="Toplu mesaide personel ara" placeholder="Ad soyad veya bölüm ara…" value={search} onChange={event => setSearch(event.target.value)}/></label>
          <div className="bulk-select-actions"><button type="button" className="text-btn" onClick={selectVisible} disabled={!visible.some(item => !item.issue && !selected.includes(item.row.id))}>Uygun görünenleri seç</button><button type="button" className="text-btn" onClick={() => { setSelected([]); setSelectionError(''); }} disabled={!selected.length}>Seçimi temizle</button></div>
          <div className="bulk-person-list" role="group" aria-label="Toplu mesai için personel seçimi">
            {visible.map(item => {
              const checked = selected.includes(item.row.id);
              return <label key={item.row.id} className={`bulk-person ${checked ? 'selected' : ''} ${item.issue ? 'has-conflict' : ''}`}>
                <input type="checkbox" aria-label={`${item.row.employeeName} seç`} checked={checked} disabled={Boolean(item.issue) && !checked} onChange={() => toggle(item.row.id)}/>
                <span className="bulk-person-copy"><strong>{item.row.employeeName}</strong><small>{item.row.department || 'Bölüm belirtilmedi'}{kind === 'internal' ? ` · ${rateDescription(item.row)}` : ''}</small>{item.issue ? <em>{item.issue}</em> : item.otherKindSameDate ? <em className="bulk-person-hint">Aynı gün diğer türde mesai de var.</em> : null}</span>
                <span className={`bulk-person-amount ${item.amountKurus === null ? 'unknown' : ''}`}>{item.issue ? 'Kontrol gerekli' : durationError ? 'Süre girin' : amountError ? 'Tutar girin' : item.amountKurus === null ? 'Ücret eksik' : money(item.amountKurus)}</span>
              </label>;
            })}
            {!visible.length && <p className="bulk-empty">{candidates.length ? 'Aramaya uygun personel bulunamadı.' : 'Önce personelleri bu ayın maaş listesine ekleyin.'}</p>}
          </div>
        </fieldset>
        <div className="bulk-summary" aria-live="polite"><div><span>Oluşturulacak kayıt</span><strong>{chosen.length} personel · {kind === 'field' ? '1 saha günü' : hours ? `${hours} saat / kişi` : 'Süre bekleniyor'}</strong></div><div><span>Mesai toplamı</span><strong>{total === null ? 'Hesaplanamıyor' : money(total)}</strong></div></div>
        {conflicts.length > 0 && <p className="bulk-message error" role="alert"><CircleAlert size={16}/><span>{conflicts.length} seçili personelde tarih veya kayıt çakışması var. Tarihi değiştirin ya da bu kişileri seçimden çıkarın.</span></p>}
        {kind === 'internal' && unknown.length > 0 && !conflicts.length && <p className="bulk-message"><CircleAlert size={16}/><span>{unknown.length} personelin mesai ücreti eksik. Süre kaydedilebilir; ücret tamamlandığında tutar hesaplanır. Eksik tutar sıfır sayılmaz.</span></p>}
        {!!bothKinds.length && !conflicts.length && <p className="bulk-message"><CircleAlert size={16}/><span>{bothKinds.length} personelde aynı gün şirket içi ve saha mesaisi birlikte olacak. Seçimi kontrol edin.</span></p>}
        <p className="bulk-help">Tutarlar yeni eklenecek mesailere aittir. Kayıtlar daha sonra personel bazında düzenlenebilir veya iptal edilebilir.</p>
        {(error || selectionError) && <p className="form-error" role="alert"><CircleAlert size={16}/>{error || selectionError}</p>}
      </div>
      <div className="modal-footer"><button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Vazgeç</button><button type="submit" className="btn primary" disabled={!canSave}>{busy ? <LoaderCircle size={16} className="spin"/> : <Check size={16}/>} {busy ? 'Kaydediliyor…' : `${chosen.length} personelin mesaisini kaydet`}</button></div>
    </form>
  </Modal>;
}
