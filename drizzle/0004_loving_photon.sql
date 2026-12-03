ALTER TABLE `payroll_rows` ADD `internal_rate_mode` text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE `payroll_rows` ADD `internal_multiplier_bps` integer;--> statement-breakpoint
ALTER TABLE `payroll_rows` ADD `monthly_hours` integer DEFAULT 225 NOT NULL;--> statement-breakpoint
ALTER TABLE `wage_terms` ADD `internal_rate_mode` text DEFAULT 'fixed' NOT NULL;--> statement-breakpoint
ALTER TABLE `wage_terms` ADD `internal_multiplier_bps` integer;--> statement-breakpoint
ALTER TABLE `wage_terms` ADD `monthly_hours` integer DEFAULT 225 NOT NULL;