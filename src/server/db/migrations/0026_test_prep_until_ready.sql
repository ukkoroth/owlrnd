ALTER TABLE "exam_questions" ADD COLUMN "easier" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_questions" ADD COLUMN "how_it_works" text;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "test_prep_kind" text;--> statement-breakpoint
ALTER TABLE "test_preps" ADD COLUMN "writing_kind" text;