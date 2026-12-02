ALTER TABLE "missing_pieces" ADD COLUMN "lesson" jsonb;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD COLUMN "scene" jsonb;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD COLUMN "check_state" jsonb;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD COLUMN "passed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD COLUMN "unlocked_at" timestamp with time zone;