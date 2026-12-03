CREATE TABLE `absence_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`row_id` text NOT NULL,
	`month` text NOT NULL,
	`absence_date` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`voided_at` text,
	`void_reason` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`row_id`) REFERENCES `payroll_rows`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`month`) REFERENCES `payroll_periods`(`month`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `absence_active_row_date` ON `absence_entries` (`row_id`,`absence_date`) WHERE "absence_entries"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX `absence_month_date` ON `absence_entries` (`month`,`absence_date`);