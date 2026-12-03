ALTER TABLE `absence_entries` ADD `kind` text DEFAULT 'absence' NOT NULL;--> statement-breakpoint
ALTER TABLE `absence_entries` ADD `day_units` integer DEFAULT 2 NOT NULL;