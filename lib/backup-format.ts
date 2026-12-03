import { z } from 'zod';
import { isDate, isMonth } from './monthly-payroll';
import { MAX_MONEY_KURUS } from './payroll';

export const BACKUP_SITE_ID = 'appgprj_6aeae738b8508191bdbe8a0073d09fe6';
export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;
export const MAX_BACKUP_FILE_BYTES = 6 * 1024 * 1024;
export const MAX_BACKUP_RECORDS = 40_000;
const id = z.string().min(1).max(200);
const date = z.string().refine(isDate);
const month = z.string().refine(isMonth);
// Empty timestamps exist in older imports; preserve them without changing history.
const time = z.union([z.literal(''), z.string().datetime({ offset: true })]);
const version = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const money = z.number().int().min(0).max(MAX_MONEY_KURUS);
const flag = z.union([z.literal(0), z.literal(1)]);
const wage = {
  monthly_net_kurus: money.nullable(), internal_rate_kurus: money.nullable(),
  internal_rate_mode: z.enum(['fixed', 'multiplier']),
  internal_multiplier_bps: z.number().int().min(1).max(1_000_000).nullable(),
  monthly_hours: z.number().int().min(1).max(744),
};
const entry = {
  id, row_id: id, month, note: z.string().max(4000), version,
  voided_at: time.nullable(), void_reason: z.string().max(4000).nullable(),
  created_at: time, updated_at: time,
};
export const tableSchemas = {
  employees: z.object({ id, full_name: z.string().min(1).max(400), department: z.string().max(400), hire_date: date, active: flag, phone: z.string().max(40).default(""), iban: z.string().max(40).default(""), notes: z.string().max(4000), version, mutation_key: id, created_at: time, updated_at: time }).strict(),
  wage_terms: z.object({ sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1), employee_id: id, effective_month: month, ...wage, created_at: time, actor_id: id }).strict(),
  audit_events: z.object({ id, employee_id: id, kind: z.string().min(1).max(200), actor_id: id, created_at: time }).strict(),
  payroll_periods: z.object({ month, status: z.enum(['open', 'locked']), version, mutation_key: id, created_at: time, updated_at: time, locked_at: time.nullable() }).strict(),
  payroll_rows: z.object({ id, month, employee_id: id, employee_name: z.string().min(1).max(400), department: z.string().max(400), hire_date: date, ...wage, field_day_rate_kurus: money, bonus_kurus: money, included: flag, notes: z.string().max(4000), created_at: time, updated_at: time }).strict(),
  overtime_entries: z.object({ ...entry, work_date: date, kind: z.enum(['internal', 'field']), minutes: z.number().int().min(0).max(1440), field_day_amount_kurus: z.number().int().positive().max(MAX_MONEY_KURUS).nullable().default(null) }).strict(),
  settlement_entries: z.object({ ...entry, kind: z.enum(['advance', 'payment']), amount_kurus: money, paid_date: date, method: z.enum(['bank', 'cash', 'other']), reference: z.string().max(400) }).strict(),
  absence_entries: z.object({ ...entry, absence_date: date, kind: z.enum(['absence', 'paid_leave', 'unpaid_leave']), day_units: z.union([z.literal(1), z.literal(2)]) }).strict(),
  payroll_audit: z.object({ id, month, action: z.string().min(1).max(200), detail: z.string().max(262_144), actor_id: id, created_at: time }).strict(),
};
export type TableName = keyof typeof tableSchemas;
// Code-owned names and columns are the only SQL identifiers used by restore.
export const TABLES = Object.keys(tableSchemas) as TableName[];
export const TABLE_LABELS: Record<TableName, string> = {
  employees: 'Personeller', wage_terms: 'Ücret geçmişi', audit_events: 'Personel işlem geçmişi',
  payroll_periods: 'Maaş dönemleri', payroll_rows: 'Aylık personel kayıtları', overtime_entries: 'Mesailer',
  settlement_entries: 'Avans ve ödemeler', absence_entries: 'İzin ve devamsızlıklar', payroll_audit: 'Maaş işlem geçmişi',
};
export const tableKey = (name: TableName) => name === 'wage_terms' ? 'sequence' : name === 'payroll_periods' ? 'month' : 'id';
export const tableColumns = (name: TableName) => Object.keys(tableSchemas[name].shape);
const tablesSchema = z.object({
  employees: tableSchemas.employees.array().max(MAX_BACKUP_RECORDS), wage_terms: tableSchemas.wage_terms.array().max(MAX_BACKUP_RECORDS),
  audit_events: tableSchemas.audit_events.array().max(MAX_BACKUP_RECORDS), payroll_periods: tableSchemas.payroll_periods.array().max(MAX_BACKUP_RECORDS),
  payroll_rows: tableSchemas.payroll_rows.array().max(MAX_BACKUP_RECORDS), overtime_entries: tableSchemas.overtime_entries.array().max(MAX_BACKUP_RECORDS),
  settlement_entries: tableSchemas.settlement_entries.array().max(MAX_BACKUP_RECORDS), absence_entries: tableSchemas.absence_entries.array().max(MAX_BACKUP_RECORDS),
  payroll_audit: tableSchemas.payroll_audit.array().max(MAX_BACKUP_RECORDS),
}).strict();
const schema = z.object({ format: z.literal('pars-payroll-backup'), version: z.union([z.literal(1), z.literal(2)]), siteId: z.literal(BACKUP_SITE_ID), exportedAt: z.string().datetime({ offset: true }), tables: tablesSchema }).strict();
export type PayrollBackup = z.infer<typeof schema>;
export type BackupRecord = Record<string, string | number | null>;
export const utf8Bytes = (value: string) => new TextEncoder().encode(value).byteLength;
export function emptyBackup(): PayrollBackup {
  return { format: 'pars-payroll-backup', version: 2, siteId: BACKUP_SITE_ID, exportedAt: new Date().toISOString(), tables: { employees: [], wage_terms: [], audit_events: [], payroll_periods: [], payroll_rows: [], overtime_entries: [], settlement_entries: [], absence_entries: [], payroll_audit: [] } };
}

