CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigserial NOT NULL,
	"parent_id" uuid,
	"student_id" uuid,
	"track_id" uuid,
	"exam_id" uuid,
	"kind" text NOT NULL,
	"done_by" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_events_owner" CHECK ("activity_events"."parent_id" is not null or "activity_events"."student_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "parents" ADD COLUMN "activity_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "activity_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_parent_idx" ON "activity_events" USING btree ("parent_id","at","seq");--> statement-breakpoint
CREATE INDEX "activity_events_student_idx" ON "activity_events" USING btree ("student_id","at","seq");--> statement-breakpoint
-- What is already saved, as lines (owner, 2027-01-02): tracks and students added, exams marked, goals reached, marks checked
-- again and weak spots. Pausing, renaming and the like were never saved, so those start from now. Nothing here is counted
-- as new: activity_seen_at starts at this migration.
INSERT INTO "activity_events" ("parent_id", "student_id", "track_id", "exam_id", "kind", "done_by", "data", "at")
SELECT * FROM (
  SELECT s.parent_id, s.id AS student_id, NULL::uuid AS track_id, NULL::uuid AS exam_id, 'student_added' AS kind, 'parent' AS done_by,
    jsonb_build_object('className', CASE WHEN s.class_name ~ '^\d{1,2}[A-Za-z]?$' THEN 'Class ' || s.class_name ELSE s.class_name END) AS data, s.created_at AS at
  FROM students s WHERE s.parent_id IS NOT NULL
  UNION ALL
  SELECT s.parent_id, s.id, t.id, NULL, 'track_created', CASE WHEN s.parent_id IS NULL THEN 'learner' ELSE 'parent' END,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'sample', t.sample_key IS NOT NULL), coalesce(t.activated_at, t.created_at)
  FROM tracks t JOIN students s ON s.id = t.student_id WHERE t.status <> 'draft'
  UNION ALL
  SELECT s.parent_id, s.id, t.id, e.id, 'exam_marked', NULL,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'exam', e.number, 'round', e.test_prep_round, 'prepKind', e.test_prep_kind,
      -- The score it was marked with, before any mark was raised.
      'score', coalesce((SELECT r.score_before FROM mark_rechecks r WHERE r.exam_id = e.id AND r.status = 'raised' ORDER BY r.done_at LIMIT 1), e.score, 0)),
    coalesce(e.marked_at, e.submitted_at, e.created_at)
  FROM exams e JOIN tracks t ON t.id = e.track_id JOIN students s ON s.id = e.student_id WHERE e.status = 'marked'
  UNION ALL
  SELECT s.parent_id, s.id, t.id, run.last_id, 'goal_reached', NULL,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'sample', t.sample_key IS NOT NULL, 'scores', coalesce(run.scores, '[]'::jsonb),
      'goal', jsonb_build_object('threshold', coalesce(t.goal_threshold, 8), 'runLength', coalesce(t.goal_run_length, 3), 'coverage', coalesce(t.goal_coverage, 'all_strong')))
      || CASE WHEN run.last_number IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exam', run.last_number) END,
    t.goal_reached_at
  FROM tracks t JOIN students s ON s.id = t.student_id
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(x.score ORDER BY x.number) AS scores, max(x.number) AS last_number, (array_agg(x.id ORDER BY x.number DESC))[1] AS last_id
    FROM (
      SELECT e.id, e.number, coalesce(e.score, 0) AS score FROM exams e
      WHERE e.track_id = t.id AND e.status = 'marked' AND e.test_prep_id IS NULL AND NOT e.checkpoint AND e.learn_part IS NULL
        AND coalesce(e.marked_at, e.submitted_at) <= t.goal_reached_at + interval '5 seconds'
      ORDER BY e.number DESC LIMIT coalesce(t.goal_run_length, 3)
    ) x
  ) run ON true
  WHERE t.goal_reached_at IS NOT NULL AND t.status <> 'draft'
  UNION ALL
  SELECT s.parent_id, s.id, t.id, e.id, 'mark_checked', r.asked_by,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'exam', e.number, 'round', e.test_prep_round, 'prepKind', e.test_prep_kind,
      'question', q.position, 'raised', r.status = 'raised', 'before', r.score_before, 'score', coalesce(r.score_after, r.score_before)),
    coalesce(r.done_at, r.created_at)
  FROM mark_rechecks r JOIN exams e ON e.id = r.exam_id JOIN tracks t ON t.id = e.track_id JOIN students s ON s.id = e.student_id
  LEFT JOIN exam_questions q ON q.exam_id = r.exam_id AND q.question_id = r.question_id
  WHERE r.status IN ('raised', 'kept')
  UNION ALL
  SELECT s.parent_id, s.id, t.id, NULL, 'spot_found', NULL,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'exam', p.exam_number, 'topic', tp.name, 'mistake', p.mistake, 'idea', p.idea), p.created_at
  FROM missing_pieces p JOIN tracks t ON t.id = p.track_id JOIN students s ON s.id = p.student_id JOIN topics tp ON tp.id = p.topic_id
  WHERE p.status IN ('active', 'cleared')
  UNION ALL
  SELECT s.parent_id, s.id, t.id, NULL, 'spot_cleared', NULL,
    jsonb_build_object('track', coalesce(t.name, ''), 'color', t.color_index, 'exam', coalesce(p.cleared_exam_number, p.exam_number), 'topic', tp.name, 'mistake', p.mistake), p.cleared_at
  FROM missing_pieces p JOIN tracks t ON t.id = p.track_id JOIN students s ON s.id = p.student_id JOIN topics tp ON tp.id = p.topic_id
  WHERE p.status = 'cleared' AND p.cleared_at IS NOT NULL
) past ORDER BY at;
