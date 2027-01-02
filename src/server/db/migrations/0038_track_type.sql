ALTER TABLE "tracks" ADD COLUMN "track_type" text DEFAULT 'fast' NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "plan_seen_at" timestamp with time zone;--> statement-breakpoint
-- Tracks being taught now (or with the basics done and waiting) are Learner Tracks; all others are Fast Tracks.
UPDATE "tracks" SET "track_type" = 'learner' WHERE "learn_state" IN ('learning', 'basics_done');
