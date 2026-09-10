ALTER TABLE `presentation` ADD `stimulus_diameter_deg` real DEFAULT 0.43 NOT NULL;--> statement-breakpoint
ALTER TABLE `presentation` ADD `window_ms` real DEFAULT 1500 NOT NULL;--> statement-breakpoint
ALTER TABLE `test` ADD `gross_field` text;