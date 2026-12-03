CREATE TABLE `overtime_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`row_id` text NOT NULL,
	`month` text NOT NULL,
	`work_date` text NOT NULL,
	`kind` text NOT NULL,
	`minutes` integer DEFAULT 0 NOT NULL,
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
CREATE UNIQUE INDEX `overtime_active_employee_date_kind` ON `overtime_entries` (`row_id`,`work_date`,`kind`) WHERE "overtime_entries"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX `overtime_month_date` ON `overtime_entries` (`month`,`work_date`);--> statement-breakpoint
CREATE TABLE `payroll_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`action` text NOT NULL,
	`detail` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`month`) REFERENCES `payroll_periods`(`month`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payroll_periods` (
	`month` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`mutation_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`locked_at` text
);
--> statement-breakpoint
CREATE TABLE `payroll_rows` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`employee_id` text NOT NULL,
	`employee_name` text NOT NULL,
	`department` text DEFAULT '' NOT NULL,
	`hire_date` text NOT NULL,
	`monthly_net_kurus` integer,
	`internal_rate_kurus` integer,
	`field_day_rate_kurus` integer DEFAULT 100000 NOT NULL,
	`bonus_kurus` integer DEFAULT 0 NOT NULL,
	`included` integer DEFAULT true NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`month`) REFERENCES `payroll_periods`(`month`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payroll_rows_month_employee` ON `payroll_rows` (`month`,`employee_id`);