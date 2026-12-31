ALTER TYPE "public"."ai_purpose" ADD VALUE 'recheck_mark';--> statement-breakpoint
CREATE TABLE "mark_rechecks" (
	"exam_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"status" text DEFAULT 'checking' NOT NULL,
	"asked_by" text NOT NULL,
	"note" text,
	"situation" text,
	"message" text,
	"awarded_before" integer NOT NULL,
	"marks_before" integer NOT NULL,
	"awarded_after" integer,
	"marks_after" integer,
	"score_before" integer NOT NULL,
	"score_after" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "mark_rechecks_exam_id_question_id_pk" PRIMARY KEY("exam_id","question_id")
);
--> statement-breakpoint
ALTER TABLE "mark_rechecks" ADD CONSTRAINT "mark_rechecks_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mark_rechecks" ADD CONSTRAINT "mark_rechecks_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;