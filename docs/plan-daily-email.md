# Daily email to parents: yesterday's practice (plan, 2026-12-17)

Status: **on, owner-only trial** (owner, 2026-12-18: DAILY_EMAIL_ONLY_TO=owner, default "outbound" stream until it goes to everyone). Was: **built and parked** (owner, 2026-12-17): on branch `daily-email`, switched off (`rules.dailyEmail.enabled = false`). The owner's defaults below are the answers used. Samples: `tmp/digest-sample/` (not committed); live preview at `/dev/email/daily` (sample data, or `?parent=<id>&day=YYYY-MM-DD` for a real family, `&format=text` for the text part).

### To turn it on

1. In Postmark, create a message stream (e.g. `daily`) and set `POSTMARK_DAILY_STREAM=daily` on the server (default `outbound`).
2. Optional first run for the owner only: set `DAILY_EMAIL_ONLY_TO=<owner's email>` (comma-separated list) on the server.
3. Set `rules.dailyEmail.enabled = true`, merge and deploy. At start-up the server queues a tick every 15 minutes; the parent profile shows the "Daily email: On / Turn off" switch only while it is on.
4. Remove `DAILY_EMAIL_ONLY_TO` to send to everyone.

### What was built

- Data (migration 0032): `parents.daily_email`, `consent_requests.daily_email` (both default on) and `daily_emails` (one row per recipient and day; unique, so nothing is sent twice).
- `domain/dailyEmail.ts`: day windows by time zone (DST-safe), track stages (`currentStage`, `nextStage`, `examStage`), subject, plain text and HTML (escaped; tables and inline styles). Tests in `dailyEmail.test.ts`.
- `server/dailyEmail.ts`: recipients (parents of parent-managed children; consenting parents with the progress view, without links), gathering the day (`buildDailyEmail`), the `daily_email_tick` and `send_daily_email` jobs, and the signed stop link. Tests in `dailyEmail.int.test.ts`.
- `/email/stop` (a button, so mail scanners opening the link change nothing) and `/api/email/stop` (one-click POST from the `List-Unsubscribe` header).
- `topicStrengths(…, asOf)` gives strengths at the start and end of the day.

## Why

A parent sees their children's work only by signing in. A short email each morning, sent only after a day with practice, tells them what happened without opening owlrnd: which exams were done and how they went, which topics changed, and what comes next. Emails already exist for single events (the missing piece found or cleared); this one gathers the whole day.

## What the email says

One email per parent covering all their children, sent the morning after any child practised.

- **Subject:** "Yesterday on owlrnd: Scout did 2 exams · Jem had a quiet day".
- **Opening:** the date, and one line saying who practised and for how long.
- **One card per child who practised**, headed by their totals for the day (exams, time, points). Inside it, **one section per track practised**, since a learner often does many exams on one track in a day (owner, 2026-12-17):
  - **Now → Next** under the track name (owner, 2026-12-17): the stage it is in as a solid tag, the next stage as a dashed tag, and what it takes to get there, e.g. "Now Building up → Next End-game when 1 more topic is strong (6 of 8)". From the end-game: "Goal reached after N more exams at 8 or more" (or topics still to master); from goal reached: "Test prep or new topics"; in test prep: "Mock test when N topics are cleared"; at a mock test: "Ready for the test at 8 or more", then "Completed at full marks". Also a line when the stage changed yesterday ("Moved to the end-game at exam 12");
  - exams, time and average score on that track;
  - **a score strip:** one cell per exam in order (exam number above, score inside, shaded with the activity-grid colours), so the day's trend shows at a glance. Checkpoints (marked ✎; scored out of 6 and shown scaled to 10, as stored) and mock tests are labelled in the strip. **Busy days** (sample `tmp/digest-sample/daily-email-busy-day.html`): the strip wraps in rows of 10, so 14 exams take two rows; a bar under the cells names the stage (owner, 2026-12-17), so a change part-way through the day (building up → end-game → goal reached) shows at the exam where it happened. Under the strip, one line compares the first 3 and last 3 exams' average;
  - **topics that changed over the day**, net from the morning to the night: became strong or mastered, and still needs work (with how often it was missed, e.g. "wrong in 4 of 6 exams"). No new AI call;
  - goal progress, with where it was in the morning ("9 of 10 topics strong, was 6 of 10");
  - flashcards on that track (sessions, cards, got);
  - a missing piece found or cleared there: one line pointing to the email already sent.
