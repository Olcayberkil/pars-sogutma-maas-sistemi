import type { PayrollReport } from './report-model';
import type { PayrollRow, SettlementEntry } from './monthly-types';
import { ABSENCE_DAY_DIVISOR } from './absence-calculation.ts';
import { durationLabel, labelMonth } from './monthly-payroll';
import { rateDescription } from './internal-rate';

export type SimpleSlipLine = {
  label: string;
  amountKurus: number | null;
  note: string;
  bold?: boolean;
};

export type SimplePersonSlip = {
  employeeName: string;
  monthLabel: string;
  lines: SimpleSlipLine[];
};

const methodLabels: Record<'bank' | 'cash' | 'other', string> = { bank: 'Banka', cash: 'Nakit', other: 'Diğer' };

export function buildSimpleSlipLines(row: PayrollRow, transactions: SettlementEntry[]): SimpleSlipLine[] {
  const active = transactions.filter((t) => t.rowId === row.id && !t.voidedAt);
  const advances = active.filter((t) => t.kind === 'advance');
  const payments = active.filter((t) => t.kind === 'payment');
  const bankPay = payments.filter((t) => t.method === 'bank');
  const cashPay = payments.filter((t) => t.method === 'cash');
  const otherPay = payments.filter((t) => t.method === 'other');

  const sumOf = (list: SettlementEntry[]) => list.reduce((s, e) => s + e.amountKurus, 0);
  const bankKurus = sumOf(bankPay);
  const cashKurus = sumOf(cashPay);
  const otherKurus = sumOf(otherPay);
  const refs = (list: SettlementEntry[]) => [...new Set(list.map((e) => e.reference.trim()).filter(Boolean))].join(', ');
  const advanceMethods = [...new Set(advances.map((e) => methodLabels[e.method]))].join(' · ');

  const lines: SimpleSlipLine[] = [];
  lines.push({ label: 'Maaş', amountKurus: row.monthlyNetKurus, note: row.notes || '' });

  if (row.absenceDays > 0 || (row.absenceDeductionKurus ?? 0) > 0) {
    const daysText = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(row.absenceDays);
    lines.push({
      label: 'Maaş kesintisi',
      amountKurus: row.absenceDeductionKurus === null ? null : -row.absenceDeductionKurus,
      note: `${daysText} günlük kesinti`,
    });
  }

  if (row.internalMinutes > 0 || (row.internalAmountKurus ?? 0) > 0) {
    lines.push({
      label: 'Şirket içi mesai',
      amountKurus: row.internalAmountKurus,
      note: `${durationLabel(row.internalMinutes)} · ${rateDescription(row)}`,
    });
  }

  if (row.fieldDays > 0 || row.fieldAmountKurus > 0) {
    lines.push({
      label: 'Saha mesaisi',
      amountKurus: row.fieldAmountKurus,
      note: `${row.fieldDays} gün`,
    });
  }

  if (row.bonusKurus > 0) {
    lines.push({ label: 'Prim / ek ödeme', amountKurus: row.bonusKurus, note: '' });
  }

  lines.push({ label: 'Toplam hakediş', amountKurus: row.totalKurus, note: '', bold: true });

  if (row.advanceKurus > 0) {
    lines.push({
      label: 'Avans',
      amountKurus: row.advanceKurus,
      note: advanceMethods || 'Avans',
    });
  }

  if (bankKurus > 0) {
    lines.push({
      label: 'Hesaba yatan',
      amountKurus: bankKurus,
      note: refs(bankPay),
    });
  }

  if (cashKurus > 0) {
    lines.push({
      label: 'Nakit ödeme',
      amountKurus: cashKurus,
      note: refs(cashPay),
    });
  }

  if (otherKurus > 0) {
    lines.push({
      label: 'Diğer ödeme',
      amountKurus: otherKurus,
      note: refs(otherPay),
    });
  }

  if ((row.remainingKurus ?? 0) > 0) {
    lines.push({ label: 'Kalan ödeme', amountKurus: row.remainingKurus, note: 'Ödenecek bakiye', bold: true });
  } else if ((row.overpaidKurus ?? 0) > 0) {
    lines.push({ label: 'Fazla ödeme', amountKurus: row.overpaidKurus, note: 'Fazla ödenen tutar', bold: true });
  }

  return lines;
}

