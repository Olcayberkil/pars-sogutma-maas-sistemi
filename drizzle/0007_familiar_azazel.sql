ALTER TABLE `backup_state` ADD `version_floor` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TRIGGER `backup_version_floor_employees` AFTER INSERT ON `employees` WHEN NEW.`version` < (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) BEGIN UPDATE `employees` SET `version` = (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `backup_version_floor_payroll_periods` AFTER INSERT ON `payroll_periods` WHEN NEW.`version` < (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) BEGIN UPDATE `payroll_periods` SET `version` = (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) WHERE `month` = NEW.`month`; END;
--> statement-breakpoint
CREATE TRIGGER `backup_version_floor_overtime_entries` AFTER INSERT ON `overtime_entries` WHEN NEW.`version` < (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) BEGIN UPDATE `overtime_entries` SET `version` = (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `backup_version_floor_settlement_entries` AFTER INSERT ON `settlement_entries` WHEN NEW.`version` < (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) BEGIN UPDATE `settlement_entries` SET `version` = (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) WHERE `id` = NEW.`id`; END;
--> statement-breakpoint
CREATE TRIGGER `backup_version_floor_absence_entries` AFTER INSERT ON `absence_entries` WHEN NEW.`version` < (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) BEGIN UPDATE `absence_entries` SET `version` = (SELECT `version_floor` FROM `backup_state` WHERE `id` = 1) WHERE `id` = NEW.`id`; END;
