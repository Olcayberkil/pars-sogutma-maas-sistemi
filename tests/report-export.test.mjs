import './test-runtime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { calculateMonthly } from '../lib/monthly-payroll.ts';
import { createReport } from '../lib/report-model.ts';
import { buildExcel, buildPdf } from '../lib/report-export.ts';
import ExcelJS from 'exceljs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const qaDir = process.env.REPORT_QA_DIR || mkdtempSync(join(tmpdir(), 'pars-reports-'));
if (!process.env.REPORT_QA_DIR) process.on('exit', () => rmSync(qaDir, {recursive:true, force:true}));
const raw = { id:'row1', month:'2026-11', employeeId:'employee1', employeeName:'QA Şule Işık ÇÖĞÜ', department:'Üretim', hireDate:'2020-01-01', monthlyNetKurus:3500000, internalRateKurus:15000, fieldDayRateKurus:100000, bonusKurus:100000, included:true, notes:'' };
const entry = {id:'e1',rowId:'row1',month:raw.month,workDate:'2026-11-01',kind:'field',minutes:0,note:'=HYPERLINK("test")',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:raw.employeeName,employeeId:raw.employeeId};
const payment = { id:'p1',month:raw.month,rowId:'row1',employeeId:raw.employeeId,employeeName:raw.employeeName,kind:'advance',amountKurus:500000,paidDate:'2026-10-31',method:'bank',reference:'@literal',note:'QA ödeme',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'' };
const transactions = [payment,{...payment,id:'void',amountKurus:9999999,voidedAt:'2026-11-02',voidReason:'Test iptali'}];
const calculated = calculateMonthly([raw,{...raw,id:'excluded',employeeId:'excluded',included:false},{...raw,id:'unknown',employeeId:'unknown',employeeName:'QA Ücreti eksik',monthlyNetKurus:null}], [entry],transactions);
const data = {month:raw.month,period:{month:raw.month,status:'locked',version:7,createdAt:'',updatedAt:'',lockedAt:'2026-11-02'},...calculated,transactions,eligibleEmployees:[],months:[raw.month]};
const stamp = '2026-11-04T10:00:00Z';
test('report filters snapshots; unknown remains unknown; cancellations never alter totals', () => {
  const all = createReport(data,'',false,stamp);
  assert.equal(all.rows.length,2); assert.equal(all.summary.earnedKurus,null); assert.equal(all.summary.totalPaidKurus,500000);
  const person = createReport(data,'employee1',true,stamp);
  assert.equal(person.summary.earnedKurus,3700000); assert.equal(person.summary.remainingKurus,3200000);
  assert.equal(person.tables[3].rows.length,2); assert.equal(createReport(data,'employee1',false,stamp).tables[3].rows.length,1);
  assert.throws(()=>createReport(data,'missing',false,stamp)); assert.throws(()=>createReport({...data,period:null},'',false,stamp));
});
test('xlsx round-trips numbers, Turkish text, literal user strings and explicit unknown cells', async () => {
  const bytes = await buildExcel(createReport(data,'',true,stamp));
  const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes);
  assert.equal(book.worksheets.length,7);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('A2').value,raw.employeeName);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('C2').value,35000);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('C3').value,'Hesaplanamıyor');
  assert.equal(book.getWorksheet('Mesai ayrıntıları').getCell('G2').value,entry.note);
  assert.equal(book.getWorksheet('Mesai ayrıntıları').getCell('G2').type,ExcelJS.ValueType.String);
  mkdirSync(qaDir,{recursive:true}); writeFileSync(join(qaDir,'qa.xlsx'),Buffer.from(bytes));
});
test('xlsx exports absence days, exact deductions and net entitlement as numbers', async () => {
  const absence = { id:'a1',rowId:'row1',month:raw.month,absenceDate:'2026-11-02',note:'QA ücret kesintisi',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:raw.employeeName,employeeId:raw.employeeId };
  const computed = calculateMonthly([raw],[entry],transactions,[absence]);
  const report = createReport({...data,...computed},'employee1',false,stamp);
  const bytes = await buildExcel(report); const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('D2').value,1);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('E2').value,1166.67);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('L2').value,35833.33);
  assert.equal(book.getWorksheet('İzin ve devamsızlık').getCell('D2').value,1166.67);
  assert.equal(book.getWorksheet('Ödeme özeti').getCell('F2').value,30833.33);
  if (process.env.REPORT_QA_DIR) {
    mkdirSync(qaDir,{recursive:true}); writeFileSync(join(qaDir,'qa-absence.xlsx'),Buffer.from(bytes));
    writeFileSync(join(qaDir,'qa-absence.pdf'),Buffer.from(await buildPdf(report,readFileSync('public/fonts/DejaVuSans.ttf').toString('base64'))));
  }
});
test('exports show the salary basis, personal multiplier and exact rounded overtime amounts', async () => {
  const coefficientRow={...raw,internalRateMode:'multiplier',internalMultiplierBps:15000,monthlyHours:225,internalRateKurus:null};
  const internal={...entry,kind:'internal',minutes:120};
  const computed=calculateMonthly([coefficientRow],[internal],transactions,[]);
  const report=createReport({...data,...computed},'employee1',false,stamp);
  const bytes=await buildExcel(report);const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);
  assert.equal(book.getWorksheet('Mesai ücret tarifesi').getCell('D2').value,225);
  assert.equal(book.getWorksheet('Mesai ücret tarifesi').getCell('E2').value,'×1,5');
  assert.equal(book.getWorksheet('Mesai ücret tarifesi').getCell('F2').value,155.56);
  assert.equal(book.getWorksheet('Mesai ücret tarifesi').getCell('G2').value,233.33);
  assert.equal(book.getWorksheet('Maaş ve mesai').getCell('H2').value,466.67);
  if(process.env.REPORT_QA_DIR){mkdirSync(qaDir,{recursive:true});writeFileSync(join(qaDir,'qa-multiplier.pdf'),Buffer.from(await buildPdf(report,readFileSync('public/fonts/DejaVuSans.ttf').toString('base64'))));}
});
test('PDF embeds Turkish font and paginates long detail tables', async () => {
  const report = createReport(data,'',true,stamp);
  report.tables[2].rows = Array.from({length:85},(_,i)=>[raw.employeeName,'2026-11-01','Saha / 1 gün','Süreden bağımsız',1000,'Geçerli',`QA ${i+1}: Türkçe açıklama, Ş Ç Ğ İ ı Ö Ü. `.repeat(8),'']);
  const bytes = await buildPdf(report,readFileSync('public/fonts/DejaVuSans.ttf').toString('base64'));
  assert.ok(Buffer.from(bytes).subarray(0,8).toString().startsWith('%PDF-'));
  mkdirSync(qaDir,{recursive:true}); writeFileSync(join(qaDir,'qa.pdf'),Buffer.from(bytes));
});

