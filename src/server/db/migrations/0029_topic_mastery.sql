ALTER TABLE "questions" ADD COLUMN "angle" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "figure" jsonb;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "goal_coverage" text;