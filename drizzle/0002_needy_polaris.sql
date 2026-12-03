CREATE TABLE `settlement_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`row_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount_kurus` integer NOT NULL,
	`paid_date` text NOT NULL,
	`method` text NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`voided_at` text,
	`void_reason` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`month`) REFERENCES `payroll_periods`(`month`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`row_id`) REFERENCES `payroll_rows`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `settlements_month_date` ON `settlement_entries` (`month`,`paid_date`);--> statement-breakpoint
CREATE INDEX `settlements_row` ON `settlement_entries` (`row_id`);