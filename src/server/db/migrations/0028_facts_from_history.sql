ALTER TYPE "public"."ai_purpose" ADD VALUE 'write_facts';--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'pick_fact_picture';--> statement-breakpoint
CREATE TABLE "track_facts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"track_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"topic" text NOT NULL,
	"kind" text NOT NULL,
	"when" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"picture_query" text,
	"picture" jsonb,
	"picture_done_at" timestamp with time zone,
	"shown_at" timestamp with time zone,
	"shown_exam_id" uuid,
	"flagged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "facts_written_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "track_facts" ADD CONSTRAINT "track_facts_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "track_facts_track_idx" ON "track_facts" USING btree ("track_id","position");