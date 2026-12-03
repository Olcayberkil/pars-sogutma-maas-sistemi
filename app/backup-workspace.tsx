"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, Check, CircleAlert, Download, FileCheck2, History, KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { api, ClientApiError } from '@/lib/client-api';
import { newId } from '@/lib/new-id';
import { decryptBackup, encryptBackup } from '@/lib/backup-crypto';
import { MAX_BACKUP_FILE_BYTES, TABLE_LABELS, type BackupPreview, type PayrollBackup, type TableName } from '@/lib/backup-format';
import type { BackupStatus } from '@/lib/backup-server';

const dateTime = (value: string) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(value));
const count = (value: number) => value.toLocaleString('tr-TR');
const size = (value: number) => value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`;
const message = (error: unknown) => error instanceof Error ? error.message : 'İşlem tamamlanamadı.';

export default function BackupWorkspace({ authenticated, onNotice, onExported }: { authenticated: boolean; onNotice: (value: string) => void; onExported?: (exportedAt: string) => void }) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(authenticated);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePassword, setFilePassword] = useState('');
  const [candidate, setCandidate] = useState<PayrollBackup | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [checked, setChecked] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const operationId = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewPanel = useRef<HTMLElement>(null);
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    if (!authenticated) return;
    const seq = ++loadSequence.current; setLoading(true); setError('');
    try { const result = await api<BackupStatus>('/api/backups/status'); if (seq === loadSequence.current) setStatus(result); }
    catch (error) { if (seq === loadSequence.current) setError(message(error)); }
    finally { if (seq === loadSequence.current) setLoading(false); }
  }, [authenticated]);
  useEffect(() => { void load(); return () => { loadSequence.current++; }; }, [load]);
  useEffect(() => { if (preview) previewPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [preview]);

  function resetPreview() { setPreview(null); setChecked(false); setConfirmation(''); operationId.current = null; }
  async function checkBackup(data: PayrollBackup, label: string) {
    resetPreview(); setCandidate(data); setSourceLabel(label);
    const result = await api<BackupPreview>('/api/backups/preview', { method: 'POST', body: JSON.stringify({ backup: data }) });
    operationId.current = newId(); setPreview(result);
  }
  async function download(event: FormEvent) {
    event.preventDefault(); setError('');
    if (password !== repeatPassword) { setError('Girdiğiniz iki yedek şifresi eşleşmiyor.'); return; }
    setBusy('download');
    try {
      const data = await api<PayrollBackup>('/api/backups');
      const encrypted = await encryptBackup(data, password);
      const url = URL.createObjectURL(new Blob([encrypted], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = `pars-personel-${data.exportedAt.replace(/[:.]/g, '-')}.parsbackup`;
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 15_000);
      setPassword(''); setRepeatPassword(''); onNotice('Şifreli yedek dosyası indirmeye hazırlandı.');
      try {
        const recorded = await api<{ lastExportedAt: string; lastExportedBy: string }>('/api/backups/status', { method: 'POST' });
        setStatus((prev) => prev ? { ...prev, lastExportedAt: recorded.lastExportedAt, lastExportedBy: recorded.lastExportedBy } : prev);
        onExported?.(recorded.lastExportedAt);
      } catch { /* ignore metadata failure after successful download */ }
    } catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  }
  async function inspectFile(event: FormEvent) {
    event.preventDefault(); if (!file) return;
    setError(''); setBusy('inspect'); resetPreview(); setCandidate(null);
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error('Şifreli yedek dosyası en fazla 6 MB olabilir.');
      const data = await decryptBackup(await file.text(), filePassword);
      setFilePassword(''); await checkBackup(data, file.name);
    } catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  }
  async function inspectRecovery(id: string, createdAt: string) {
    setError(''); setBusy(id); resetPreview(); setCandidate(null); setFile(null); setFilePassword('');
    if (fileInput.current) fileInput.current.value = '';
    try { await checkBackup(await api<PayrollBackup>(`/api/backups/history/${id}`), `${dateTime(createdAt)} · otomatik geri dönüş noktası`); }
    catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  }
  async function recheck() {
    if (!candidate) return; setBusy('inspect'); setError('');
    try { await checkBackup(candidate, sourceLabel); }
    catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  }
  async function restore(event: FormEvent) {
    event.preventDefault();
    if (!candidate || !preview || !checked || confirmation !== 'GERİ YÜKLE' || !operationId.current) return;
    setBusy('restore'); setError('');
    try {
      const result = await api<{ operationId: string }>('/api/backups/restore', { method: 'POST', body: JSON.stringify({ backup: candidate, digest: preview.digest, expectedRevision: preview.expectedRevision, operationId: operationId.current, confirmation }) });
      window.location.assign(`/?view=backups&restored=${encodeURIComponent(result.operationId)}`);
    } catch (error) {
      setError(message(error));
      if (error instanceof ClientApiError && error.status === 409) resetPreview();
      setBusy('');
    }
  }

  if (!authenticated) return <section className="panel empty-state"><Archive size={32}/><h3>Yedekleme için giriş yapın</h3><p>Tam yedeklere yalnızca yönetici hesabınız erişebilir.</p></section>;
  const restoredId = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('restored') : null;
  const restored = !!status?.recoveryPoints.some(point => point.id === restoredId);
  const total = status?.counts.reduce((n, row) => n + row.count, 0) ?? 0;
  const changes = preview?.differences.reduce((n, row) => n + row.added + row.changed + row.removed, 0) ?? 0;
  return <div className="backup-workspace">
    {restored && <div className="backup-success" role="status"><Check size={20}/><div><strong>Geri yükleme tamamlandı.</strong><p>Uygulama geri getirilen verilerle yenilendi. İşlem öncesindeki kayıtlar aşağıdaki geri dönüş noktasında saklanıyor.</p></div></div>}
    <section className="panel backup-summary"><div className="backup-summary-title"><span className="backup-symbol"><ShieldCheck size={25}/></span><div><h2>Tüm kayıtlar, tek yedekte.</h2><p>Tüm aylar, pasif personeller ve iptal edilen kayıtlar dahil.</p></div><button className="icon-btn" aria-label="Yedekleme bilgilerini yenile" disabled={loading || !!busy} onClick={() => void load()}><RefreshCw size={18} className={loading ? 'spin' : ''}/></button></div>
      {loading ? <div className="backup-loading" role="status"><LoaderCircle className="spin" size={17}/> Kayıt sayıları yükleniyor…</div> : status && <><div className="backup-counts">{[['Personel', status.counts.find(row => row.table === 'employees')?.count ?? 0], ['Maaş dönemi', status.counts.find(row => row.table === 'payroll_periods')?.count ?? 0], ['Toplam kayıt', total]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{count(Number(value))}</strong></div>)}</div><details className="backup-coverage"><summary>Yedeğin kapsamını göster</summary><div>{status.counts.map(row => <p key={row.table}><span>{TABLE_LABELS[row.table as TableName]}</span><strong>{count(row.count)}</strong></p>)}</div></details></>}
      <p className="backup-footnote">
        {status?.lastExportedAt
          ? <>Son şifreli yedek: <strong>{dateTime(status.lastExportedAt)}</strong>{status.lastExportedBy ? ` (${status.lastExportedBy})` : ''}. </>
          : <>Henüz şifreli yedek indirilmedi — her ay maaşlar kapandığında yedek almanız önerilir. </>}
        Yönetici erişimi ve giriş ayarları korunur. Tam veri sınırı: 4 MB / 40.000 kayıt.
      </p>
    </section>
    {error && <div className="error-banner" role="alert"><CircleAlert size={19}/><span>{error}</span></div>}
    <div className="backup-grid">
      <section className="panel backup-card"><div className="backup-card-heading"><Download size={21}/><div><p className="eyebrow">01 · YEDEĞİ İNDİR</p><h2>Şifreli tam yedek</h2></div></div><p className="backup-copy">Kayıtlarınızı bir dosyada saklayın. Dosyayı geri getirmek için belirlediğiniz şifre gerekecek.</p>
        <form onSubmit={download}><label className="form-field">Yedek şifresi<input type="password" autoComplete="new-password" minLength={10} maxLength={256} required value={password} disabled={!!busy} onChange={e => setPassword(e.target.value)} placeholder="En az 10 karakter"/></label><label className="form-field">Şifreyi tekrar girin<input type="password" autoComplete="new-password" minLength={10} maxLength={256} required value={repeatPassword} disabled={!!busy} onChange={e => setRepeatPassword(e.target.value)}/></label>
          <p className="backup-key-note"><KeyRound size={15}/><span>Şifreyi güvenli bir yerde saklayın. Unutulursa yedek açılamaz. Şifre sunucuya gönderilmez.</span></p><button className="btn primary" disabled={!!busy || !password || !repeatPassword}>{busy === 'download' ? <LoaderCircle className="spin" size={17}/> : <Download size={17}/>} {busy === 'download' ? 'Yedek hazırlanıyor…' : 'Şifreli yedeği indir'}</button></form>
      </section>
      <section className="panel backup-card"><div className="backup-card-heading"><Upload size={21}/><div><p className="eyebrow">02 · GERİ GETİR</p><h2>Yedeği kontrol et</h2></div></div><p className="backup-copy">Bir yedek seçin. Önce içeriği doğrulanır ve mevcut kayıtlarla farkları gösterilir.</p>
        <form onSubmit={inspectFile}><label className="form-field">Yedek dosyası (.parsbackup)<input ref={fileInput} type="file" accept=".parsbackup,application/json" required disabled={!!busy} onChange={e => { setFile(e.target.files?.[0] ?? null); setFilePassword(''); setCandidate(null); setSourceLabel(''); resetPreview(); setError(''); }}/></label>{file && <p className="backup-file-size">Dosya boyutu: {size(file.size)}</p>}
          <label className="form-field">Bu dosyanın şifresi<input type="password" autoComplete="off" minLength={10} maxLength={256} required value={filePassword} disabled={!!busy} onChange={e => setFilePassword(e.target.value)}/></label><p className="backup-key-note"><FileCheck2 size={15}/><span>Bu adım kayıtları değiştirmez. Geri yükleme için ayrıca onayınız istenir.</span></p><button className="btn secondary" disabled={!!busy || !file || !filePassword}>{busy === 'inspect' ? <LoaderCircle className="spin" size={17}/> : <FileCheck2 size={17}/>} Yedeği kontrol et</button></form>
      </section>
    </div>
    {candidate && !preview && !busy && <section className="panel backup-recheck"><p>Yedek içeriği hazır. Güncel farkları görmek için yeniden kontrol edin.</p><button className="btn secondary" onClick={() => void recheck()}><RefreshCw size={16}/> Yeniden kontrol et</button></section>}
    {preview && <section ref={previewPanel} className="panel backup-preview" aria-labelledby="backup-preview-title"><div className="panel-header"><div><p className="eyebrow">GERİ YÜKLEME ÖNİZLEMESİ</p><h2 id="backup-preview-title">Kayıt farklarını inceleyin</h2><p>{sourceLabel}</p></div><span className="status-tag">{changes ? `${count(changes)} kayıt farkı` : 'Kayıtlar eşleşiyor'}</span></div><div className="backup-preview-info"><p><strong>Yedek tarihi:</strong> {dateTime(preview.exportedAt)} (İstanbul)</p><p><strong>Kapsam:</strong> {count(preview.people)} personel · {count(preview.months.length)} maaş dönemi{preview.months.length > 0 ? ` · ${preview.months[0]} – ${preview.months[preview.months.length - 1]}` : ''}</p></div>
      <div className="table-scroll"><table className="employee-table backup-diff"><thead><tr><th>Kayıt türü</th><th>Mevcut</th><th>Yedekte</th><th>Eklenecek</th><th>Değişecek</th><th>Kaldırılacak</th></tr></thead><tbody>{preview.differences.map(row => <tr key={row.table}><td>{TABLE_LABELS[row.table]}</td><td>{count(row.current)}</td><td>{count(row.incoming)}</td><td>{count(row.added)}</td><td>{count(row.changed)}</td><td className={row.removed ? 'backup-removed' : ''}>{count(row.removed)}</td></tr>)}</tbody></table></div>
      <form className="backup-confirm" onSubmit={restore}><div className="backup-restore-notice"><CircleAlert size={19}/><p><strong>Mevcut iş kayıtları yedekteki verilerle değiştirilecek.</strong> Yedekte bulunmayan kayıtlar kaldırılır. İşlemden hemen önce otomatik geri dönüş noktası oluşturulur.</p></div><label className="backup-check"><input type="checkbox" checked={checked} disabled={!!busy} onChange={e => setChecked(e.target.checked)}/><span>Farkları inceledim ve bu yedeğin tüm kayıtları değiştirmesini onaylıyorum.</span></label><label className="form-field">Onaylamak için GERİ YÜKLE yazın<input value={confirmation} autoComplete="off" disabled={!!busy} onChange={e => setConfirmation(e.target.value)} placeholder="GERİ YÜKLE"/></label><div className="backup-confirm-actions"><button className="btn backup-restore-btn" disabled={!!busy || !checked || confirmation !== 'GERİ YÜKLE'}>{busy === 'restore' ? <LoaderCircle className="spin" size={17}/> : <History size={17}/>} {busy === 'restore' ? 'Geri yükleniyor…' : 'Onayla ve geri yükle'}</button><button type="button" className="btn secondary" disabled={!!busy} onClick={() => { setCandidate(null); resetPreview(); }}>Vazgeç</button></div></form>
    </section>}
    <section className="panel backup-history"><div className="panel-header"><div><h2><History size={18}/> Otomatik geri dönüş noktaları</h2><p>Her geri yüklemeden hemen önceki veriler burada saklanır. Son 20 işlem gösterilir.</p></div></div>{status?.recoveryPoints.length ? <div className="backup-history-list">{status.recoveryPoints.map(point => <div key={point.id}><span className="backup-history-icon"><Archive size={20}/></span><div><strong>{dateTime(point.createdAt)}</strong><small>Geri yükleme öncesi tüm kayıtlar · {size(point.byteCount)}</small></div><button className="btn secondary" disabled={!!busy} onClick={() => void inspectRecovery(point.id, point.createdAt)}>{busy === point.id ? <LoaderCircle className="spin" size={16}/> : <FileCheck2 size={16}/>} Bu noktayı incele</button></div>)}</div> : <div className="backup-history-empty"><History size={23}/><p>{loading ? 'Geri dönüş noktaları yükleniyor…' : status ? 'Henüz geri yükleme yapılmadı. İlk işlemde otomatik olarak oluşturulur.' : 'Geri dönüş noktalarına ulaşılamıyor. Bilgileri yenileyin.'}</p></div>}</section>
  </div>;
}
