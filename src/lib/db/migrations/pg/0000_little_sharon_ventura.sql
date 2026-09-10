CREATE TABLE "auth_session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" text NOT NULL,
	"expires_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "device" (
	"id" text PRIMARY KEY NOT NULL,
	"site_id" text NOT NULL,
	"label" text NOT NULL,
	"diagonal_in" double precision NOT NULL,
	"css_width" integer NOT NULL,
	"css_height" integer NOT NULL,
	"dpr" double precision NOT NULL,
	"platform" text NOT NULL,
	"user_agent" text NOT NULL,
	"measured_refresh_hz" double precision,
	"created_at" text NOT NULL,
	"last_seen" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient" (
	"id" text PRIMARY KEY NOT NULL,
	"site_id" text NOT NULL,
	"uhid" text NOT NULL,
	"name" text NOT NULL,
	"age" integer NOT NULL,
	"sex" text NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "point_result" (
	"test_id" text NOT NULL,
	"point_id" text NOT NULL,
	"classification" text NOT NULL,
	"confidence" text NOT NULL,
	"presentations_count" integer NOT NULL,
	CONSTRAINT "point_result_test_id_point_id_pk" PRIMARY KEY("test_id","point_id")
);
--> statement-breakpoint
CREATE TABLE "presentation" (
	"test_id" text NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"point_id" text,
	"x_deg" double precision NOT NULL,
	"y_deg" double precision NOT NULL,
	"x_px" double precision,
	"y_px" double precision,
	"contrast" double precision,
	"rgb_rendered" text,
	"onset_ms" double precision NOT NULL,
	"offset_ms" double precision NOT NULL,
	"frames_shown" integer NOT NULL,
	"frame_interval_ms_mean" double precision NOT NULL,
	"frame_interval_ms_max" double precision NOT NULL,
	"response_ms" double precision,
	"response_source" text,
	"isi_ms" double precision NOT NULL,
	"pass_number" integer NOT NULL,
	"classification_pass" text,
	CONSTRAINT "presentation_test_id_seq_pk" PRIMARY KEY("test_id","seq")
);
--> statement-breakpoint
CREATE TABLE "reprocessed_result" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"config_version" text NOT NULL,
	"tier" text NOT NULL,
	"reliable" boolean NOT NULL,
	"point_results" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_check" (
	"id" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"technician_id" text NOT NULL,
	"gamma_1" double precision NOT NULL,
	"gamma_2" double precision NOT NULL,
	"gamma_used" double precision NOT NULL,
	"dark_steps_ok" boolean NOT NULL,
	"angle_ok" boolean NOT NULL,
	"ambient_ok" boolean NOT NULL,
	"timestamp" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	CONSTRAINT "site_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "site_config" (
	"id" text PRIMARY KEY NOT NULL,
	"site_id" text NOT NULL,
	"version" text NOT NULL,
	"kind" text NOT NULL,
	"payload" text NOT NULL,
	"status" text NOT NULL,
	"created_at" text NOT NULL,
	"approved_by" text,
	"approved_at" text
);
--> statement-breakpoint
CREATE TABLE "spurious_response" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"timestamp_ms" double precision NOT NULL,
	"response_source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_log" (
	"id" text PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"pushed_at" text NOT NULL,
	"server_received_at" text NOT NULL,
	"conflict" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test" (
	"id" text PRIMARY KEY NOT NULL,
	"patient_id" text NOT NULL,
	"test_date" text NOT NULL,
	"technician_id" text NOT NULL,
	"device_id" text NOT NULL,
	"session_check_id" text NOT NULL,
	"eye" text NOT NULL,
	"near_correction" boolean NOT NULL,
	"fixation_target" text NOT NULL,
	"grid_variant" text NOT NULL,
	"omitted_points" text NOT NULL,
	"viewing_distance_mm" integer NOT NULL,
	"background_fraction" double precision NOT NULL,
	"c_max_device" double precision NOT NULL,
	"c_f" double precision NOT NULL,
	"anchor_status" text NOT NULL,
	"anchor_presentations" integer NOT NULL,
	"blind_spot_xy" text NOT NULL,
	"blind_spot_status" text NOT NULL,
	"reliable" boolean NOT NULL,
	"fl_count" integer NOT NULL,
	"fl_total" integer NOT NULL,
	"fp_count" integer NOT NULL,
	"fp_total" integer NOT NULL,
	"fn_count" integer NOT NULL,
	"fn_total" integer NOT NULL,
	"pauses" integer NOT NULL,
	"abort_reason" text,
	"range_limited" boolean NOT NULL,
	"fullscreen_status" text NOT NULL,
	"tier" text NOT NULL,
	"priority" boolean DEFAULT false NOT NULL,
	"duration_s" double precision NOT NULL,
	"app_version" text NOT NULL,
	"config_version" text NOT NULL,
	"sync_status" text NOT NULL,
	"started_at" text NOT NULL,
	"completed_at" text
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text,
	"oidc_subject" text,
	"role" text NOT NULL,
	"site_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device" ADD CONSTRAINT "device_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient" ADD CONSTRAINT "patient_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_result" ADD CONSTRAINT "point_result_test_id_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."test"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presentation" ADD CONSTRAINT "presentation_test_id_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."test"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reprocessed_result" ADD CONSTRAINT "reprocessed_result_test_id_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."test"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_check" ADD CONSTRAINT "session_check_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_check" ADD CONSTRAINT "session_check_technician_id_user_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_config" ADD CONSTRAINT "site_config_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spurious_response" ADD CONSTRAINT "spurious_response_test_id_test_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."test"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test" ADD CONSTRAINT "test_patient_id_patient_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patient"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test" ADD CONSTRAINT "test_technician_id_user_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test" ADD CONSTRAINT "test_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test" ADD CONSTRAINT "test_session_check_id_session_check_id_fk" FOREIGN KEY ("session_check_id") REFERENCES "public"."session_check"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_session_user_idx" ON "auth_session" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_site_uhid_idx" ON "patient" USING btree ("site_id","uhid");--> statement-breakpoint
CREATE INDEX "patient_name_idx" ON "patient" USING btree ("name");--> statement-breakpoint
CREATE INDEX "reprocessed_test_idx" ON "reprocessed_result" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "site_config_site_idx" ON "site_config" USING btree ("site_id");--> statement-breakpoint
CREATE INDEX "spurious_test_idx" ON "spurious_response" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "sync_log_entity_idx" ON "sync_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "test_patient_idx" ON "test" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "test_device_idx" ON "test" USING btree ("device_id");--> statement-breakpoint
CREATE INDEX "test_date_idx" ON "test" USING btree ("test_date");--> statement-breakpoint
CREATE UNIQUE INDEX "user_username_idx" ON "user" USING btree ("username");--> statement-breakpoint
CREATE INDEX "user_oidc_idx" ON "user" USING btree ("oidc_subject");