- **Up next** for the child (the exams ready, or "being prepared" or "being marked"), and a button to the child's tracks.
- **Children who didn't practise:** one line ("No practice yesterday. Algebra exam 3 is ready when Jem is.") plus the day they last practised.
- **Footer:** why they get it, the send time and time zone, and links to stop these emails and to email settings.

### Track stages (as the rules have them today)

| Stage | When | Tag |
|---|---|---|
| Building up | Active, before the end-game: exam 1 covers every topic evenly, then each paper is ~50% weak, 30% untested, 20% strong (§4). Every 4th exam is a checkpoint (§9f) | Building up |
| End-game | Only a few topics not yet strong (mastered, on mastery tracks): short papers on what's left (§4) | End-game |
| Goal reached | The run of good exams plus coverage (§3); no new exams until topics are added | Goal reached |
| Test prep | Started after the goal: practice rounds until every weak topic is cleared (§9c) | Test prep · round N |
| Mock test | Weak topics cleared: full papers like the real test | Mock test |
| Ready for your test | Latest mock test at or above the goal score | Ready for the test |
| Completed | Full marks on a mock test, or "Mark as completed" | Completed |

Paused and archived tracks produce no exams, so they never appear. An exam's own status (ready, in progress, submitted, being marked, marked) shows only in "Up next".

There is no AI in the email: everything comes from rows owlrnd already stores. This keeps it free and exact.

### Who gets it

