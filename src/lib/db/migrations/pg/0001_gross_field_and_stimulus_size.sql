ALTER TABLE "presentation" ADD COLUMN "stimulus_diameter_deg" double precision DEFAULT 0.43 NOT NULL;--> statement-breakpoint
ALTER TABLE "presentation" ADD COLUMN "window_ms" double precision DEFAULT 1500 NOT NULL;--> statement-breakpoint
ALTER TABLE "test" ADD COLUMN "gross_field" text;