export function validateBackup(value: unknown): PayrollBackup {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Yedek biçimi, sürümü veya kayıtları geçersiz. Yalnızca bu uygulamanın tam yedeği kullanılabilir.');
  const data = parsed.data;
  if (TABLES.reduce((n, name) => n + data.tables[name].length, 0) > MAX_BACKUP_RECORDS) throw new Error('Yedek en fazla 40.000 kayıt içerebilir.');
  if (utf8Bytes(JSON.stringify(data)) > MAX_BACKUP_BYTES) throw new Error('Tam yedek boyutu 4 MB sınırını aşıyor.');
  const sets = {} as Record<TableName, Set<string | number>>;
  for (const name of TABLES) {
    const records = data.tables[name] as BackupRecord[], key = tableKey(name);
    sets[name] = new Set();
    for (const row of records) {
      const value = row[key] as string | number;
      if (sets[name].has(value)) throw new Error(`${TABLE_LABELS[name]} içinde yinelenen kayıt var.`);
      sets[name].add(value);
    }
    records.sort((a, b) => typeof a[key] === 'number' ? Number(a[key]) - Number(b[key]) : String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0);
  }
  const linked = (set: TableName, value: string) => { if (!sets[set].has(value)) throw new Error('Yedekte ilişkili personel veya dönem kaydı eksik.'); };
  for (const row of [...data.tables.wage_terms, ...data.tables.audit_events]) linked('employees', row.employee_id);
  const payrollRows = new Map(data.tables.payroll_rows.map(row => [row.id, row]));
  const monthlyPeople = new Set<string>();
  for (const row of data.tables.payroll_rows) {
    linked('employees', row.employee_id); linked('payroll_periods', row.month);
    const key = JSON.stringify([row.month, row.employee_id]);
    if (monthlyPeople.has(key)) throw new Error('Bir personelin aynı ayda birden fazla maaş kaydı var.');
    monthlyPeople.add(key);
  }
  for (const row of data.tables.payroll_audit) linked('payroll_periods', row.month);
  for (const name of ['overtime_entries', 'settlement_entries', 'absence_entries'] as const) {
    const active = new Set<string>();
    for (const row of data.tables[name]) {
      if (payrollRows.get(row.row_id)?.month !== row.month) throw new Error('Yedekte personel ve maaş ayı bağlantıları uyuşmuyor.');
      if ('field_day_amount_kurus' in row && row.kind === 'internal' && row.field_day_amount_kurus !== null) throw new Error('Şirket içi mesai kaydında saha tutarı bulunamaz.');
      const date = 'work_date' in row ? row.work_date : 'absence_date' in row ? row.absence_date : row.paid_date;
      // Payment dates can differ from their associated payroll month.
      if (name !== 'settlement_entries' && date.slice(0, 7) !== row.month) throw new Error('Yedekte mesai veya izin tarihi maaş ayıyla uyuşmuyor.');
      if (row.voided_at === null && name !== 'settlement_entries') {
        const key = JSON.stringify([row.row_id, date, name === 'overtime_entries' ? row.kind : '']);
        if (active.has(key)) throw new Error('Yedekte aynı güne ait yinelenen aktif mesai veya izin var.');
        active.add(key);
      }
    }
  }
  return data;
}
export async function backupDigest(data: PayrollBackup): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
export type TableDifference = { table: TableName; current: number; incoming: number; added: number; changed: number; removed: number };
export type BackupPreview = { digest: string; expectedRevision: number; exportedAt: string; differences: TableDifference[]; people: number; months: string[] };
function comparable(row: BackupRecord) {
  return JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'version' && key !== 'mutation_key')));
}
export function backupDifferences(current: PayrollBackup, incoming: PayrollBackup): TableDifference[] {
  return TABLES.map(table => {
    const key = tableKey(table), old = new Map((current.tables[table] as BackupRecord[]).map(row => [row[key], comparable(row)]));
    let added = 0, changed = 0;
    for (const row of incoming.tables[table] as BackupRecord[]) {
      if (!old.has(row[key])) added++; else if (old.get(row[key]) !== comparable(row)) changed++;
      old.delete(row[key]);
    }
    return { table, current: current.tables[table].length, incoming: incoming.tables[table].length, added, changed, removed: old.size };
  });
}

// Keep each bound JSON value below D1's 2 MB value/row limit, including Unicode.
export function insertChunks(rows: BackupRecord[], limit = 1_000_000): string[] {
  const chunks: string[] = []; let group: string[] = [], bytes = 2;
  for (const row of rows) {
    const text = JSON.stringify(row), size = utf8Bytes(text) + 1;
    if (size + 2 > limit) throw new Error('Tek bir yedek kaydı boyut sınırını aşıyor.');
    if (bytes + size > limit) { chunks.push(`[${group.join(',')}]`); group = []; bytes = 2; }
    group.push(text); bytes += size;
  }
  if (group.length) chunks.push(`[${group.join(',')}]`);
  return chunks;
}
