CREATE TABLE "app_profiles" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"board" text NOT NULL,
	"class_level" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapter_cards" (
	"student_id" uuid NOT NULL,
	"chapter_id" text NOT NULL,
	"card_id" text NOT NULL,
	"box" integer NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_cards_student_id_chapter_id_card_id_pk" PRIMARY KEY("student_id","chapter_id","card_id")
);
--> statement-breakpoint
CREATE TABLE "chapter_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"chapter_id" text NOT NULL,
	"number" integer NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"paper" jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"marks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"marked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "app_profiles" ADD CONSTRAINT "app_profiles_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_cards" ADD CONSTRAINT "chapter_cards_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_exams" ADD CONSTRAINT "chapter_exams_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_exams_number" ON "chapter_exams" USING btree ("student_id","chapter_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_exams_one_open" ON "chapter_exams" USING btree ("student_id","chapter_id") WHERE status <> 'marked';