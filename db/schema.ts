import { integer, sqliteTable, text, index, uniqueIndex, primaryKey } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const appConfig = sqliteTable("app_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// Operational recovery metadata stays outside the business data being restored.
export const backupState = sqliteTable('backup_state', {
  id: integer('id').primaryKey(),
  revision: integer('revision').notNull().default(0),
  versionFloor: integer('version_floor').notNull().default(1),
  mutationKey: text('mutation_key').notNull().default(''),
});
export const backupSnapshots = sqliteTable('backup_snapshots', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').notNull(),
  sourceDigest: text('source_digest').notNull(),
  snapshotDigest: text('snapshot_digest').notNull(),
  chunkCount: integer('chunk_count').notNull(),
  byteCount: integer('byte_count').notNull(),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at'),
});
export const backupSnapshotChunks = sqliteTable('backup_snapshot_chunks', {
  snapshotId: text('snapshot_id').notNull().references(() => backupSnapshots.id),
  chunkIndex: integer('chunk_index').notNull(),
  body: text('body').notNull(),
}, table => [primaryKey({ columns: [table.snapshotId, table.chunkIndex] })]);

export const employees = sqliteTable("employees", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  department: text("department").notNull().default(""),
  hireDate: text("hire_date").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  phone: text("phone").notNull().default(""),
  iban: text("iban").notNull().default(""),
  notes: text("notes").notNull().default(""),
  version: integer("version").notNull().default(1),
  mutationKey: text("mutation_key").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

// Append-only definitions. Later payrolls will freeze their own snapshots.
export const wageTerms = sqliteTable("wage_terms", {
  sequence: integer("sequence").primaryKey({ autoIncrement: true }),
  employeeId: text("employee_id").notNull().references(() => employees.id),
  effectiveMonth: text("effective_month").notNull(),
  monthlyNetKurus: integer("monthly_net_kurus"),
  internalRateKurus: integer("internal_rate_kurus"),
  internalRateMode: text("internal_rate_mode").notNull().default("fixed"),
  internalMultiplierBps: integer("internal_multiplier_bps"),
  monthlyHours: integer("monthly_hours").notNull().default(225),
  createdAt: text("created_at").notNull(),
  actorId: text("actor_id").notNull(),
}, (table) => [index("wage_terms_employee_month").on(table.employeeId, table.effectiveMonth)]);

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull().references(() => employees.id),
  kind: text("kind").notNull(),
  actorId: text("actor_id").notNull(),
  createdAt: text("created_at").notNull(),
});

export const payrollPeriods = sqliteTable("payroll_periods", {
  month: text("month").primaryKey(),
  status: text("status").notNull().default("open"),
  version: integer("version").notNull().default(1),
  mutationKey: text("mutation_key").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  lockedAt: text("locked_at"),
});

export const payrollRows = sqliteTable("payroll_rows", {
  id: text("id").primaryKey(),
  month: text("month").notNull().references(() => payrollPeriods.month),
  employeeId: text("employee_id").notNull().references(() => employees.id),
  employeeName: text("employee_name").notNull(),
  department: text("department").notNull().default(""),
  hireDate: text("hire_date").notNull(),
  monthlyNetKurus: integer("monthly_net_kurus"),
  internalRateKurus: integer("internal_rate_kurus"),
  internalRateMode: text("internal_rate_mode").notNull().default("fixed"),
  internalMultiplierBps: integer("internal_multiplier_bps"),
  monthlyHours: integer("monthly_hours").notNull().default(225),
  fieldDayRateKurus: integer("field_day_rate_kurus").notNull().default(100000),
  bonusKurus: integer("bonus_kurus").notNull().default(0),
  included: integer("included", { mode: "boolean" }).notNull().default(true),
  notes: text("notes").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("payroll_rows_month_employee").on(table.month, table.employeeId)]);

export const overtimeEntries = sqliteTable("overtime_entries", {
  id: text("id").primaryKey(),
  rowId: text("row_id").notNull().references(() => payrollRows.id),
  month: text("month").notNull().references(() => payrollPeriods.month),
  workDate: text("work_date").notNull(),
  kind: text("kind").notNull(),
  minutes: integer("minutes").notNull().default(0),
  // Historical null values use the daily rate frozen in that payroll month.
  fieldDayAmountKurus: integer("field_day_amount_kurus"),
  note: text("note").notNull().default(""),
  version: integer("version").notNull().default(1),
  voidedAt: text("voided_at"),
  voidReason: text("void_reason"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("overtime_active_employee_date_kind").on(table.rowId, table.workDate, table.kind).where(sql`${table.voidedAt} IS NULL`),
  index("overtime_month_date").on(table.month, table.workDate),
]);

export const payrollAudit = sqliteTable("payroll_audit", {
  id: text("id").primaryKey(),
  month: text("month").notNull().references(() => payrollPeriods.month),
  action: text("action").notNull(),
  detail: text("detail").notNull(),
  actorId: text("actor_id").notNull(),
  createdAt: text("created_at").notNull(),
});

export const settlementEntries = sqliteTable("settlement_entries", {
  id: text("id").primaryKey(),
  month: text("month").notNull().references(() => payrollPeriods.month),
  rowId: text("row_id").notNull().references(() => payrollRows.id),
  kind: text("kind").notNull(),
  amountKurus: integer("amount_kurus").notNull(),
  paidDate: text("paid_date").notNull(),
  method: text("method").notNull(),
  reference: text("reference").notNull().default(""),
  note: text("note").notNull().default(""),
  version: integer("version").notNull().default(1),
  voidedAt: text("voided_at"),
  voidReason: text("void_reason"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("settlements_month_date").on(table.month, table.paidDate), index("settlements_row").on(table.rowId)]);

export const absenceEntries = sqliteTable("absence_entries", {
  id: text("id").primaryKey(),
  rowId: text("row_id").notNull().references(() => payrollRows.id),
  month: text("month").notNull().references(() => payrollPeriods.month),
  absenceDate: text("absence_date").notNull(),
  kind: text("kind").notNull().default("absence"),
  dayUnits: integer("day_units").notNull().default(2),
  note: text("note").notNull().default(""),
  version: integer("version").notNull().default(1),
  voidedAt: text("voided_at"),
  voidReason: text("void_reason"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("absence_active_row_date").on(table.rowId, table.absenceDate).where(sql`${table.voidedAt} IS NULL`),
  index("absence_month_date").on(table.month, table.absenceDate),
]);