| Learner | Recipient | Content |
|---|---|---|
| Parent-managed child | The parent (`parents.email`) | Everything above, with links into owlrnd |
| Self-managed, under 18, consent agreed with progress view on | The consenting parent (`consent_requests.parentEmail`) | Scores and topics only: no answers and no links, since the parent has no account (same rule as the missing-piece email's `pieceRecipient`) |
| Self-managed adult | Nobody | They are the learner; a "your day" email for them is a later option |

### When

- **07:00 in the parent's time zone** (`parents.timeZone`), covering the previous calendar day in that zone. A consenting parent has no time zone stored, so use the learner's.
- **No email if no child practised.** This is the default, so a family that pauses isn't nagged daily. An optional "nobody practised for 3 days" line could come later.
- **If the server was down at 07:00**, send late but only until 12:00 local; after that, skip the day rather than send stale news.

## Build

### Data (one migration)

- `parents.daily_email boolean not null default true`. Turning it off is the "Stop these daily emails" link and a switch on the profile page.
- `consent_requests.daily_email boolean not null default true`, with the same meaning for a consenting parent.
- `daily_emails`: `recipient_kind`, `recipient_id`, `day date`, `sent_at`, `status` (`sent` / `skipped_empty` / `skipped_late`), unique on (recipient, day). This makes sending idempotent: a retry or a second server never sends twice.

### Rules (`config/rules.ts`, kept configurable as `10-decisions.md` asks)

```ts
dailyEmail: { enabled: true, sendHour: 7, latestHour: 12, skipWhenEmpty: true, defaultOn: true }
```

### Scheduling (the existing jobs table, no new infrastructure)

- A `daily_email_tick` job runs every 15 minutes and enqueues its own next run. At start-up, `instrumentation.ts` makes sure exactly one is queued. The `jobs` table has no unique key per type, so use an advisory lock, or check for a queued tick before enqueuing.
- Each tick finds the recipients whose local time is between `sendHour` and `latestHour`, who have no `daily_emails` row for yesterday, and whose daily email is on. It enqueues one `send_daily_email` job each. Time-zone grouping is done in SQL (`now() at time zone time_zone`).
- `send_daily_email` gathers yesterday's activity, renders the email, sends it, and writes the `daily_emails` row in one step after the send succeeds. It is retried by the queue as usual.

### Gathering the day (`server/dailyEmail.ts` + `domain/dailyEmail.ts`)

- Server: one query per source for the parent's children, bounded by the day's start and end in that time zone:
  - exams by `markedAt` (and `submittedAt` for exams still being marked);
  - `topic_results` for strength changes (compare strengths before and after the day, using `progress.topicStrengths`);
  - `flashcard_sessions` by `finishedAt`;
  - `points_events`;
  - `missing_pieces` emailed at;
  - minutes practised from `examSpans`.
- Domain (pure, unit-tested): `dayWindow(date, tz)`, `trackStage(track, testPrep, plan)` and `nextStage(stage, …) → { name, needs }`, `summariseDay(rows) → DigestModel` (grouped child → track → exams in order), `subjectLine(model)`, and the "quiet day" and "nothing to send" decisions.

### Rendering and sending

- Today every email is plain text (`PlainEmail`). This one needs **HTML plus a plain-text part**: extend `PlainEmail` with optional `html` and `headers`, and pass them through the Postmark, SMTP and console senders.
- HTML: table layout with inline styles (email clients ignore most CSS). Brand colours from `08-design.md`, the logo as a hosted PNG (`/brand/owlrnd-logo-on-blue@2x.png`, since SVG doesn't show in Gmail), at most 600px wide. Text contrast must be 4.5:1, as on the site.
- **One-click unsubscribe:** a signed token link (`/email/stop?t=…`, HMAC of recipient and kind, no sign-in needed), plus the `List-Unsubscribe` and `List-Unsubscribe-Post` headers that Gmail and Yahoo expect.
- **Postmark stream:** send on a separate message stream (e.g. `daily`), not `outbound`. Sign-in codes then keep their sending reputation even if some parents mark the daily email as spam.
- In dev, Mailpit shows the HTML. Add a `/dev/email/daily` preview page next to the existing `dev` routes.

### Tests

- Unit (`domain/dailyEmail.test.ts`):
  - day windows across time zones, including a DST change (e.g. Europe/London) and +05:30;
  - an exam marked at 23:59 local counts for that day and not the next;
  - summary of each paper kind;
  - no email when nothing happened;
  - the subject line for 1, 2 and 3 or more children.
- Integration (`dailyEmail.int.test.ts`):
  - the tick picks the right parents at 07:00 local, and none before;
  - a second tick or a retried job doesn't send twice;
  - the stop link turns the email off;
  - a consenting parent gets no answers and no links;
  - a removed child disappears from the email.
- e2e: the profile switch, and the stop link landing page.

## Milestones

1. **Data and rules:** the migration, `rules.dailyEmail`, and the profile switch ("Daily email: On").
2. **Gather and render:** the domain summary, the HTML and text templates, and the dev preview page. The owner reviews the email with real data from their own family before any is sent.
3. **Send:** tick and send jobs, the stop link and headers, and the Postmark stream. Turn it on for the owner's account first (`rules.dailyEmail.enabled` plus an allow-list), then for everyone.
4. **Release:** release notes, and the email described on the website's parent section.

## Open questions for the owner (working defaults in bold)

1. On by default for existing parents, or opt-in? **On, with a one-time line in the first email saying how to turn it off.**
2. Send on days with no practice? **No.** Alternative: a single "nobody practised for 3 days" email.
3. Send time? **07:00 local.** Alternatives: evening (20:00, covering the same day).
4. Include consenting parents of under-18 self-managed learners? **Yes, if they turned on the progress view; scores and topics only.**
5. Self-managed learners: a "your day" email to themselves? **Not now.**
6. Show the child's written answers or mistakes in the email? **No:** topics only. Answers stay behind sign-in.
7. A weekly email instead of or as well as the daily one? **Daily only for now; weekly as a setting later.**
