# Daily email to parents: yesterday's practice (plan, 2026-12-17)

Status: proposed, waiting for the owner's decisions (see the end). Sample: `tmp/digest-sample/daily-email.html` (not committed).

## Why

A parent sees their children's work only by signing in. A short email each morning, sent only after a day with practice, tells them what happened without opening owlrnd: which exams were done and how they went, which topics changed, and what comes next. Emails already exist for single events (the missing piece found or cleared); this one gathers the whole day.

## What the email says

One email per parent covering all their children, sent the morning after any child practised.

- **Subject:** "Yesterday on owlrnd: Scout did 2 exams · Jem had a quiet day".
- **Opening:** the date, and one line saying who practised and for how long.
- **One card per child who practised:**
  - time practised, points earned yesterday, and points in total;
  - **exams marked:** track, exam number, time, minutes, and score. Checkpoint, end-game, test prep practice and mock test papers carry a tag;
  - **topics that changed:** topics that became strong, mastered or "needs work" yesterday, each with one line (from the marking; no new AI call);
  - **flashcards:** sessions per track, cards seen and how many the child got;
  - **goals:** progress on each track practised ("2 of 3 exams · 9 of 10 topics strong"), or "Goal reached" or "Waiting for new topics";
  - **missing piece:** found or cleared yesterday, one line pointing to the email already sent;
  - **up next:** the exam that is ready, or one still "being prepared". An exam submitted but not yet marked says "Being marked".
  - a button to the child's tracks.
- **Children who didn't practise:** one line ("No practice yesterday. Algebra exam 3 is ready when Jem is.") plus the day they last practised.
- **Footer:** why they get it, the send time and time zone, and links to stop these emails and to email settings.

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
- Domain (pure, unit-tested): `dayWindow(date, tz)`, `summariseDay(rows) → DigestModel`, `subjectLine(model)`, and the "quiet day" and "nothing to send" decisions.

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
