DROP INDEX "topic_lessons_topic_unique";--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "learn_round" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "topic_lessons" ADD COLUMN "round" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_focus" jsonb;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_round" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_stopped_at" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "topic_lessons_topic_round_unique" ON "topic_lessons" USING btree ("topic_id","round");--> statement-breakpoint
-- Tracks whose lessons were ended by hand before this: pressing "Teach me this first" goes on where they stopped until a normal exam is marked.
UPDATE "tracks" SET "learn_stopped_at" = (SELECT coalesce(max("number"), 0) FROM "exams" WHERE "exams"."track_id" = "tracks"."id" AND "exams"."learn_part" IS NOT NULL) WHERE "learn_state" = 'taught';
