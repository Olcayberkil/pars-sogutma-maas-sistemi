"use client";

import { useEffect, useRef, useState, useCallback, type FormEvent } from 'react';
import { Download, FileText, RefreshCw, CircleAlert, LoaderCircle, Landmark, MessageCircle, Check } from 'lucide-react';
import { api } from '@/lib/client-api';
import { loadMonthlyData } from '@/lib/load-monthly-data';
import { currentMonth, money } from '@/lib/payroll';
import { isMonth, labelMonth } from '@/lib/monthly-payroll';
import type { MonthlyData } from '@/lib/monthly-types';
import type { Employee } from '@/lib/personnel-types';
import { createReport } from '@/lib/report-model';
import { buildSimpleSlipLines, type EmployeeContact } from '@/lib/report-export';

export default function ReportsWorkspace({ authenticated, onNotice, onChangeView }: { authenticated: boolean; onNotice: (text: string) => void; onChangeView: (view: 'payroll') => void }) {
  const [month, setMonth] = useState(currentMonth());
  const [person, setPerson] = useState('');
  const [voided, setVoided] = useState(false);
  const [data, setData] = useState<MonthlyData | null>(null);
  const [loadedAt, setLoadedAt] = useState('');
  const [loading, setLoading] = useState(authenticated);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [busy, setBusy] = useState('');
  const [contacts, setContacts] = useState<Record<string, EmployeeContact>>({});
  const [waPhone, setWaPhone] = useState('');
  const [waName, setWaName] = useState('');
  const [waSaving, setWaSaving] = useState(false);
  const sequence = useRef(0);
  useEffect(() => { const params = new URLSearchParams(window.location.search); const requested = params.get('month'); if (requested && isMonth(requested)) setMonth(requested); setPerson(params.get('person') || ''); }, []);
  useEffect(() => {
    if (!authenticated) return;
    let activeFlag = true;
    api<{ employees: Employee[] }>('/api/employees')
      .then((res) => {
        if (!activeFlag) return;
        const map: Record<string, EmployeeContact> = {};
        res.employees.forEach((e) => { map[e.id] = { phone: e.phone || '', iban: e.iban || '' }; });
        setContacts(map);
      })
      .catch(() => {});
    api<{ phone: string; name: string }>('/api/settings/whatsapp')
      .then((res) => { if (activeFlag) { setWaPhone(res.phone || ''); setWaName(res.name || ''); } })
      .catch(() => {});
    return () => { activeFlag = false; };
  }, [authenticated]);
  const load = useCallback(async () => {
    const request = ++sequence.current;
    if (!authenticated) { setLoading(false); return; }
    setLoading(true); setError(''); setExportError('');
    try { const result = await loadMonthlyData(month); if (request === sequence.current) { setData(result); setLoadedAt(new Date().toISOString()); } }
    catch (caught) { if (request === sequence.current) setError(caught instanceof Error ? caught.message : 'Rapor verileri yüklenemedi.'); }
    finally { if (request === sequence.current) setLoading(false); }
  }, [month, authenticated]);
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [load]);
  const current = data?.month === month ? data : null;
  const people = current?.rows.filter(r => r.included) || [];
  let report: ReturnType<typeof createReport> | null = null;
  if (current?.period && people.some(r => !person || r.employeeId === person)) report = createReport(current, person, voided, loadedAt);
  const ready = authenticated && !!report && !loading && !error && !busy;
  function changeMonth(value: string) { if (!isMonth(value)) return; setMonth(value); const url = new URL(window.location.href); url.searchParams.set('month', value); window.history.replaceState({}, '', url); }
  function changePerson(value: string) { setPerson(value); const url = new URL(window.location.href); if (value) url.searchParams.set('person', value); else url.searchParams.delete('person'); window.history.replaceState({}, '', url); }
  async function exportFile(format: 'xlsx' | 'pdf' | 'simple-xlsx' | 'simple-pdf' | 'bank-xlsx') {
    if (!ready || !report || !current) return;
    const snapshot = report; setBusy(format); setExportError('');
    try {
      const { buildExcel, buildPdf, buildSimpleSlipExcel, buildSimpleSlipPdf, buildBankPaymentListExcel, downloadReport } = await import('@/lib/report-export');
      if (format === 'bank-xlsx') {
        const bytes = await buildBankPaymentListExcel(snapshot.month, snapshot.rows, current.transactions, contacts);
        downloadReport(
          bytes,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          `Pars_Banka_Odeme_Listesi_${snapshot.month}.xlsx`,
        );
        onNotice('Banka ödeme listesi (Excel) hazır; indirme başlatıldı.');
      } else if (format === 'simple-xlsx' || format === 'simple-pdf') {
        const isXlsx = format === 'simple-xlsx';
        const bytes = isXlsx
          ? await buildSimpleSlipExcel(snapshot.month, snapshot.rows, current.transactions)
          : await buildSimpleSlipPdf(snapshot.month, snapshot.rows, current.transactions);
        const safeName = person && snapshot.rows[0]
          ? snapshot.rows[0].employeeName.replace(/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]+/g, '_')
          : 'Tum_Personeller';
        downloadReport(
          bytes,
          isXlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
          `Pars_Odeme_Tablosu_${snapshot.month}_${safeName}.${isXlsx ? 'xlsx' : 'pdf'}`,
        );
        onNotice(`Sade personel ödeme tablosu (${isXlsx ? 'Excel' : 'PDF'}) hazır; indirme başlatıldı.`);
      } else {
        const bytes = format === 'xlsx' ? await buildExcel(snapshot) : await buildPdf(snapshot);
        downloadReport(bytes, format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf', `Pars_Maas_${snapshot.month}_${person ? 'Personel' : 'Tum_Personeller'}.${format}`);
        onNotice(`${format === 'xlsx' ? 'Excel' : 'PDF'} raporu hazır; indirme başlatıldı.`);
      }
    } catch (caught) { setExportError(caught instanceof Error ? caught.message : 'Dosya oluşturulamadı. Tekrar deneyin.'); }
    finally { setBusy(''); }
  }

  async function saveWhatsApp(event: FormEvent) {
    event.preventDefault();
    if (waSaving) return;
    setWaSaving(true);
    try {
      await api('/api/settings/whatsapp', { method: 'POST', body: JSON.stringify({ phone: waPhone, name: waName }) });
      onNotice('Şirket yetkilisi WhatsApp bilgileri kaydedildi.');
    } catch (caught) {
      setExportError(caught instanceof Error ? caught.message : 'WhatsApp bilgileri kaydedilemedi.');
    } finally {
      setWaSaving(false);
    }
  }

  function formatWaDigits(raw: string) {
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('90') && digits.length === 12) return digits;
    if (digits.startsWith('0') && digits.length === 11) return `9${digits}`;
    if (digits.length === 10 && digits.startsWith('5')) return `90${digits}`;
    return digits;
  }

  async function sendFileViaWhatsApp(kind: 'simple-pdf' | 'simple-xlsx' | 'bank-xlsx') {
    if (!ready || !report || !current) return;
    const digits = formatWaDigits(waPhone);
    if (digits.length < 10) {
      setExportError('Önce şirket yetkilisinin geçerli bir WhatsApp telefon numarasını girin (örn. 0532 000 00 00).');
      return;
    }
    const snapshot = report;
    setBusy(`wa-${kind}`);
    setExportError('');
    try {
      const { buildSimpleSlipExcel, buildSimpleSlipPdf, buildBankPaymentListExcel, downloadReport } = await import('@/lib/report-export');
      const safeName = person && snapshot.rows[0]
        ? snapshot.rows[0].employeeName.replace(/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]+/g, '_')
        : 'Tum_Personeller';
      const isPdf = kind === 'simple-pdf';
      const mime = isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const filename = kind === 'bank-xlsx'
        ? `Pars_Banka_Odeme_Listesi_${snapshot.month}.xlsx`
        : `Pars_Odeme_Tablosu_${snapshot.month}_${safeName}.${isPdf ? 'pdf' : 'xlsx'}`;
      const bytes = kind === 'bank-xlsx'
        ? await buildBankPaymentListExcel(snapshot.month, snapshot.rows, current.transactions, contacts)
        : isPdf
          ? await buildSimpleSlipPdf(snapshot.month, snapshot.rows, current.transactions)
          : await buildSimpleSlipExcel(snapshot.month, snapshot.rows, current.transactions);

      const monthTitle = labelMonth(snapshot.month);
      const caption = kind === 'bank-xlsx'
        ? `Pars Soğutma – ${monthTitle} Banka Ödeme Listesi (Excel) ektedir.`
        : person && snapshot.rows[0]
          ? `Pars Soğutma – ${monthTitle} ${snapshot.rows[0].employeeName} Ödeme Tablosu (${isPdf ? 'PDF' : 'Excel'}) ektedir.`
          : `Pars Soğutma – ${monthTitle} Personel Ödeme Tablosu (${isPdf ? 'PDF' : 'Excel'}) ektedir.`;

      // Mobile browsers: try native file share directly to WhatsApp, fall back to download + wa.me on Permission denied
      const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isMobile && typeof navigator !== 'undefined' && navigator.canShare) {
        try {
          const file = new File([new Uint8Array(bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes))], filename, { type: mime });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title: filename, text: caption, files: [file] });
            onNotice('Dosya paylaşım penceresi açıldı.');
            return;
          }
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') return;
          // Fall through to download + wa.me
        }
      }

      // Desktop (and mobile fallback): download file + open manager's WhatsApp chat ready for 1-drag drop
      downloadReport(bytes, mime, filename);
      const url = `https://wa.me/${digits}?text=${encodeURIComponent(caption)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      onNotice(`${filename} indirildi ve yetkili WhatsApp sohbeti açıldı; indirilen dosyayı sohbete sürükleyip gönderin.`);
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') return;
      setExportError(caught instanceof Error ? caught.message : 'Dosya hazırlanamadı. Tekrar deneyin.');
    } finally {
      setBusy('');
    }
  }
  return <div className="reports-workspace">
    <section className="panel report-controls"><div className="report-selectors"><label className="form-field">Maaş ayı<input type="month" min="2000-01" max="2100-12" value={month} disabled={!!busy} onChange={e => changeMonth(e.target.value)} /></label><label className="form-field">Personel<select value={person} disabled={loading || !!busy} onChange={e => changePerson(e.target.value)}><option value="">Tüm personeller</option>{person && !people.some(r => r.employeeId === person) && <option value={person}>Bu ayda bulunmayan personel</option>}{people.map(r => <option key={r.id} value={r.employeeId}>{r.employeeName}</option>)}</select></label><button className="btn secondary" disabled={!authenticated || loading || !!busy} onClick={() => void load()}><RefreshCw size={16} className={loading ? 'spin' : ''} /> Verileri yenile</button></div><label className="report-check"><input type="checkbox" checked={voided} disabled={!!busy} onChange={e => setVoided(e.target.checked)} /> İptal kayıtlarını ayrıntılarda göster</label></section>
    {error && <div className="error-banner" role="alert"><CircleAlert size={18} />{error}</div>}
    {exportError && <div className="error-banner" role="alert"><CircleAlert size={18} />{exportError}</div>}
    {loading ? <div className="loading-state" role="status"><LoaderCircle className="spin" size={20} /> Rapor verileri yükleniyor…</div> : !authenticated ? <section className="panel empty-state"><FileText size={32} /><h3>Raporlar için giriş yapın</h3><p>Maaş ve ödeme bilgilerinizi yalnızca yetkili hesabınız görüntüler.</p></section> : !error && !report ? <section className="panel empty-state"><FileText size={32} /><h3>{current?.period ? 'Seçimde raporlanacak personel yok' : 'Bu ayın maaş dönemi henüz yok'}</h3><p>{current?.period ? 'Personel filtresini değiştirin veya bu aya personel ekleyin.' : 'Önce aylık maaş dönemini oluşturun.'}</p><button className="btn secondary" onClick={() => onChangeView('payroll')}>Aylık maaşlara git</button></section> : null}
    {!loading && !error && report && <>
      <section className="panel report-preview"><div className="panel-header"><div><p className="eyebrow">RAPOR ÖNİZLEMESİ</p><h2>{labelMonth(month)}</h2><p>{report.scope} · {report.summary.personCount} personel · Sürüm {report.version}</p></div><span className="status-tag">{report.status === 'locked' ? 'Maaşlar kilitli' : 'Açık dönem / taslak'}</span></div>
      <div className="report-totals">{[['Hakediş', report.summary.earnedKurus], ['Toplam ödenen', report.summary.totalPaidKurus], ['Kalan', report.summary.remainingKurus], ['Fazla ödeme', report.summary.overpaidKurus]].map(([label,value]) => <div key={String(label)}><span>{label}</span><strong>{value === null ? 'Hesaplanamıyor' : money(value as number)}</strong></div>)}</div>
      {report.summary.missingCount > 0 && <p className="report-warning"><CircleAlert size={17} /> {report.summary.missingCount} personelin ücreti eksik. İlgili tutarlar ve genel toplamlar hesaplanamıyor.</p>}
      <p className="report-deduction">Kesintili izin/devamsızlık: {report.absenceDays} gün · Kesinti: {report.absenceDeductionKurus === null ? "Hesaplanamıyor" : money(report.absenceDeductionKurus)}</p>
      <div className="report-downloads">
        <button className="btn primary" disabled={!ready} onClick={() => void exportFile('simple-xlsx')}>{busy === 'simple-xlsx' ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />} Sade Ödeme Tablosu (Excel)</button>
        <button className="btn primary" disabled={!ready} onClick={() => void exportFile('simple-pdf')}>{busy === 'simple-pdf' ? <LoaderCircle className="spin" size={17} /> : <FileText size={17} />} Sade Ödeme Tablosu (PDF)</button>
        <button className="btn secondary" disabled={!ready} onClick={() => void exportFile('bank-xlsx')}>{busy === 'bank-xlsx' ? <LoaderCircle className="spin" size={17} /> : <Landmark size={17} />} Banka Ödeme Listesi (Excel)</button>
        <button className="btn secondary" disabled={!ready} onClick={() => void exportFile('xlsx')}>{busy === 'xlsx' ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />} Detaylı Excel (.xlsx)</button>
        <button className="btn secondary" disabled={!ready} onClick={() => void exportFile('pdf')}>{busy === 'pdf' ? <LoaderCircle className="spin" size={17} /> : <FileText size={17} />} Detaylı PDF</button>
      </div>
      <form onSubmit={saveWhatsApp} className="wa-dispatch-box">
        <div className="wa-dispatch-header">
          <div className="wa-dispatch-title">
            <span className="wa-logo-badge" aria-hidden="true"><MessageCircle size={18} /></span>
            <div>
              <strong>Şirket Yetkilisine WhatsApp ile Dosya Gönder</strong>
              <small>Masaüstünde dosya iner ve sohbet açılır; mobilde doğrudan paylaşılır.</small>
            </div>
          </div>
          <div className="wa-dispatch-actions">
            <button type="button" className="btn wa-btn-primary" disabled={!ready} onClick={() => void sendFileViaWhatsApp('simple-pdf')}>
              {busy === 'wa-simple-pdf' ? <LoaderCircle size={14} className="spin" /> : <FileText size={14} />} PDF + WhatsApp
            </button>
            <button type="button" className="btn wa-btn-primary" disabled={!ready} onClick={() => void sendFileViaWhatsApp('simple-xlsx')}>
              {busy === 'wa-simple-xlsx' ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />} Excel + WhatsApp
            </button>
            <button type="button" className="btn secondary wa-btn-secondary" disabled={!ready} onClick={() => void sendFileViaWhatsApp('bank-xlsx')}>
              {busy === 'wa-bank-xlsx' ? <LoaderCircle size={14} className="spin" /> : <Landmark size={14} />} Banka Listesi + WhatsApp
            </button>
          </div>
        </div>
        <div className="wa-dispatch-fields">
          <label className="form-field">Yetkili adı <span className="optional">İsteğe bağlı</span><input maxLength={80} placeholder="Örn. Şirket Yetkilisi" value={waName} onChange={(e) => setWaName(e.target.value)} /></label>
          <label className="form-field">Yetkili WhatsApp numarası<input type="tel" maxLength={40} placeholder="Örn. 0532 000 00 00" value={waPhone} onChange={(e) => setWaPhone(e.target.value)} /></label>
          <div className="wa-save-wrap">
            <button type="submit" className="btn secondary" disabled={waSaving}>
              {waSaving ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Numarayı kaydet
            </button>
          </div>
        </div>
      </form>
      <p className="report-timestamp">Veri alındı: {new Intl.DateTimeFormat('tr-TR', {dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'}).format(new Date(loadedAt))} (İstanbul). Dosyalar bu önizlemedeki verileri kullanır; son değişiklikler için yenileyin.</p>
      </section>
      {person && report.rows.length === 1 && current && (
        <section className="panel simple-slip-panel">
          <div className="simple-slip-banner">PERSONEL ÖDEME TABLOSU – {report.rows[0].employeeName.toLocaleUpperCase('tr-TR')}</div>
          <div className="table-scroll">
            <table className="employee-table simple-slip-table">
              <thead><tr><th>Açıklama</th><th style={{ textAlign: 'right' }}>Tutar</th><th>Not</th></tr></thead>
              <tbody>
                {buildSimpleSlipLines(report.rows[0], current.transactions).map((line, i) => (
                  <tr key={i} className={line.bold ? 'simple-slip-bold' : ''}>
                    <td>{line.bold ? <strong>{line.label}</strong> : line.label}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {line.amountKurus === null
                        ? 'Hesaplanamıyor'
                        : line.bold
                          ? <strong>{`${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(line.amountKurus / 100)} TL`}</strong>
                          : `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(line.amountKurus / 100)} TL`}
                    </td>
                    <td>{line.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="panel"><div className="panel-header"><div><h2>Personel özeti</h2><p>Avans, toplam ödenene bir kez dahildir.</p></div></div><div className="table-scroll"><table className="employee-table"><thead><tr><th>Personel</th><th>İzin/devamsızlık kesintisi</th><th>Hakediş</th><th>Avans</th><th>Toplam ödenen</th><th>Kalan</th><th>Fazla ödeme</th></tr></thead><tbody>{report.rows.map(r => <tr key={r.id}><td>{r.employeeName}</td>{[r.absenceDeductionKurus,r.totalKurus,r.advanceKurus,r.totalPaidKurus,r.remainingKurus,r.overpaidKurus].map((v,i) => <td key={i}>{v === null ? 'Hesaplanamıyor' : money(v)}</td>)}</tr>)}</tbody></table></div></section>
    </>}
    <section className="report-notes"><h3>Dosyalarda neler var?</h3><p>Maaş ve mesai dökümü, devamsızlık kesintileri, ödeme özeti, tarihli mesai kayıtları ve avans dahil ödeme ayrıntıları. Excel sayfaları filtrelenebilir; PDF tabloları birden fazla sayfaya otomatik bölünür.</p><p>Bu rapor net maaş takibi içindir; resmî bordro veya ödeme dekontu değildir. Kalan ve fazla ödeme ayrı hesaplanır. İptal kayıtları toplamları etkilemez; dönem dışında bırakılan personeller raporlanmaz.</p></section>
  </div>;
}
