import type { MonthlyData } from './monthly-types';
import { summarizeSettlements } from './settlement.ts';
import { baseHourlyKurus, multiplierInput } from './internal-rate.ts';
import { leaveDays, leaveLabels, normalizeLeave } from './leave-records.ts';

export type ReportCell = string | number;
export type ReportTable = { title: string; headers: string[]; rows: ReportCell[][]; moneyColumns: number[] };
const tl = (n: number | null): ReportCell => n === null ? 'Hesaplanamıyor' : n / 100;
export const paymentLabels = { unknown: 'Hesaplanamıyor', unpaid: 'Ödenmedi', partial: 'Kısmi ödeme', paid: 'Ödendi', overpaid: 'Fazla ödeme', none: 'Ödeme yok' };
const methods = { bank: 'Banka', cash: 'Nakit', other: 'Diğer' };

// One coherent, authorized monthly snapshot is shared by the screen and both exports.
export function createReport(data: MonthlyData, personId: string, includeVoided: boolean, loadedAt: string) {
  if (!data.period) throw new Error('Önce bu ayın maaş dönemini oluşturun.');
  const rows = data.rows.filter(r => r.included && (!personId || r.employeeId === personId));
  if (!rows.length) throw new Error('Seçimde raporlanacak personel bulunamadı.');
  const ids = new Set(rows.map(r => r.id));
  const entries = data.entries.filter(e => ids.has(e.rowId) && (includeVoided || !e.voidedAt));
  const transactions = data.transactions.filter(e => ids.has(e.rowId) && (includeVoided || !e.voidedAt));
  const summary = summarizeSettlements(rows);
  const absences = data.absences.filter(e => ids.has(e.rowId) && (includeVoided || !e.voidedAt));
  const absenceDays = rows.reduce((sum,r) => sum + r.absenceDays,0);
  const absenceDeductionKurus = rows.some(r => r.absenceDeductionKurus === null) ? null : rows.reduce((sum,r) => sum + (r.absenceDeductionKurus ?? 0),0);
  const tables: ReportTable[] = [
    { title: 'Maaş ve mesai', headers: ['Personel', 'Bölüm', 'Net maaş (TL)', 'Kesintili gün', 'Kesinti (TL)', 'İç mesai (dk)', 'Saat ücreti (TL)', 'İç mesai (TL)', 'Saha (gün)', 'Saha (TL)', 'Prim (TL)', 'Hakediş (TL)'], moneyColumns: [2,4,6,7,9,10,11], rows: rows.map(r => [r.employeeName, r.department, tl(r.monthlyNetKurus), r.absenceDays, tl(r.absenceDeductionKurus), r.internalMinutes, tl(r.internalRateKurus), tl(r.internalAmountKurus), r.fieldDays, tl(r.fieldAmountKurus), tl(r.bonusKurus), tl(r.totalKurus)]) },
    { title: 'Ödeme özeti', headers: ['Personel', 'Hakediş (TL)', 'Avans (TL)', 'Maaş ödemesi (TL)', 'Toplam ödenen (TL)', 'Kalan (TL)', 'Fazla ödeme (TL)', 'Durum'], moneyColumns: [1,2,3,4,5,6], rows: rows.map(r => [r.employeeName, tl(r.totalKurus), tl(r.advanceKurus), tl(r.salaryPaymentsKurus), tl(r.totalPaidKurus), tl(r.remainingKurus), tl(r.overpaidKurus), paymentLabels[r.paymentStatus]]) },
    { title: 'Mesai ayrıntıları', headers: ['Personel', 'Tarih', 'Tür', 'Süre (dk)', 'Tutar (TL)', 'Durum', 'Not', 'İptal gerekçesi'], moneyColumns: [4], rows: entries.map(e => [e.employeeName,e.workDate,e.kind === 'field' ? 'Saha / 1 gün' : 'Şirket içi',e.kind === 'field' ? 'Süreden bağımsız' : e.minutes,tl(e.amountKurus),e.voidedAt ? 'İptal' : 'Geçerli',e.note,e.voidReason || '']) },
    { title: 'Ödeme ayrıntıları', headers: ['Personel', 'Ödeme tarihi', 'Maaş ayı', 'Tür', 'Tutar (TL)', 'Yöntem', 'Durum', 'Referans / Not', 'İptal gerekçesi'], moneyColumns: [4], rows: transactions.map(e => [e.employeeName,e.paidDate,e.month,e.kind === 'advance' ? 'Avans' : 'Maaş ödemesi',tl(e.amountKurus),methods[e.method],e.voidedAt ? 'İptal' : 'Geçerli',[e.reference,e.note].filter(Boolean).join(' / '),e.voidReason || '']) },
    { title: 'İzin ve devamsızlık', headers: ['Personel','Tarih','Gün','Kesinti (TL)','Durum','Not','İptal gerekçesi','Tür'], moneyColumns:[3], rows:absences.map(e => [e.employeeName,e.absenceDate,leaveDays(e),e.voidedAt ? 'Toplama dahil değil' : tl(e.amountKurus),e.voidedAt ? 'İptal' : 'Geçerli',e.note,e.voidReason || '',leaveLabels[normalizeLeave(e).kind]]) },
    { title: 'Mesai ücret tarifesi', headers:['Personel','Hesaplama','Net maaş (TL)','Aylık esas saat','Katsayı','Saatlik maaş (TL)','Mesai saat ücreti (TL)'],moneyColumns:[2,5,6],rows:rows.map(r=>[r.employeeName,r.internalRateMode==='multiplier'?'Saatlik maaş × katsayı':'Sabit saat ücreti',tl(r.monthlyNetKurus),r.internalRateMode==='multiplier'?r.monthlyHours:'—',r.internalRateMode==='multiplier'?(r.internalMultiplierBps===null?'Bekleniyor':`×${multiplierInput(r.internalMultiplierBps)}`):'—',r.internalRateMode==='multiplier'?tl(baseHourlyKurus(r)):'—',tl(r.internalRateKurus)]) },
  ];
  return { month: data.month, version: data.period.version, status: data.period.status, scope: personId ? rows[0].employeeName : 'Tüm personeller', loadedAt, includeVoided, summary, absenceDays, absenceDeductionKurus, tables, rows };
}
export type PayrollReport = ReturnType<typeof createReport>;
