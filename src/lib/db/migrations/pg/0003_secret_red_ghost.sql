ALTER TABLE "session_check" ADD COLUMN "display_id" text;--> statement-breakpoint
ALTER TABLE "test" ADD COLUMN "display_geometry" text;--> statement-breakpoint
ALTER TABLE "test" ADD COLUMN "repeat_of_test_id" text;--> statement-breakpoint
ALTER TABLE "test" ADD CONSTRAINT "test_repeat_of_test_id_unique" UNIQUE("repeat_of_test_id");