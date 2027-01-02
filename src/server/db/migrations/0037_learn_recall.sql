ALTER TABLE "exams" ADD COLUMN "learn_bridge" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "topic_lessons" ADD COLUMN "recall" jsonb;--> statement-breakpoint
ALTER TABLE "topic_lessons" ADD COLUMN "recall_state" jsonb;