CREATE TYPE "public"."daily_email_status" AS ENUM('queued', 'sent', 'skipped_empty', 'failed');--> statement-breakpoint
CREATE TABLE "daily_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_kind" text NOT NULL,
	"recipient_id" uuid NOT NULL,
	"day" date NOT NULL,
	"status" "daily_email_status" DEFAULT 'queued' NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consent_requests" ADD COLUMN "daily_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN "daily_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "daily_emails_unique" ON "daily_emails" USING btree ("recipient_kind","recipient_id","day");