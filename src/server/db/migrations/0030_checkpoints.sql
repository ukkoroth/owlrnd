ALTER TYPE "public"."question_type" ADD VALUE 'long';--> statement-breakpoint
CREATE TABLE "answer_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"file_key" text NOT NULL,
	"media_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "checkpoint" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "marks" ADD COLUMN "points" jsonb;--> statement-breakpoint
ALTER TABLE "marks" ADD COLUMN "read_from_photo" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "marking_points" jsonb;--> statement-breakpoint
ALTER TABLE "answer_files" ADD CONSTRAINT "answer_files_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_files" ADD CONSTRAINT "answer_files_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "answer_files_answer_idx" ON "answer_files" USING btree ("exam_id","question_id","created_at");