export async function buildSimpleSlipExcel(month: string, rows: PayrollRow[], transactions: SettlementEntry[]) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = 'Pars Soğutma';
  book.created = new Date();
  const monthText = labelMonth(month);
  const usedNames = new Set<string>();

  for (const row of rows) {
    const rawName = row.employeeName.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 28) || 'Personel';
    let sheetName = rawName;
    let suffix = 2;
    while (usedNames.has(sheetName.toLocaleLowerCase('tr-TR'))) {
      sheetName = `${rawName.slice(0, 25)} ${suffix++}`;
    }
    usedNames.add(sheetName.toLocaleLowerCase('tr-TR'));

    const sheet = book.addWorksheet(sheetName, {
      pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
    });
    sheet.columns = [
      { width: 28 },
      { width: 22 },
      { width: 34 },
    ];

    // Row 1: Merged dark navy banner matching reference layout
    sheet.mergeCells('A1:C1');
    const titleCell = sheet.getCell('A1');
    titleCell.value = `PERSONEL ÖDEME TABLOSU – ${row.employeeName.toLocaleUpperCase('tr-TR')} (${monthText.toLocaleUpperCase('tr-TR')})`;
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4365' } };
    titleCell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 13 };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(1).height = 28;

    // Row 2: Column headers (blue bar)
    const headerRow = sheet.addRow(['Açıklama', 'Tutar', 'Not']);
    headerRow.height = 22;
    headerRow.eachCell((cell, col) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.alignment = { horizontal: col === 2 ? 'right' : 'left', vertical: 'middle' };
    });

    const lines = buildSimpleSlipLines(row, transactions);
    lines.forEach((line, idx) => {
      const value = line.amountKurus === null ? 'Hesaplanamıyor' : line.amountKurus / 100;
      const excelRow = sheet.addRow([line.label, value, line.note]);
      excelRow.height = 21;
      const fillArgb = line.bold ? 'FFE2EFDA' : idx % 2 === 1 ? 'FFF7FBF4' : 'FFFFFFFF';
      excelRow.eachCell((cell, col) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
        cell.font = { bold: Boolean(line.bold), size: 11, color: { argb: 'FF111827' } };
        cell.alignment = { horizontal: col === 2 ? 'right' : 'left', vertical: 'middle' };
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFD9E2EC' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
        if (col === 2 && typeof value === 'number') {
          cell.numFmt = '#,##0.00 "TL"';
        }
      });
    });
  }

  return book.xlsx.writeBuffer();
}

