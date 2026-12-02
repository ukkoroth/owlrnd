CREATE TYPE "public"."missing_piece_status" AS ENUM('none_found', 'active', 'cleared');--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'find_missing_piece';--> statement-breakpoint
CREATE TABLE "missing_pieces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"status" "missing_piece_status" NOT NULL,
	"exam_number" integer NOT NULL,
	"mistake" text,
	"idea" text,
	"ask_parent" text,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cleared_at" timestamp with time zone,
	"cleared_exam_number" integer,
	"parent_emailed_at" timestamp with time zone,
	"cleared_emailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD CONSTRAINT "missing_pieces_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD CONSTRAINT "missing_pieces_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missing_pieces" ADD CONSTRAINT "missing_pieces_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "missing_pieces_topic_idx" ON "missing_pieces" USING btree ("topic_id","exam_number");--> statement-breakpoint
CREATE UNIQUE INDEX "missing_pieces_one_active" ON "missing_pieces" USING btree ("track_id") WHERE status = 'active';