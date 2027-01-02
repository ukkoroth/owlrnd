# 10. Open decisions and working defaults

Use the default until the owner decides. Keep each one configurable.

| Topic | Working default | Rules |
| --- | --- | --- |
| Technology stack | Not decided. Confirm with the owner before starting. | none |
| Goal form | "X / 10 or better in N exams in a row", X = 8, N = 3; parent can change | §3 |
| Goal coverage *(owner, 2026-11-15, 0.2; built)* | Every active topic strong as well as the score run (`rules.goal.coverage = all_strong`); alternatives `all_tested` or `off`. The goal reads "…, with every topic strong"; progress shows "3 of 3 exams · 10 of 12 topics strong" | §3 |
| Strong topic | At least 80% of its last 5 questions correct, with at least 3 answered | §4 |
| Topic mix per exam | 50% needs work, 30% not tested, 20% strong repeats | §4 |
| Revision after adding topics | About 2 questions per exam from earlier topics | §3 |
| Repeat window | No identical question within 3 exams, except a deliberate retry of a miss | §4 |
| Marks per question | Multiple choice and short answers 1; long answers 2 or 3 | §6 |
| Score shown | Out of 10, scaled from marks, rounded | §6 |
| Suggestion order | Nearest test date, then longest since practice, then most weak topics | §7 |
| Code expiry, tries, resends | 10 minutes; 3 tries; 5 resends per hour | §1 |
| Password minimum | 8 characters | §1 |
| Points values and daily cap | As in the table in §8; full points for the first 5 exams a day | §8 |
| Level thresholds | 500, 2,000, 5,000, 10,000, 20,000 | §8 |
| Time zone for "today" | The student's time zone, set from the parent's device at sign-up | §9 |
| What Archive does | Hides a goal-reached track from the student; history kept | §2 |
| Session length *(owner, 2026-11-16)* | Signed in until Sign out, or 30 days without use, for every account type (as 0.1), sliding. Set per type in `rules.ts` | §1 |
| Track colours *(owner, 2026-11-16)* | Each track gets its own colour from a fixed palette of 8 (light fill, dark text, ≥ 4.5:1; no reds or pinks, which mean "needs work"), the one the learner's tracks use least, when it is created. Shown as a tag (the chapter part of the name), the drawing and the score ring (the left edge that showed progress to the goal was taken off, owner 2027-01-02) | none |
| Exam counts *(owner, 2026-11-16)* | The dashboard shows the total exams completed at the top right (with today's count). Each exam also gets the learner's overall number when it starts ("Your exam 23" on the result); suggestion cards show no number | none |
| Parent-created accounts *(owner, 2026-11-16)* | Always the parent's: codes go to the parent and the parent sets up the tracks. No handover to the child in 0.2 (roadmap item 18) | §1 |
| Open sign-up *(owner, 2026-11-15; built in M8)* | No invitation needed on either path. `rules.access.inviteOnly` closes sign-up again; `/get-access` then works as before. At 0.2 release, `npm run access -- announce` emails everyone still on the waiting list | §1 |
| Ages from the date of birth *(M8, M10)* | "For me" from 13 (owner, 2026-11-16); 13–17 with a parent's consent; children a parent adds 3–18. Optional for children added in 0.1 (set on 5e) | §1 |
| Under-18 consent *(owner, 2026-11-15; built in M10)* | Practise while pending (`rules.consent.under18Mode`; `block_until_consent` is the alternative). Link valid 7 days, one reminder after 3 days, practice pauses after 30 days without an answer. Email code only. Declining also needs the code. The read-only progress view is stored only; its page comes in 0.2.x. **Legal review before launch** (editions §2.4) | §1 |
| How it works page *(owner, 2026-12-30)* | `/how-it-works`, linked from the header and the landing page: "Exam-ready, in fewer exams.", how each paper is planned, and the research behind it, every study linked. Claims about owlrnd follow `05-rules.md`; the studies are about the methods, and the page says so. The landing page keeps its Rank-ready lead and gets only small updates for new features | none |
| Landing page *(owner, 2026-11-16)* | The Rank-ready hand-off (`landing-handoff 3`) word for word, except: the exam paragraph says "Multiple choice and short written answers" (no numerical answers in 0.2); the open-source section and header GitHub link stay; every package card shows "Coming soon"; the paper and parent screenshots stay the HD captures of the app | none |
| One email, one account *(owner, 2026-11-16)* | An email belongs to a parent or a self-managed learner, never both; sign-up refuses an email the other kind of account uses | §1 |
| AI allowance *(owner, 2026-11-15; $5 from 2026-11-16, was $10)* | $5 of Claude use per account holder (a family, or a self-managed learner) for the whole demo, not per month. At the limit new chats and exams pause (marking still finishes) and the account is asked to contact owlrnd to buy a package. The owner can raise one account's limit with `npm run ai:allowance` | §1 |
| Forgot password, unknown account *(owner, M1)* | Say "We couldn't find that username or email." | §1 |
| Code scope | A new code cancels earlier unused codes for the same person and purpose only (a student's sign-in code doesn't cancel the parent's or a sibling's); the 5-per-hour limit is counted the same way | §1 |
| Wrong passwords | 10 failed sign-ins for a username or email within 15 minutes pauses sign-in for it | §1 |
| Password change or reset | Signs out other devices | §1 |
| Parent sets a student's password *(owner, M2)* | Signs the student out of every device straight away | §1 |
| Class | Free text; a bare number is shown as "Class N" ("10" → "Class 10") | §1 |
| Student usernames | 3–30 characters: letters, digits, dot, dash, underscore; never "@"; unique across the app ignoring case | §1 |
| Pronouns | The app doesn't know a child's pronouns, so wording uses the child's name or "they" (the mockups' "him/his" is sample text) | none |
| Question types *(owner, M3)* | Multiple choice and short answers only in 0.1; no long typed answers (screens 4.1g, 4.2c and key-point marking unused for now). At least half of each exam is multiple choice | §4, §6 |
| Track chat drafts | The chat is saved as a draft track (never shown to the student), so leaving and coming back keeps it; "Start over" deletes it | §2 |
| Creating a track | Only the parent's "Create track" button makes a track live, and only once the AI marks the preview as agreed and it has a name, 1–12 topics and a goal | §2 |
| Photos in the chat | Resized in the browser to at most 2000 px (JPEG) before upload; up to 10 files per message; PDFs up to 15 MB. Each photo is sent to Claude once; later turns use the text read from it | AI §1 |
| First exam | Written in the background as soon as the track is created: up to 10 questions spread evenly over the topics (more than 10 topics: the first 10, the rest next time) | §4 |
| Paper reading order *(owner, M4)* | Two columns on wide screens, read down the left column then the right (as in 4.1b); one column below 1024 px | §5 |
| Section headings | When a paper has both kinds of question: "Section A · Choose one answer" and "Section B · Write a word or one sentence"; each heading moves with its first question | §5 |
| Leaving an exam | Answers are saved as the student works; "Leave exam" returns to the dashboard and the exam shows "Continue". No time limit | §5 |
| M4/M5 split | M4 ends at "submitted"; marking, the score, points and writing the next (adaptive) exam come in M5 | §4, §6 |
| Topic strength with few answers *(owner, M5)* | Strong: ≥ 80% of the last 5 with ≥ 3 answered. Needs work: any miss and not strong. Not tested: nothing answered, or only 1–2 answered and all right | §4 |
| This exam's strengths (4.1e) | A topic counts as a strength in an exam at ≥ 80% of its questions in that exam | §6 |
| Short-answer marking | Blank → wrong; same as the expected answer (ignoring case, spaces, punctuation) → right without the AI; anything else → the AI, one call per exam, with a one-line reason for each miss | §6, AI §4 |
| Retries | *(Changed 2026-11-18, question pool)* Every missed question gets a new wording in the next pool top-up and can come back after 3 exams; right answers never come back; no question is repeated word for word | §4 |
| How new exams are made | Per track; default "Ready at once" (pool); "Freshly written after each exam" on request (owner, 2026-11-18) | §4 |
| Question pool | Batches of about 2 exams (20 questions at most); top up below 10 unused or at 5 misses waiting for new words; first batch only after exam 1 is marked (`rules.pool`) | §4 |
| Next exam | Written in the background right after marking, unless the track is paused or has reached its goal; resuming a paused track writes it then | §2, §3, §4 |
| Add material on an active track *(owner, M6)* | Through the chat: the AI explains how the plan changes (new topics from the next exam on, goal kept or changed) and nothing changes until the parent presses Apply changes. The goal and its progress stay unless the parent changes the goal, which restarts progress at 0 | §2, §3 |
| Goal progress after a restart | Counts only exams after the restart (`goal_since_exam`), so earlier qualifying exams don't count towards the new goal | §3 |
| Archive | *(Changed 2026-11-18, roadmap 22)* Any track; hidden from the learner, history kept and listed under "Archived tracks" with Restore (back to the status it had) and Delete (for good; points stay). An open exam is discarded on archive | §2 |
| Restart | A track starts again from exam 1 as the type picked; the old exams are kept on an archived copy, points and flashcards stay (owner, 2027-01-02) | §2 |
| Level up and end-game | The short papers on the last few topics are "Level up" (were "End-game"); "End-game" is now the last exams before the goal: every topic mastered and at least 1 good exam in the run. A Level up exam below the goal's score doesn't reset the run (owner, 2027-01-02) | §3, §4 |
| Activity grid weeks | Sunday at the top of each column (Mon / Wed / Fri labelled); on narrow screens it scrolls and opens on the latest weeks | §9 |
| Rushed papers *(owner, 2026-11-26)* | Hand in only with at least half the questions really answered (blank and random typing don't count) and not sooner than 10 seconds per answer; no "Submit anyway". `rules.rushGuard` | §5a |
| Humanities marking *(owner, 2026-12-15)* | Geography, history, civics and similar tracks: short answers marked for the idea; any true, relevant point counts even if not in the chapter; a mark per part (at most 3); an amber "As per the textbook: …" note when marks are given for other words. Subjects and part limit in `rules.subjects` | §6 |
| Second languages *(owner, 2026-12-26; English explanations and transliterated answers confirmed)* | Hindi and similar: paper in the language, explanations in simple English; form questions need the form right, meaning questions the idea; transliterated Hindi (English letters) accepted except for spelling; Hindi typing on by default for typed answers, letter by letter for spelling and sandhi (owner, 2026-12-26); "Correct form: …" for a slip that cost nothing. Languages in `rules.subjects.languages` | §6 |
| Learn first *(owner, 2026-12-30)* | For chapters not taught in class yet: parts of 3 topics, a short lesson and two checks per topic, then an easier exam that waits for the lessons (a parent can open it). Answers from memory after the lessons, missed ones again on later days *(2027-01-02)*. Basics done = 5 / 10 or more with half the typed answers right on two different days, in exams that are mostly typed, and every topic right once. `rules.learnFirst` | §9g |
| Track types *(owner, 2027-01-02)* | Fast Track (only exams), Learner Track (lessons and exams, day by day), Fast + Learner Track (lessons and exams in one sitting, 6-question part exams). One finish for all three. Switched on Tracks. "Your plan" once per track. `rules.trackTypes`, `rules.learnFirst.quick` | §9h |
| Expected score *(owner, 2027-01-02)* | Last 5 answers per topic (was 8), multiple choice at 0.7, a prior of 60% worth 1 answer (was 1.5), 30% for a topic never asked, at most 95%. `rules.expectedScore` | §4a |
| Drawing per track *(owner, 2027-01-02)* | Flat, in the track's colour, across the top of cards; small beside the name elsewhere; a symbol until it is drawn. `rules.covers` | §9i |
| Cards and the track's page *(owner, 2027-01-02)* | One short card everywhere, expected score as a ring on the drawing, the rest on the track's page. About a minute a question: `rules.activity.minutesPerQuestion` | §9j |
| Activity *(owner, 2027-01-02)* | An in-app list only, no emails or push; 30 lines at a time (`rules.activity.logPage`); only goals, weak spots, changed marks and failed writing are counted | §10a |
