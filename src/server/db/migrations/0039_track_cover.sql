ALTER TABLE "tracks" ADD COLUMN "cover" jsonb;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "cover_drawn_at" timestamp with time zone;--> statement-breakpoint
-- Drawings for the tracks there are already. Ten minutes on, so that the new version's worker takes them, not the old one's.
INSERT INTO "jobs" ("type", "payload", "max_attempts", "run_at")
SELECT 'draw_cover', jsonb_build_object('trackId', "id"), 2, now() + interval '10 minutes' FROM "tracks" WHERE "status" NOT IN ('draft', 'archived');