test('paid and half-day leave export numeric days, zero paid deduction and explicit types',async()=>{
 const leaves=[{id:'paid',rowId:'row1',month:raw.month,absenceDate:'2026-11-02',kind:'paid_leave',dayUnits:2,note:'QA ücretli',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:raw.employeeName,employeeId:raw.employeeId},{id:'half',rowId:'row1',month:raw.month,absenceDate:'2026-11-03',kind:'unpaid_leave',dayUnits:1,note:'QA yarım gün',version:1,voidedAt:null,voidReason:null,createdAt:'',updatedAt:'',employeeName:raw.employeeName,employeeId:raw.employeeId}];
 const computed=calculateMonthly([raw],[entry],transactions,leaves);const report=createReport({...data,...computed},'employee1',false,stamp);
 const bytes=await buildExcel(report);const book=new ExcelJS.Workbook();await book.xlsx.load(bytes);const sheet=book.getWorksheet('İzin ve devamsızlık');
 assert.equal(sheet.getCell('C2').value,1);assert.equal(sheet.getCell('D2').value,0);assert.equal(sheet.getCell('H2').value,'Ücretli izin');assert.equal(sheet.getCell('C3').value,.5);assert.equal(sheet.getCell('D3').value,583.33);assert.equal(sheet.getCell('H3').value,'Ücretsiz izin');assert.equal(book.getWorksheet('Maaş ve mesai').getCell('D2').value,.5);
 if(process.env.REPORT_QA_DIR){mkdirSync(qaDir,{recursive:true});writeFileSync(join(qaDir,'qa-leave.pdf'),Buffer.from(await buildPdf(report,readFileSync('public/fonts/DejaVuSans.ttf').toString('base64'))));}
});
