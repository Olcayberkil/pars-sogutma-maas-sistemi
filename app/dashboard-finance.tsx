"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Users, Wallet, HandCoins, CircleCheck, ArrowUpRight, RefreshCw, Clock3, MapPin, CalendarX2, ChevronRight, CircleAlert } from "lucide-react";
import { loadMonthlyData } from '@/lib/load-monthly-data';
import { currentMonth, money } from "@/lib/payroll";
import { labelMonth, durationLabel } from "@/lib/monthly-payroll";
import { dashboardOverview } from '@/lib/dashboard-overview';
import { summarizeSettlements } from "@/lib/settlement";
import type { MonthlyData } from "@/lib/monthly-types";

type DashboardView = "employees" | "payroll" | "overtime" | "payments" | "reports" | "absences" | "advances";

export default function DashboardFinance({ authenticated, activeCount, onNavigate }: { authenticated: boolean; activeCount: number | null; onNavigate: (view: DashboardView) => void }) {
  const [data, setData] = useState<MonthlyData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(authenticated);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let ignore = false;
    if (!authenticated) return;
    setLoading(true); setError("");
    loadMonthlyData(currentMonth()).then((result) => { if (!ignore) setData(result); }).catch((caught) => { if (!ignore) setError(caught instanceof Error ? caught.message : "Ödeme özeti yüklenemedi."); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [authenticated, refresh]);
  const summary = data?.period ? summarizeSettlements(data.rows) : null;
  const display = (value: number | null | undefined) => loading || error || !authenticated || !summary ? "—" : value === null || value === undefined ? "Ücret eksik" : money(value);
  const insights = !loading && !error && summary && data ? dashboardOverview(data.rows) : null;
  const amount = (value: number | null | undefined) => !insights || loading || error ? '—' : value === null || value === undefined ? 'Ücret eksik' : money(value);
  return <div className="dashboard-finance">
    <section className="stats-grid dashboard-stats" aria-label="Personel ve ödeme özeti">
      <DashboardStat label="Aktif personel" value={activeCount === null ? '—' : String(activeCount)} suffix="kişi" note="Ekibinizin güncel durumu" icon={<Users size={21}/>} onClick={() => onNavigate('employees')}/>
      <DashboardStat label="Aylık hakediş" value={display(summary?.earnedKurus)} note="Maaş, mesai, prim ve kesintiler" icon={<Wallet size={21}/>} onClick={() => onNavigate('payroll')}/>
      <DashboardStat label="Toplam ödenen" value={display(summary?.totalPaidKurus)} note="Avans ve maaş ödemeleri" icon={<HandCoins size={21}/>} onClick={() => onNavigate('payments')}/>
      <DashboardStat label="Kalan ödeme" value={display(summary?.remainingKurus)} note={summary?.missingCount ? `${summary.missingCount} personelin ücreti eksik` : 'Personel bazında kalan tutarlar'} icon={<CircleCheck size={21}/>} accent onClick={() => onNavigate('payments')}/>
    </section>
    {error && <div className="error-banner" role="alert"><CircleAlert size={18}/><span>{error}</span><button className="text-btn" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={14}/> Tekrar dene</button></div>}
    <div className="dashboard-insights">
      <section className="panel work-summary-panel">
        <div className="panel-header"><div><h2>Bu ayın çalışma özeti</h2><p>Gerçekleşen mesailer ve maaşa yansıyan günler</p></div><span className="insight-month">{labelMonth(currentMonth())}</span></div>
        <div className="work-summary-list">
          <button className="work-summary-row" onClick={() => onNavigate('overtime')}><span className="work-summary-icon internal"><Clock3 size={21}/></span><span className="work-summary-copy"><strong>Şirket içi mesai</strong><small>Kişiye özel mesai katsayısı</small></span><span className="work-summary-value"><strong>{insights && !loading && !error ? durationLabel(insights.internalMinutes) : '—'}</strong><small>{amount(insights?.internalKurus)}</small></span><ChevronRight size={16}/></button>
          <button className="work-summary-row" onClick={() => onNavigate('overtime')}><span className="work-summary-icon field"><MapPin size={21}/></span><span className="work-summary-copy"><strong>Saha çalışması</strong><small>Kayıt bazında girilen günlük tutar</small></span><span className="work-summary-value"><strong>{insights && !loading && !error ? `${insights.fieldDays} gün` : '—'}</strong><small>{amount(insights?.fieldKurus)}</small></span><ChevronRight size={16}/></button>
          <button className="work-summary-row" onClick={() => onNavigate('absences')}><span className="work-summary-icon absence"><CalendarX2 size={21}/></span><span className="work-summary-copy"><strong>Kesintili izin ve devamsızlık</strong><small>Ücretli izinler kesintiye dahil değil</small></span><span className="work-summary-value"><strong>{insights && !loading && !error ? `${insights.absenceDays.toLocaleString('tr-TR')} gün` : '—'}</strong><small>{amount(insights?.absenceKurus)}</small></span><ChevronRight size={16}/></button>
        </div>
        <div className="work-summary-footer"><span>Aylık primler <strong>{amount(insights?.bonusKurus)}</strong></span><button className="text-btn" onClick={() => onNavigate('payroll')}>Maaş listesini aç <ArrowUpRight size={15}/></button></div>
      </section>
      <section className="panel payment-progress-panel">
        <div className="panel-header"><div><h2>Ödeme durumu</h2><p>Bakiyesi kapanan personel sayısına göre</p></div><span className="progress-heading-icon"><CircleCheck size={20}/></span></div>
        <div className="payment-gauge" role="img" aria-label={insights?.completion === null || !insights ? 'Henüz ödeme durumu hesaplanmıyor' : `${insights.people} personelden ${insights.closed} kişinin bakiyesi kapandı. Yüzde ${insights.completion}.`}>
          <svg viewBox="0 0 220 125" aria-hidden="true"><path className="gauge-track" d="M 22 108 A 88 88 0 0 1 198 108" pathLength="100"/><path className="gauge-value" opacity={insights?.completion ? 1 : 0} d="M 22 108 A 88 88 0 0 1 198 108" pathLength="100" strokeDasharray={`${insights?.completion ?? 0} 100`}/></svg>
          <div className="gauge-label"><strong>{!insights || insights.completion === null ? '—' : `%${insights.completion}`}</strong><span>{insights?.people ? `${insights.closed} / ${insights.people} personel` : loading ? 'Yükleniyor…' : 'Henüz aylık kayıt yok'}</span></div>
        </div>
        <div className="payment-progress-note">{insights?.missingCount ? <><CircleAlert size={15}/>{insights.missingCount} personelin ücreti tamamlanmalı</> : insights?.knownOverpaidKurus ? <><CircleAlert size={15}/>Fazla ödeme: {money(insights.knownOverpaidKurus)}</> : insights?.people ? <><ShieldIcon/>{insights.closed === insights.people ? 'Tüm personellerin bakiyesi kapandı' : 'Kalan ödemeleri personel bazında takip edin'}</> : <span>Özeti görmek için bu ayın maaş listesini hazırlayın.</span>}</div>
        {Boolean(insights?.missingCount && insights.knownOverpaidKurus) && <p className="known-overpayment">Bilinen fazla ödeme: {money(insights!.knownOverpaidKurus)}</p>}
        <div className="payment-progress-footer"><div><span>Avans</span><strong>{amount(summary?.advanceKurus)}</strong></div><div><span>Maaş ödemesi</span><strong>{amount(summary?.salaryPaymentsKurus)}</strong></div></div>
      </section>
    </div>
  </div>;
}

function ShieldIcon() { return <CircleCheck size={15}/>; }

function DashboardStat({ label, value, suffix, note, icon, accent, onClick }: { label: string; value: string; suffix?: string; note: string; icon: ReactNode; accent?: boolean; onClick?: () => void }) {
  const content = <><div className="stat-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><div className={`stat-value ${value === "Ücret eksik" ? "missing-stat-value" : value.length > 13 ? "compact-stat-value" : ""}`} title={value}>{value}<small>{suffix}</small></div><p className="stat-note">{note}{onClick && <ArrowUpRight size={14}/>}</p></>;
  return onClick ? <button className={`stat-card ${accent ? "accent" : ""}`} onClick={onClick}>{content}</button> : <div className="stat-card">{content}</div>;
}