export async function buildSimpleSlipPdf(month: string, rows: PayrollRow[], transactions: SettlementEntry[], fontBase64?: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  if (!fontBase64) {
    const response = await fetch('/fonts/DejaVuSans.ttf');
    if (!response.ok) throw new Error('PDF yazı tipi yüklenemedi. Tekrar deneyin.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    fontBase64 = btoa(binary);
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('Pars.ttf', fontBase64);
  doc.addFont('Pars.ttf', 'Pars', 'normal');
  doc.setFont('Pars');
  const monthText = labelMonth(month);
  doc.setProperties({ title: `Pars Soğutma · Personel Ödeme Tablosu (${monthText})`, author: 'Pars Soğutma' });

  rows.forEach((row, index) => {
    if (index > 0) doc.addPage();
    const lines = buildSimpleSlipLines(row, transactions);

    // Dark navy title banner
    doc.setFillColor(27, 67, 101);
    doc.rect(14, 16, 182, 12, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.text(`PERSONEL ÖDEME TABLOSU – ${row.employeeName.toLocaleUpperCase('tr-TR')}`, 105, 23.5, { align: 'center' });

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    doc.text(`Pars Soğutma · ${monthText}${row.department ? ` · ${row.department}` : ''}`, 14, 34);

    autoTable(doc, {
      startY: 38,
      head: [['Açıklama', 'Tutar', 'Not']],
      body: lines.map((line) => [
        line.label,
        line.amountKurus === null ? 'Hesaplanamıyor' : `${number(line.amountKurus / 100)} TL`,
        line.note,
      ]),
      theme: 'grid',
      styles: { font: 'Pars', fontStyle: 'normal', fontSize: 10, cellPadding: 3.5, textColor: [17, 24, 39], lineColor: [217, 226, 236] },
      headStyles: { fillColor: [68, 114, 196], textColor: [255, 255, 255], fontStyle: 'normal' },
      columnStyles: {
        0: { cellWidth: 62 },
        1: { cellWidth: 48, halign: 'right' },
        2: { cellWidth: 72 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body') {
          const line = lines[hookData.row.index];
          if (line?.bold) {
            hookData.cell.styles.fillColor = [226, 239, 218];
          } else if (hookData.row.index % 2 === 1) {
            hookData.cell.styles.fillColor = [247, 251, 244];
          }
        }
      },
      margin: { left: 14, right: 14 },
    });
  });

  return doc.output('arraybuffer');
}

export type EmployeeContact = { phone: string; iban: string };

export async function buildBankPaymentListExcel(
  month: string,
  rows: PayrollRow[],
  transactions: SettlementEntry[],
  contacts: Record<string, EmployeeContact>,
) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = 'Pars Soğutma';
  book.created = new Date();
  const monthText = labelMonth(month);

  const sheet = book.addWorksheet('Banka Ödeme Listesi', {
    views: [{ state: 'frozen', ySplit: 2 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.columns = [
    { width: 28 },
    { width: 16 },
    { width: 18 },
    { width: 34 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];

  sheet.mergeCells('A1:H1');
  const banner = sheet.getCell('A1');
  banner.value = `PARS SOĞUTMA – BANKA ÖDEME LİSTESİ (${monthText.toLocaleUpperCase('tr-TR')})`;
  banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4365' } };
  banner.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 13 };
  banner.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  const head = sheet.addRow(['Ad Soyad', 'Bölüm', 'Telefon', 'IBAN', 'Toplam Hakediş', 'Banka Ödemesi', 'Nakit Ödemesi', 'Kalan Ödeme']);
  head.height = 24;
  head.eachCell((cell, col) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { horizontal: col >= 5 ? 'right' : 'left', vertical: 'middle' };
  });

  let sumEarned = 0;
  let sumBank = 0;
  let sumCash = 0;
  let sumRemaining = 0;
  let anyUnknown = false;

  rows.forEach((row, idx) => {
    const activeTx = transactions.filter((t) => t.rowId === row.id && !t.voidedAt);
    const bankKurus = activeTx.filter((t) => t.method === 'bank').reduce((s, t) => s + t.amountKurus, 0);
    const cashKurus = activeTx.filter((t) => t.method === 'cash').reduce((s, t) => s + t.amountKurus, 0);
    const contact = contacts[row.employeeId] || { phone: '', iban: '' };
    if (row.totalKurus === null || row.remainingKurus === null) anyUnknown = true;
    else {
      sumEarned += row.totalKurus;
      sumRemaining += row.remainingKurus;
    }
    sumBank += bankKurus;
    sumCash += cashKurus;

    const r = sheet.addRow([
      row.employeeName,
      row.department || '',
      contact.phone || '',
      contact.iban ? contact.iban.replace(/\s+/g, '') : '',
      row.totalKurus === null ? 'Hesaplanamıyor' : row.totalKurus / 100,
      bankKurus / 100,
      cashKurus / 100,
      row.remainingKurus === null ? 'Hesaplanamıyor' : row.remainingKurus / 100,
    ]);
    r.height = 21;
    r.eachCell((cell, col) => {
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F8FC' } };
      cell.alignment = { horizontal: col >= 5 ? 'right' : 'left', vertical: 'middle' };
      if (col >= 5 && typeof cell.value === 'number') cell.numFmt = '#,##0.00 "TL"';
    });
  });

  const totalRow = sheet.addRow([
    'GENEL TOPLAM',
    `${rows.length} personel`,
    '',
    '',
    anyUnknown ? 'Eksik ücret var' : sumEarned / 100,
    sumBank / 100,
    sumCash / 100,
    anyUnknown ? 'Eksik ücret var' : sumRemaining / 100,
  ]);
  totalRow.height = 24;
  totalRow.eachCell((cell, col) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
    cell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: col >= 5 ? 'right' : 'left', vertical: 'middle' };
    if (col >= 5 && typeof cell.value === 'number') cell.numFmt = '#,##0.00 "TL"';
  });

  return book.xlsx.writeBuffer();
}

const dateTime = (iso: string) => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(iso));
const number = (n: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const amount = (n: number | null) => n === null ? 'Hesaplanamıyor' : `${number(n / 100)} TL`;
const notes = ['Net maaş takip raporudur; resmî bordro veya ödeme dekontu değildir.', `Ücretli izin kesintisizdir. Kesinti = net maaş / ${ABSENCE_DAY_DIVISOR} × kesintili gün (yarım gün: 0,5); net maaşı aşmaz.`, 'Katsayılı mesai: net maaş / aylık esas saat × katsayı × süre. Tutar her kayıt sonunda kuruşa yuvarlanır.', 'Avans, toplam ödenene bir kez dahildir. Kalan ve fazla ödeme personel bazında ayrı toplanır.', 'İptal kayıtları toplamları etkilemez. Dönem dışı bırakılan personeller rapora dahil değildir.', 'Maaş ayı ile gerçek ödeme tarihi farklı olabilir. Ayrıntılar kayıtların son durumunu gösterir.'];
const metadata = (r: PayrollReport) => [
  ['Maaş ayı', r.month], ['Kapsam', r.scope], ['Dönem', r.status === 'locked' ? 'Maaşlar kilitli; ödemeler değişebilir' : 'Açık dönem / taslak'],
  ['Dönem sürümü', String(r.version)], ['Veri alındı (İstanbul)', dateTime(r.loadedAt)], ['İptal kayıtları', r.includeVoided ? 'Ayrıntılarda gösterilir' : 'Gösterilmez'],
  ['Personel sayısı', String(r.summary.personCount)], ['Kesintili gün / kesinti', `${new Intl.NumberFormat('tr-TR').format(r.absenceDays)} gün / ${amount(r.absenceDeductionKurus)}`], ['Hakediş', amount(r.summary.earnedKurus)], ['Avans', amount(r.summary.advanceKurus)], ['Maaş ödemesi', amount(r.summary.salaryPaymentsKurus)], ['Toplam ödenen', amount(r.summary.totalPaidKurus)], ['Kalan', amount(r.summary.remainingKurus)], ['Fazla ödeme', amount(r.summary.overpaidKurus)], ['Ücreti eksik personel', String(r.summary.missingCount)],
];

export async function buildExcel(r: PayrollReport) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = 'Pars Soğutma'; book.created = new Date(r.loadedAt);
  const info = book.addWorksheet('Rapor bilgisi');
  info.columns = [{ width: 32 }, { width: 95 }];
  info.addRow(['PARS SOĞUTMA', 'Aylık personel ve maaş raporu']);
  metadata(r).forEach(row => info.addRow(row));
  info.addRow([]); notes.forEach(note => info.addRow(['Açıklama', note]));
  info.eachRow(row => { row.alignment = { vertical: 'top', wrapText: true }; row.height = 30; });
  for (const table of r.tables) {
    const sheet = book.addWorksheet(table.title, { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    sheet.columns = table.headers.map((header, i) => ({ header, width: i === 0 ? 28 : /Not|gerekçe/.test(header) ? 45 : 22 }));
    // Explicit scalar values: text beginning with =,+,-,@ remains literal text, never an Excel formula.
    table.rows.forEach(row => sheet.addRow(row));
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: table.headers.length } };
    table.moneyColumns.forEach(i => { sheet.getColumn(i + 1).numFmt = '#,##0.00'; });
    sheet.eachRow((row, i) => { row.alignment = { vertical: 'top', wrapText: true }; if (i > 1 && i % 2 === 0) row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F6F8' } }; }); });
    sheet.pageSetup.printTitlesRow = '1:1';
  }
  book.eachSheet(sheet => { const row = sheet.getRow(1); row.height = 30; row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2438' } }; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }; cell.alignment = { wrapText: true, vertical: 'middle' }; }); });
  return book.xlsx.writeBuffer();
}

export async function buildPdf(r: PayrollReport, fontBase64?: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  if (!fontBase64) {
    const response = await fetch('/fonts/DejaVuSans.ttf');
    if (!response.ok) throw new Error('PDF yazı tipi yüklenemedi. Tekrar deneyin.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    fontBase64 = btoa(binary);
  }
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('Pars.ttf', fontBase64); doc.addFont('Pars.ttf', 'Pars', 'normal'); doc.setFont('Pars');
  doc.setProperties({ title: `Pars Soğutma · ${r.month} maaş raporu`, author: 'Pars Soğutma' });
  const heading = (title: string) => { doc.setTextColor(11,36,56); doc.setFontSize(17); doc.text('PARS SOĞUTMA', 14, 17); doc.setFontSize(11); doc.text(title,14,25); };
  heading(`${r.month} · Aylık personel ve maaş raporu`);
  autoTable(doc, { startY: 32, body: metadata(r), theme: 'striped', styles: { font: 'Pars', fontStyle: 'normal', fontSize: 9, cellPadding: 2 }, columnStyles: { 0: { cellWidth: 65 } }, margin: { bottom: 35 } });
  doc.setFontSize(8);
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  notes.forEach(note => { const lines = doc.splitTextToSize(note, 265); if (y + lines.length * 4 > 190) { doc.addPage(); y = 20; } doc.text(lines, 14, y); y += lines.length * 4 + 2; });
  for (const table of r.tables) {
    doc.addPage(); heading(`${r.month} · ${table.title}`);
    autoTable(doc, { startY: 32, head: [table.headers], body: table.rows.length ? table.rows.map(row => row.map((value,i) => typeof value === 'number' && table.moneyColumns.includes(i) ? number(value) : typeof value === 'number' ? new Intl.NumberFormat('tr-TR').format(value) : String(value))) : [['Kayıt yok', ...table.headers.slice(1).map(() => '')]],
      theme: 'striped', styles: { font: 'Pars', fontStyle: 'normal', fontSize: 8, cellPadding: 2, overflow: 'linebreak' }, headStyles: { fillColor: [11,36,56], fontStyle: 'normal' }, margin: { top: 16, bottom: 17 }, rowPageBreak: 'avoid' });
  }
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page++) { doc.setPage(page); doc.setFont('Pars'); doc.setFontSize(7); doc.setTextColor(85); doc.text(`${r.month} · Sürüm ${r.version} · ${dateTime(r.loadedAt)} (İstanbul) · Özel`,14,202); doc.text(`${page} / ${count}`,280,202,{align:'right'}); }
  return doc.output('arraybuffer');
}

export function downloadReport(bytes: ArrayBuffer | Uint8Array, mime: string, filename: string) {
  const copy = new Uint8Array(bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes));
  const url = URL.createObjectURL(new Blob([copy], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
