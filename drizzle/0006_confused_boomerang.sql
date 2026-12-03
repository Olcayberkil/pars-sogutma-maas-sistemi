CREATE TABLE `backup_snapshot_chunks` (
	`snapshot_id` text NOT NULL,
	`chunk_index` integer NOT NULL,
	`body` text NOT NULL,
	PRIMARY KEY(`snapshot_id`, `chunk_index`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `backup_snapshots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `backup_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`source_digest` text NOT NULL,
	`snapshot_digest` text NOT NULL,
	`chunk_count` integer NOT NULL,
	`byte_count` integer NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE TABLE `backup_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`mutation_key` text DEFAULT '' NOT NULL
);

--> statement-breakpoint
INSERT INTO `backup_state` (`id`, `revision`, `mutation_key`) VALUES (1, 0, '');
--> statement-breakpoint
CREATE TRIGGER `backup_revision_employees_insert` AFTER INSERT ON `employees` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_employees_update` AFTER UPDATE ON `employees` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_employees_delete` AFTER DELETE ON `employees` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_wage_terms_insert` AFTER INSERT ON `wage_terms` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_wage_terms_update` AFTER UPDATE ON `wage_terms` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_wage_terms_delete` AFTER DELETE ON `wage_terms` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_audit_events_insert` AFTER INSERT ON `audit_events` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_audit_events_update` AFTER UPDATE ON `audit_events` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_audit_events_delete` AFTER DELETE ON `audit_events` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_periods_insert` AFTER INSERT ON `payroll_periods` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_periods_update` AFTER UPDATE ON `payroll_periods` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_periods_delete` AFTER DELETE ON `payroll_periods` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_rows_insert` AFTER INSERT ON `payroll_rows` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_rows_update` AFTER UPDATE ON `payroll_rows` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_rows_delete` AFTER DELETE ON `payroll_rows` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_overtime_entries_insert` AFTER INSERT ON `overtime_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_overtime_entries_update` AFTER UPDATE ON `overtime_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_overtime_entries_delete` AFTER DELETE ON `overtime_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_settlement_entries_insert` AFTER INSERT ON `settlement_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_settlement_entries_update` AFTER UPDATE ON `settlement_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_settlement_entries_delete` AFTER DELETE ON `settlement_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_absence_entries_insert` AFTER INSERT ON `absence_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_absence_entries_update` AFTER UPDATE ON `absence_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_absence_entries_delete` AFTER DELETE ON `absence_entries` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_audit_insert` AFTER INSERT ON `payroll_audit` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_audit_update` AFTER UPDATE ON `payroll_audit` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
--> statement-breakpoint
CREATE TRIGGER `backup_revision_payroll_audit_delete` AFTER DELETE ON `payroll_audit` BEGIN UPDATE `backup_state` SET `revision` = `revision` + 1 WHERE `id` = 1; END;
