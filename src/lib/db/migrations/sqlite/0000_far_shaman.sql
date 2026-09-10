CREATE TABLE `auth_session` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `auth_session_user_idx` ON `auth_session` (`user_id`);--> statement-breakpoint
CREATE TABLE `device` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`label` text NOT NULL,
	`diagonal_in` real NOT NULL,
	`css_width` integer NOT NULL,
	`css_height` integer NOT NULL,
	`dpr` real NOT NULL,
	`platform` text NOT NULL,
	`user_agent` text NOT NULL,
	`measured_refresh_hz` real,
	`created_at` text NOT NULL,
	`last_seen` text NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `site`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `patient` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`uhid` text NOT NULL,
	`name` text NOT NULL,
	`age` integer NOT NULL,
	`sex` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `site`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `patient_site_uhid_idx` ON `patient` (`site_id`,`uhid`);--> statement-breakpoint
CREATE INDEX `patient_name_idx` ON `patient` (`name`);--> statement-breakpoint
CREATE TABLE `point_result` (
	`test_id` text NOT NULL,
	`point_id` text NOT NULL,
	`classification` text NOT NULL,
	`confidence` text NOT NULL,
	`presentations_count` integer NOT NULL,
	PRIMARY KEY(`test_id`, `point_id`),
	FOREIGN KEY (`test_id`) REFERENCES `test`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `presentation` (
	`test_id` text NOT NULL,
	`seq` integer NOT NULL,
	`kind` text NOT NULL,
	`point_id` text,
	`x_deg` real NOT NULL,
	`y_deg` real NOT NULL,
	`x_px` real,
	`y_px` real,
	`contrast` real,
	`rgb_rendered` text,
	`onset_ms` real NOT NULL,
	`offset_ms` real NOT NULL,
	`frames_shown` integer NOT NULL,
	`frame_interval_ms_mean` real NOT NULL,
	`frame_interval_ms_max` real NOT NULL,
	`response_ms` real,
	`response_source` text,
	`isi_ms` real NOT NULL,
	`pass_number` integer NOT NULL,
	`classification_pass` text,
	PRIMARY KEY(`test_id`, `seq`),
	FOREIGN KEY (`test_id`) REFERENCES `test`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reprocessed_result` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`config_version` text NOT NULL,
	`tier` text NOT NULL,
	`reliable` integer NOT NULL,
	`point_results` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `test`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `reprocessed_test_idx` ON `reprocessed_result` (`test_id`);--> statement-breakpoint
CREATE TABLE `session_check` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`technician_id` text NOT NULL,
	`gamma_1` real NOT NULL,
	`gamma_2` real NOT NULL,
	`gamma_used` real NOT NULL,
	`dark_steps_ok` integer NOT NULL,
	`angle_ok` integer NOT NULL,
	`ambient_ok` integer NOT NULL,
	`timestamp` text NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`technician_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `site` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_code_unique` ON `site` (`code`);--> statement-breakpoint
CREATE TABLE `site_config` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`version` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`approved_by` text,
	`approved_at` text,
	FOREIGN KEY (`site_id`) REFERENCES `site`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `site_config_site_idx` ON `site_config` (`site_id`);--> statement-breakpoint
CREATE TABLE `spurious_response` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`timestamp_ms` real NOT NULL,
	`response_source` text NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `test`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `spurious_test_idx` ON `spurious_response` (`test_id`);--> statement-breakpoint
CREATE TABLE `sync_log` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text NOT NULL,
	`pushed_at` text NOT NULL,
	`server_received_at` text NOT NULL,
	`conflict` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sync_log_entity_idx` ON `sync_log` (`entity`,`entity_id`);--> statement-breakpoint
CREATE TABLE `test` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`test_date` text NOT NULL,
	`technician_id` text NOT NULL,
	`device_id` text NOT NULL,
	`session_check_id` text NOT NULL,
	`eye` text NOT NULL,
	`near_correction` integer NOT NULL,
	`fixation_target` text NOT NULL,
	`grid_variant` text NOT NULL,
	`omitted_points` text NOT NULL,
	`viewing_distance_mm` integer NOT NULL,
	`background_fraction` real NOT NULL,
	`c_max_device` real NOT NULL,
	`c_f` real NOT NULL,
	`anchor_status` text NOT NULL,
	`anchor_presentations` integer NOT NULL,
	`blind_spot_xy` text NOT NULL,
	`blind_spot_status` text NOT NULL,
	`reliable` integer NOT NULL,
	`fl_count` integer NOT NULL,
	`fl_total` integer NOT NULL,
	`fp_count` integer NOT NULL,
	`fp_total` integer NOT NULL,
	`fn_count` integer NOT NULL,
	`fn_total` integer NOT NULL,
	`pauses` integer NOT NULL,
	`abort_reason` text,
	`range_limited` integer NOT NULL,
	`fullscreen_status` text NOT NULL,
	`tier` text NOT NULL,
	`priority` integer DEFAULT false NOT NULL,
	`duration_s` real NOT NULL,
	`app_version` text NOT NULL,
	`config_version` text NOT NULL,
	`sync_status` text NOT NULL,
	`started_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`technician_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_check_id`) REFERENCES `session_check`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `test_patient_idx` ON `test` (`patient_id`);--> statement-breakpoint
CREATE INDEX `test_device_idx` ON `test` (`device_id`);--> statement-breakpoint
CREATE INDEX `test_date_idx` ON `test` (`test_date`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text,
	`oidc_subject` text,
	`role` text NOT NULL,
	`site_id` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `site`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_idx` ON `user` (`username`);--> statement-breakpoint
CREATE INDEX `user_oidc_idx` ON `user` (`oidc_subject`);