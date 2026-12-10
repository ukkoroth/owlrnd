ALTER TYPE "public"."ai_purpose" ADD VALUE 'write_test_prep';--> statement-breakpoint
ALTER TYPE "public"."ai_purpose" ADD VALUE 'write_test_sheet';--> statement-breakpoint
CREATE TABLE "test_preps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"day" date NOT NULL,
	"writing_round" integer,
	"hold" text,
	"write_failed" boolean DEFAULT false NOT NULL,
	"sheet" jsonb,
	"sheet_state" text DEFAULT 'writing' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "test_prep_id" uuid;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "test_prep_round" integer;--> statement-breakpoint
ALTER TABLE "test_preps" ADD CONSTRAINT "test_preps_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_preps" ADD CONSTRAINT "test_preps_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "test_preps_track_idx" ON "test_preps" USING btree ("track_id","created_at");--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_test_prep_id_test_preps_id_fk" FOREIGN KEY ("test_prep_id") REFERENCES "public"."test_preps"("id") ON DELETE cascade ON UPDATE no action;