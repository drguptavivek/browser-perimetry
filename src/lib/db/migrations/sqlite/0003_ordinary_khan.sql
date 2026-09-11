ALTER TABLE `session_check` ADD `display_id` text;--> statement-breakpoint
ALTER TABLE `test` ADD `display_geometry` text;--> statement-breakpoint
ALTER TABLE `test` ADD `repeat_of_test_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `test_repeat_of_test_id_unique` ON `test` (`repeat_of_test_id`);