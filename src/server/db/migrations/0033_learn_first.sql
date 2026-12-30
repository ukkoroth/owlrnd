ALTER TYPE "public"."ai_purpose" ADD VALUE 'write_lessons';--> statement-breakpoint
CREATE TABLE "topic_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"track_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"lesson" jsonb NOT NULL,
	"scene" jsonb,
	"picture_done_at" timestamp with time zone,
	"state" jsonb NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "learn_part" integer;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "learn_part" integer;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_state" text;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_part" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "learn_unlocked_part" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "topic_lessons" ADD CONSTRAINT "topic_lessons_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_lessons" ADD CONSTRAINT "topic_lessons_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "topic_lessons_topic_unique" ON "topic_lessons" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "topic_lessons_track_idx" ON "topic_lessons" USING btree ("track_id");