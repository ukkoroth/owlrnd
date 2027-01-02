# 5. Business rules

These rules are the source of truth. Values marked **(default)** are working defaults listed in `10-decisions.md`; keep them configurable.

## §1 Accounts and sign-in

**Roles.** Two roles: parent and student. A parent has many students. A student belongs to exactly one parent.
From 0.2 (editions §2.3) a student (learner) is either **parent-managed** (as below) or **self-managed**: they sign in with their own email, receive their own codes and control their own tracks. The **account holder** is whoever controls an account: the parent for a parent-managed learner, the learner themselves when self-managed. One email belongs to one account, parent or self-managed learner, never both *(owner, 2026-11-16)*.

**Sign-up** *(0.2)*. The first screen asks **Who is this account for?** (sm-1a): **For me** creates a self-managed learner, **For my child** a parent account. Sign-up is open to everyone (no invitation needed); `rules.access.inviteOnly` can close it again.

**Learner sign-up ("For me").**
- Name, email, password and date of birth, and agreement to the terms and privacy policy (recorded with the policy version).
- 18 or over **(default)**: the account is made and the email verified with a 6-digit code, as for parents.
- 13 to 17 *(M10; 13 is the owner's minimum, 2026-11-16)*: the account is made too, and after verifying the learner gives a parent or guardian's name and email (sm-1d). Under 13: no account; a parent sets it up ("For my child").

**Parent consent for under-18 learners** *(0.2, editions §2.4)*.
- The parent is emailed a link, valid 7 days **(default)**, and reminded once after 3 days **(default)**. The parent needs no account. Opening the link sends a 6-digit code to the parent's email (same rules as codes below); the parent ticks the consent box and chooses **I agree** or **Decline**. Both answers need the code. The parent can also ask for a read-only progress view (stored; the page comes later). The parent gets no control over tracks.
- The parent's email can't be the learner's own or another learner account's.
- While consent is pending the learner practises as normal **(default: `practise_while_pending`)**, with a banner offering Resend and Change email. With no answer 30 days **(default)** after the first request, practice pauses (no exams opened or written) until a parent agrees. The setting `block_until_consent` pauses practice until consent instead.
- **Decline** closes the learner's account and deletes its data, as Delete account does. Every request, code, reminder and answer is kept as an audit record, without practice data.
- The email can't belong to a parent or another learner (one email, one account).

**Parent sign-up.**
- Name, email and password. Password at least 8 characters **(default)**.
- After sign-up, a 6-digit code is emailed to verify the address. The account cannot be used until it is verified.

**Students.**
- Created only by their parent: name, class, date of birth *(0.2; 3 to 18 years old **(default)**)*, username and password. No email.
- Usernames are unique across the whole app.
- A student cannot change their own password; the parent sets a new one on the edit screen (5e) or the student uses "Forgot password" (5g), which also sends the code to the parent.

**Sign-in (every account type).**
1. One screen (3a): "Email or username", plus password. Parents and self-managed learners use their email; parent-managed learners their username. After signing out, nothing is pre-filled.
2. If they are correct, a new 6-digit code is emailed to the **account holder's** email: for a parent, their own; for a parent-managed student, their parent's; for a self-managed learner, their own.
3. The code screen (3b) shows that email masked (for example `u•••@example.com`). For parent-managed students the text says to ask their parent for the code; a self-managed learner is told it went to their own email.
4. On success, a parent lands on Your students (2k) and a student on their dashboard (3c).

**Codes** (verification, sign-in, password reset).
- 6 digits, single use, valid for 10 minutes **(default)**.
- A new code makes earlier unused codes invalid.
- Wrong code: show an error with the tries left. After 3 wrong tries **(default)** the code is invalidated and a new one is sent automatically (5f).
- "Send a new code" is available at any time; limit resends to 5 per hour **(default)**.

**Password reset** (5g, 5h). Enter username or email; a reset code goes to the account holder's email; enter the code and a new password twice.

**Sign-out.** From the profile menu at the bottom of the sidebar (5a, 5c). It ends the session on that device.

**Staying signed in.** A session ends at Sign out, or after 30 days without use, for every account type **(default; owner, 2026-11-16)**. Using the app restarts the clock.

**Email change** (parent). Needs a code sent to the new address before it takes effect.

**Remove a student** (5e). Deletes the student's account, tracks, exams and points after a confirmation. It cannot be undone.

### §1s Sign-up spam guard *(owner, 2026-12-12)*

On 2026-12-09 bots used the sign-up form to send an advert with a link, typed as the name, to strangers' addresses in the confirmation email. So:

- A name (any name the app saves: account holder, learner, parent for consent, contact and get-access forms) is at most 60 characters: letters in any alphabet, digits, spaces, dots, hyphens and apostrophes, with at least one letter and no web address ("t.ly", "example.com"). Otherwise: "Use just a name: letters, spaces, dots, hyphens or apostrophes."
- A code email to an address not yet confirmed (confirm your email, confirm your new email) starts "Hi," with no name.
- Both sign-up forms carry a hidden field people never fill in, and the time the page was opened. A filled-in hidden field, or a form sent within **3 seconds (default, `rules.access.signUpMinSeconds`)**, creates nothing and sends nothing: "That didn't go through. Please wait a moment and try again."

## §2 Tracks

- A track belongs to one student. Its name includes the subject, for example "Physics: Current electricity" or "Maths: Quadratic equations".
- A track has: name, topics (found by the AI from the parent's material), the material itself (messages and attached files), optional test date, goal, and status.
- **Status:** `active`, `paused` (by the parent) or `goal reached` (stopped).
- Only active tracks produce new exams. Paused and goal-reached tracks keep their history.
- The parent creates tracks in the AI chat (2e, 2f). Nothing goes live until the parent confirms.
- **Create track** works as soon as the preview has a name, at least one topic and a goal (the test date is optional), whether or not the chat has finished agreeing it; the parent can create it then or keep refining. Until then the preview card marks what's still needed in red (owner, 2026-11-16).
- Pause and resume are parent actions. *(2026-11-18, roadmap 22)* **Archive** works on any track (active, paused or goal reached): it leaves the learner's dashboard, suggestions and lists, keeps its history, and discards an exam that is ready or in progress (the confirmation says so). **Restore** puts an archived track back to the status it had; an active one gets its next exam written. **Delete** removes a track for good (topics, chat and material with their files, exams, answers, flashcards) after a confirmation that names it; points already earned stay. Only the controlling account can do these.
- *(Owner, 2027-01-02)* **Restart**, between Archive and Delete, starts a track again from exam 1. It asks first, and as which track type (§9h; the present one is picked; a sample track has only exams). The name, topics, goal, test date, material, drawing and flashcards carry over and every topic is untested again. The exams so far stay with the old track, which moves to Archived tracks, where it can be opened, restored or deleted; they stay in Past exams and the activity charts. Points stay. An exam ready or in progress is discarded. Works on active, paused and finished tracks; the new one is always active. Logic: `server/trackRestart.ts`. Not the same as adding topics to a finished track (§3), which goes on with the same one.
- "Select from packages" is not available in 0.1; show it as Coming soon (2c).

## §3 Goals

- Every track has one goal of the form **"score X / 10 or better in N exams in a row, with every topic strong"**. Suggested default: X = 8, N = 3 **(default)**. The parent can change X and N in the chat.
- Goal progress counts consecutive qualifying exams in that track and resets to 0 on an exam below X. *(2027-01-02, owner)* A Level up exam (§4) below X leaves it as it is; one at X or more counts.
- **Coverage (0.2, owner 2026-11-15):** every active topic on the track must also be strong (§4). Revision topics after a restart don't count. Setting: `all_strong` **(default)**, `all_tested` (each topic answered at least 3 times and none needs work) or `off` (score run only, as in 0.1).
- When progress reaches N **and** coverage holds, the track's status becomes `goal reached`: it stops producing exams, the student sees "Goal reached" with no Start button, and the parent sees "Add topics to continue".
- **The end-game** *(2027-01-02, owner)*: the last exams before the goal. An exam is called that when **every active topic is mastered** (strong, on older tracks) **and the run has at least 1 good exam** (X or better; a Level up exam counts, a checkpoint doesn't). The card's tag says End-game, the button **Start end-game**, the Next line what X or better brings ("8 or more reaches the goal"); the result page and the daily email say it too. Below X the run is 0 again and exams have their usual name. Only the name changes: the exam, its marks and the goal are as before, and a checkpoint keeps its name. Logic: `domain/goals.inEndGame`.
- **Restarting** (2j): the parent adds material in a chat; the AI finds the new topics; earlier topics stay as revision (about 2 questions per exam **(default)**); the parent agrees a new goal; status returns to `active` with progress 0.

## §4 Building exams (adaptivity)

Adaptivity happens **between** exams. The whole paper is shown at once and does not change while the student answers.

- An exam has at most **10 questions**.
- **Question types in 0.1:** multiple choice (4 options, one correct), short answer (a word or one sentence), and long typed answer (a few sentences).
- **Topic strength** per student per topic: `strong`, `needs work` or `not tested`. A topic is strong when at least 80% of its last 5 questions were answered correctly, with at least 3 answered **(default)**. *(2026-12-02, owner)* Once strong, a topic stays strong until fewer than 60% of its last 5 are right (under 3 of 5) **(default)**, checked after each exam; to become strong again it needs 80% once more.
- **First exam in a track:** covers every topic about evenly.
- **Later exams:** about 50% weak topics, 30% not-tested topics and 20% strong topics as repeats **(default)**. When there are no weak or untested topics, fill with strong topics at a slightly harder level.
- *(2026-12-02, owner)* **End-game papers**, called **Level up** on screen and in emails *(2027-01-02, owner; was "End-game")*. When only a few of the track's active topics aren't strong yet (needs work or not tested) and at least 2 are strong **(default)**, the next exam is a short paper. "A few" grows with the track: 20% of its active topics, rounded, and at least 2 **(defaults)**, so 2 on tracks of up to 12 topics and 3 on 13 or 14. The paper has 2 questions per topic left, at least 4 **(defaults)**, plus 2 repeats from strong topics, taken in turn **(default)**, and no revision questions: 6 questions with 1 or 2 topics left, 8 with 3. It is scored out of 10 as usual (§6) and counts towards the goal, but a score below the goal's doesn't reset the run *(2027-01-02, owner)*: most of the paper is on the weakest topics. The learner's button says **Start Level up** (or **Continue Level up**) instead of "Start exam N". Not used when goal coverage is `off`. Settings: `rules.exam.endGame`.
- A question the student missed may come back, reworded, in a later exam. Do not repeat an identical question within 3 exams **(default)** unless it is a deliberate retry of a miss.
- *(2026-11-18, owner; roadmap 23)* **Question pool.** Exam 1 of a track is written on its own. After it is marked, questions are written in batches (about 2 exams' worth, at most 20 per call, **defaults** in `rules.pool`) and each later exam is **picked** from the track's unused questions with the mix above, so it is ready at once. The pool is topped up in the background when fewer than 10 unused questions remain or 5 misses are waiting for new words.
  - A question the student got right never comes back. A missed one comes back only in **new words** (written in the next top-up), and not within 3 exams of the original. Its exact wording is never asked again.
  - Picking from questions already written uses no AI, so exams carry on while the AI allowance or monthly budget is used up, until the pool runs out; then the next exam is on hold as before.
  - *(2026-11-18, owner)* **Per track, whoever controls it chooses "How new exams are made"** on the track's page: **Ready at once** (the pool, the default) or **Freshly written after each exam** (each exam written by the AI after the last is marked, with up to 2 misses reworded in the very next exam). A change applies from the next exam; unused pool questions are kept. Not offered for sample tracks.
- Questions stay within the track's topics and material and at the student's class level (see AI §6).
- The result screen states what the next exam will focus on, using these rules.

## §4a Expected score *(owner, 2027-01-02)*

An estimate, in percent, of what the learner would get if the exam on the chapter were now, so that they can stop at a score they are happy with. It is on every track card and on the result page, with the change since the last exam, from the first marked exam on. It changes no exam, goal or point.

- Per topic: the share right of its last 5 answers, as many as the topic strip (§9j). A multiple choice answer weighs 0.7 of a typed one, as it may be a guess. One answer's worth of 60% is added, so that a single answer doesn't decide. A topic never asked counts as 30%.
- The score is the average over the chapter's topics, never above 95%.
- **How well it predicts** (2027-01-02): replaying 166 normal exams from the live site, the next score was 5 points above it on average, and 12 to 13 above when it said 60 to 79. A single exam differs by about 18 points. *(Was the last 8 answers and a pull of one and a half: 6 points above on average, 15 to 16 in that range, because mistakes from a track's first exams stayed in it.)*
- Settings: `rules.expectedScore`; logic: `domain/expectedScore.ts`.

## §5 Exam paper layout

- An exam page is never taller than the browser window; **the page never scrolls**.
- **The newest answer is kept** *(owner, 2027-01-02)*: answers are saved as the learner works, each with the time it was typed. A save that arrives late never replaces a newer one from the same browser tab; between two tabs or devices, the last to arrive counts.
- Questions are laid out at normal size, measured, and placed page by page until the next one would overflow. Do not use a fixed number per page.
- A question never splits across pages; it stays with all its options or its answer box.
- Text is never shrunk below 16px to make questions fit; move them to the next page instead.
- On window resize, page the questions again, keep every answer, and keep the student on the page holding the question they were on.
- Show "Page X of Y" at the bottom left, with Next and Previous beside Submit. **Submit appears only on the last page.**
- Question numbers run continuously across pages.
- Answers are kept when moving between pages and if the student leaves and returns before submitting.
- **Submitting with blank questions** shows a warning naming them (4.1c). Blank answers count as wrong.

## §5a Rushed papers *(owner, 2026-11-26)*

- A paper can be handed in only when **at least half its questions are really answered** **(default)**: a chosen option, or typed text that isn't blank or random typing ("pojwecxnwdc"). If not, the paper says "Answer at least N questions", names any answers that look like random typing, and offers to go to the first question still to answer. There is no "Submit anyway".
- A paper can't be handed in **sooner than 10 seconds per answer** after it was started **(default)**. If it is, the paper says "Take a little more time" and how many seconds are left.
- Checked in the paper and again on the server when submitting. Both values are in `rules.rushGuard`.

## §6 Marking

- Multiple choice is marked immediately.
- Short answers accept reasonable spelling mistakes and equivalent wording; the AI judges equivalence against the expected answer.
- Long typed answers are marked by the AI against a list of key points, with partial marks.
- *(2026-12-15, owner)* **Humanities tracks** (geography, history, civics, economics, social studies and the like; set when the track is created, otherwise read from the subject in the track's name, `rules.subjects`): short answers are marked for the idea, not the textbook's wording, and any valid point that is true and relevant counts, even if it isn't in the chapter. A short answer asking for several things ("name three…", "town and state") has one mark per part, up to 3 **(default)**, shown on the paper as "[N marks]"; it counts as right for topic strength and mastery only with every part. When marks are given for an answer worded differently from the textbook, the marked paper adds "As per the textbook: …" in an amber box, so the learner knows how to write it in the exam. Science, maths and English tracks are marked as before.
- *(2026-12-26, owner)* **Second-language tracks** (Hindi, Sanskrit, Marathi, French and the like, `rules.subjects.languages`; read from the track's name, or set when it is created): the paper is written in the language, explanations in simple English. A question on a form (spelling, gender, agreement, sandhi…) needs that form right; a question on meaning is marked for the idea, and spelling and grammar cost nothing. Other correct words and accepted spellings (हिंदी/हिन्दी, गए/गये) are right. Transliterated Hindi (typed in English letters) counts, except where the spelling is what's tested; an answer in English doesn't. A short answer asking for several things has a mark per part, as for humanities. A slip that cost nothing is shown as "Correct form: …" in the amber box. In checkpoints, content points never lose marks for language, and the same kind of slip counts once. On Hindi papers, typed answers have **Hindi typing** *(2026-12-26, owner)*, on by default: a word in English letters turns into Devanagari at the next space, with other likely words to pick from, and Backspace brings the letters back. It is built to keep the ending typed (खाया, खाई, खाए), which carries gender and number. In a question on spelling or sandhi it goes letter by letter, so every matra is the learner's. It starts off when the answer is to be in English, and the learner can switch it off for every box. No picture questions, and no browser spell check on the paper. Why: `plan-second-language.md`.
- While typed answers are being marked, the student sees "Marking your answers" (4.1d) and may leave; the result appears on the dashboard when ready.
- **Score:** each question carries marks (multiple choice and short answers 1 mark; long answers 2 or 3 marks **(default)**). The score shown is out of 10, scaled from total marks and rounded to the nearest whole number **(default)**.
- The marked paper (4.1f) shows the correct answer, the student's wrong answer and a one-line reason for each miss. Marked written answers (4.1g) show a verdict, marks, what a full answer includes and short feedback.
- After marking, update topic strength (§4), goal progress (§3) and points (§8).

## §6a Check this mark again *(owner, 2026-12-31)*

- On the marked paper, every answered question that lost marks has **Check this mark again**, for the learner and for their parent (permission `recheckMark`), with room to say why. Blank answers can't be checked. **Once per question**; a check that failed for a technical reason can be asked again.
- The AI looks at the question, figure, key, answer, photos and the track's material afresh (AI §14). **A mark can go up or stay, never down**, and the learner gets a short reason either way.
- **Full marks** for: a wrong key, or a question that depends on a limit it neither gives nor points to; a right answer in other words or by another method; a typing slip whose meaning is beyond doubt; an answer simply marked wrong. **A mark per part** (2 or 3) when a one-mark short answer asked for several things and some were right: the question carries those marks from then on. Otherwise the mark stays.
- A raised mark changes the exam's score (which never goes down), the topic result, the goal and the points: only what it adds, as lines of their own. If that meets the goal, the track stops and its waiting exam is dropped, unless an exam is being taken, marked or written. A next exam already prepared otherwise stays. Flashcards made from a question found at fault are removed.
- Exam history shows "1 mark checked again, 1 raised". At most 20 checks a day per learner **(default)**; checks need AI allowance and budget, unlike marking. Settings: `rules.recheck`.
- Marking itself is unchanged. New science and maths short answers carry one mark, so each asks for **one thing**, and any question states a limit its answer depends on (AI §3).

## §7 Suggestions on the Today tab

- Show up to 3 suggested exams, at most one per track. When more active tracks have an exam waiting, a **See all tracks** link follows the cards.
- Only active tracks are eligible.
- **Always kept** *(owner, 2026-12-29)*: every exam in progress (even if that makes more than 3), and the track practised last (latest exam handed in) once its next exam is ready. The order below fills the other places.
- Order **(default)**: the track with the nearest upcoming test date first; then tracks not practised for the longest time; then the track with the most weak topics.
- **Cards are shown most recently active first** *(owner, 2026-12-10)*: the rules above pick which tracks are suggested; on Today, those exams, test prep rounds and exams being prepared show in one list, the track with the latest exam started or handed in (test prep rounds included) first. The first card with a button gets the filled one.
- **Completed tracks too** *(owner, 2026-12-11)*: Today's Completed list (tracks at their goal) is in the same order, most recently active first.
- When the student finishes a suggested exam, a new suggestion takes its place, so a keen student can keep practising.
- Show "N completed today".
- **First day** (3f): no exams taken yet; show the one available exam and a short explanation.
- **Nothing to practise** (3g): no active tracks; list each track with its status.

## §8 Points and levels

Points reward effort and improvement more than raw marks. Points only add up; they are never spent or taken away.

| Event, per exam | Points |
| --- | --- |
| Finish an exam | 10 |
| Each correct answer | 2 (up to 20) |
| Each extra correct answer compared with the last exam in the same track | 5 |
| A weak topic becomes strong | 10 each |
| A perfect 10 / 10 | 10 extra |
| First exam of the day, when the student also practised the day before | 5, or 10 from day 7 of an unbroken streak |
| Finish a flashcard session of 8 or more cards *(0.3)* | 5, for at most 2 sessions a day in each track **(default)**; none per card |

- Full points apply to the first 5 exams a day **(default)**; after that only correct answers score.
- Worked example: 8 / 10, up from 6 last time, on day 4 of a streak: 10 + 16 + (2 × 5) + 5 = **41 points**.
- The result screen shows the breakdown; the points page shows today's breakdown and the rules.

**Levels** (by total points) **(default thresholds)**:

| Level | Points |
| --- | --- |
| Explorer | 500 |
| Trailblazer | 2,000 |
| Champion | 5,000 |
| Mastermind | 10,000 |
| All-rounder | 20,000 |

The sidebar shows the total and current level on every student screen. The parent sees the same total and level.

## §9 Activity charts

- Count **completed exams per day** in the student's time zone.
- **7-day bar chart:** the last 7 days ending today; the count above each bar; today highlighted.
- **26-week activity grid:** one square per day for the last 26 weeks, weeks as columns, days as rows, today outlined. Five shades for 0, 1, 2, 3 and 4 or more exams.
- Shown on the student's Today tab (3c) and on each student card on the parent's students page (2k). Both show the same data. *(2026-11-18, owner)* On the Today tab they show from the student's first day (3f), empty until the first exam, once the student has a track.
- *(2026-11-18, owner)* **Overall scores chart** at the top of Recent exams (3d), once an exam is marked: one bar per marked exam across all tracks (the latest 50, oldest first), score out of 10, all in one colour, the track named in each bar's tooltip; above it the number of marked exams, the average score and, after more than 5 exams, the average of the last 5 (one decimal); below it each track's labelled tag with its exam count, average and latest score, the most practised first.
- *(0.3)* Flashcard sessions (with at least one card answered) show on the 7-day chart as a separate, narrower teal series with a legend, only when there were any that week. They are never counted as exams: not in the 26-week grid, "exams completed", streaks or exam numbers.

## §9a Flashcards *(0.3)*

Practice, not assessment: flashcards never change an exam score, topic strength, goal progress or streak. Details and defaults: `docs/plan-0.3-flashcards.md` and `rules.flashcards`.

- **Deck:** about 6 cards per active topic when a track starts (up to 60), up to 3 cards from missed questions after each marked exam, top-ups of 10; at most 200 per track.
- **Session:** up to 10 due cards, lower boxes and weaker topics first; with none due, a top-up is written first. Running and goal-reached tracks only (not paused or archived).
- **Spacing (Leitner):** Got it moves a card up a box (1–5), Not yet back to box 1; due again after 1, 2, 4, 8 or 16 days. "Known" = box 4 or higher.
- **Practise · N flashcards:** N = cards due now, up to 10; with none due, the top-up size, shown as "N new flashcards"; no button while the starter deck is still being written (the first exam comes first) or when nothing is due and the deck is full.
- **Exams and cards rarely repeat each other's wording** (at most one near-copy per paper or batch after one rewrite; AI §7).
- **Points:** see §8.
- **The parent sees** a child's flashcard activity, not the cards: sessions in the last 7 days and cards known, on 2k and per track.

## §9b The missing piece *(owner, 2026-12-02)*

After each marked exam, a topic that keeps slipping is checked for a repeated mistake. Settings in `rules.missingPiece`.

- **When a topic is checked:** the track has had at least 5 marked exams; the topic is active and not strong; the exam just marked missed it; its last 8 answers hold at least 2 misses from at least 2 different exams; and it wasn't checked in the last 3 exams. If several topics qualify, the one with most misses is checked.
- **The check:** the AI reads the topic's last 8 misses that have an answer (blanks carry no mistake to read, so a learner who has stopped answering is judged on what they last wrote; it looks back over up to 30 misses) and decides whether at least two from different exams share one mistake (AI §9). If not, nothing happens and the topic waits 3 exams. Fewer than two answered misses: no check.
- **Owner tool:** `npm run live:access -- missing-piece <track id> "<topic>"` checks one topic now, after the track's latest exam, without the usual rules (refused while a piece is open).
- **One open missing piece per track.** It clears when its topic becomes strong (§4).
- **Emails, always on (no setting):** when a missing piece opens (saying the next exam waits for the lesson's check, when it does) and when it clears. Passing the check sends nothing.
  - Parent-managed learner: to the parent, with one example of the learner's own wrong answer and a link to the track.
  - Self-managed learner under 18 whose parent agreed and asked to follow progress: to that parent, without quoting answers (the consent email promised the parent would not see them) and without a link.
  - Anyone else: no email.
- **The lesson and the waiting exam:** when a piece opens, the AI writes a four-step lesson (AI §10). Until it's passed, the next ready exam waits: every Start button becomes the violet "The missing piece" button with a note on the card, and opening the exam goes to the lesson. An exam already started is never held.
  1. The idea: headline, lead, three points, and the learner's own wrong answers, each with a line on what went wrong.
  2. The key idea, with a step-through animated picture where one helps (Back, Next, From the start); otherwise the three points again.
  3. Check it: four questions, each on a different part of the idea, marked on the server. A miss shows the reason and the right option, and that question is spent: the learner asks for a new question on the same idea (the slot's next one, round again after the last). The exam opens only when all four are right.
  4. The exam is open, with Start exam.
- A parent can open the exam without the check from the track page ("Open the next exam now"); the learner can't (permission `unlockMissingPiece`, parent only).
- If the lesson can't be written, the piece goes on without one: the parent is still emailed and the exam doesn't wait.

## §9c Test prep *(owner, 2026-12-10)*

On a track that reached its goal (§3) the learner can press **Test prep**, for example the day before a real test. Nothing is written until it is pressed; there is no reminder or banner before the test date. Details and defaults: `docs/plan-test-prep.md` and `rules.testPrep`.

- **Who:** the learner (self-managed, or a parent-managed child), as practice (§10 `practise`). A parent sees the rounds in exam history, labelled "Test prep · round N" ("Test prep · round N · mock test" for a mock test).
- **Round 1:** 10 questions **(default)** aimed at the topics missed over the track's **whole history**, not just the last 5 answers: each topic's share of answers missed, each exam back weighing 0.85 as much **(default)**. At most 4 questions on one topic **(default)**; the rest, and at least 10% **(default)**, are harder questions on topics never missed. Up to 2 questions are new wordings of the hardest topics' latest misses **(default)**.
- **Practice until ready, no limit on rounds** *(owner, 2026-12-10)*. A **weak topic** is one missed in its **last 5 answers (default)** before test prep, or missed during test prep, or never answered *(owner, 2026-12-10; was: missed at any point, which made nearly every topic weak on a long track)*. It is **cleared** when answered right **2 times in a row (default)** in test prep; a miss, in a mock test too, starts it again. Each practice round asks **2 questions (default)** on each topic not cleared yet, hardest first, starting with a new wording of its latest miss: **4 to 10 questions (defaults)**, topped up with cleared topics to keep them fresh. Cleared topics drop out, so rounds get shorter.
- **A stuck topic** (missed in **2 rounds in a row**, default) gets a **"How it works"** note on the paper (the idea in 2–3 lines and a tiny example, within the track's topics, AI §6) on a question **a level easier**; its other question is at the normal level. Easier questions don't count towards clearing. The note is part of the question's block, so the page still never scrolls (§5).
- **Mock test:** once every weak topic is cleared, 10 questions **(default)** across all the track's topics at the normal level, like the real test. Scoring the track's **goal score or more** makes the learner **Ready for your test**: the track's cards take the certificate look (stripes, a stamp with the mark, and the expected score's ring kept) and say the mock test's mark, while the latest mock test stays at or above the goal. Mock tests keep coming until one gets **full marks**: what a mock test missed is practised first (those topics must be cleared again), then another mock test. Full marks ends the test prep.
- **Before your test:** one page of the 3 to 8 points **(defaults)** the learner most often got wrong (what goes wrong, the right way, a tiny example), from their latest 24 misses **(default)**, within the track's topics only (AI §6). Written when test prep starts and again when the first mock test opens. None when nothing was missed, or on a sample track.
- **A card on Today until marked completed** *(owner, 2026-12-11)*: once test prep starts, the track is a card with the other exams (not under Completed) through every round: a round to take, being written or marked, or the next one to ask for with **Start round N** / **Start mock test** (pressing it writes that round, as on the test prep page; **Try again** if it couldn't be written). Once a mock test reaches the goal the card takes the certificate look. After full marks it stays, with **Mark as completed** (also on the test prep page); pressing it moves the track to Completed, where Test prep can start a new one. **Mark as completed** is also offered at any stage before that (between rounds or with a round not yet started; not while a round is being written, taken or marked), as a quiet link on the card and a button on the test prep page *(owner, 2026-12-11)*, for when the real test comes first: the test prep stops asking for rounds (one written but not taken stays unused), the Completed row says where it stopped ("Test prep · stopped at 8/10", or "stopped at round N" before a mock test). Pressing Test prep there opens it, with **Continue where you left off** (the card returns to Today as it was) or **Start a new test prep** for another test. After full marks only a new one can start.
- **One test prep at a time per track.** It carries on across days; pressing Test prep opens it. A new one can start once the last one got full marks, or after the track reached its goal again.
- **Never changes the goal**, the track's status, its next exam or its score bars, and never looks for a missing piece (§9b). Answers count for topic strength (§4), flashcards and points (§8), except the improvement points. Adding topics (2j) discards a round not yet handed in. The only limit on rounds is the holder's AI allowance: a round waits on hold when it is used up, as exams do.

## §9d Facts from history while an exam is marked *(owner, 2026-12-11; moved 2026-12-12)*

Every few exams, a short true story from history behind one of the paper's topics comes while the paper is marked (until 2026-12-12 it came before the paper, and learners skipped it to start) (who figured it out, an invention, a first time, a myth tested), with a picture. Defaults in `rules.facts`; preview `tmp/history-facts-preview` (local only).

- **When:** on the marking page (4.1d) of every **3rd exam (default)** on a track (exam 3, 6, 9…), never exam 1, never a test prep round or mock test (§9c), never a sample track, and at most **once a day per track**. Only for a paper just handed in (within **10 minutes, default**); reloading shows the same fact. The paper itself opens straight away, with nothing before it.
- **The page waits:** with a fact on it, the marking page doesn't move on to the result by itself; once marked it shows **See your result**. On a narrow screen the story comes before the marking steps and the button. Without a fact, the page moves on by itself as before.
- **Which fact:** one not shown before, on a topic in this paper, the learner's weakest of those first (§4); otherwise any not shown. Each fact is shown once.
- **Written once per track** after its **first marked exam (default)**, in the background: about **2 per topic, at most 12 (defaults)**, within the track's topics only (AI §6). A second AI pass checks each one and drops any it isn't confident about; legends are labelled as legends. If writing fails twice, the track has no facts. Skipped (tried again the next day) when the AI budget or the holder's allowance is used up.
- **Pictures:** a real picture from Wikimedia Commons where one clearly fits (only public domain, CC0, CC BY and CC BY-SA; the AI looks at a few candidates and picks one or none), copied to owlrnd's storage and shown with its author, licence and a link to its Commons page; otherwise a drawn picture (AI §8 format); otherwise none.
- **"That doesn't look right"** under the fact hides it for good, goes back to the marking page (no other fact takes its place), and emails the owner (`OWNER_EMAIL`).
- Never marked, no points, never a question.

## §9e Topic mastery *(owner, 2026-12-11; docs/plan-topic-mastery.md)*

- Questions stay multiple choice and short answer. Each question asks a topic from one **angle**: recognise, recall, apply, explain, exception, assertion-reason or picture. Multiple choice takes recognise, apply, exception, assertion-reason and picture; short answer takes recall, apply and explain.
- Each slot keeps the type the plan gave it (so §4's share of multiple choice holds) and asks its topic's next angle of that type not yet answered right, then cycles. A reworded retry keeps its angle. No picture question on a track's first exam.
- A recall question must not contain its own answer. Once a topic has been tried, recall, apply and explain questions are difficulty 3 or more.
- A topic is **mastered** when it is strong (§4) and has been answered right at recall, apply and explain, each at difficulty 3 or more.
- **Goal coverage:** tracks created from 2026-12-11 need every active topic mastered (`goal.newTrackCoverage`); older tracks keep "every topic strong". The cards read "x of y topics mastered"; a strong topic not yet mastered is outlined, and the result names the angles still to do.
- On a mastery track a strong but not mastered topic is planned with the topics still to do, and the end-game counts only mastered topics as done.
- **Faster mastery** *(owner, 2026-12-12; research "Faster track mastery", `rules.mastery.fast`)*, on mastery tracks:
  - Recall, apply and explain questions are always difficulty 3 or more, from exam 1 on, so a right answer always counts.
  - Exam 1 counts: it keeps its types (at least half multiple choice) and asks the required angles that fit them: recall (then apply, explain) on short answers, apply on multiple choice.
  - From exam 2, a slot on a topic still missing a required angle asks the next one (recall, apply, explain), and that angle sets the type: recall and explain are short answers. This replaces "each slot keeps the type the plan gave it" for these slots. Other slots follow the ladder as before.
  - Multiple choice stays at least **30% (default)** of a paper: apply slots switch to multiple choice first, then slots on topics with nothing left to prove, then the last written slots become apply.
  - Pool top-ups stock each topic's next missing required angle, at difficulty 3 or more.
  - The goal's run of good exams (§3) is unchanged; it keeps mastery real.
- **Picture questions** show a still figure in the question, on the paper and the marked paper.
- **Missing pages:** when the uploaded pages look incomplete (only summary, question or exercise pages, or page gaps), the create-track panel shows "Some pages may be missing" with what seems missing. The AI still writes only from the material.
- **Chemistry marking:** formulas must be right, diatomic gases written as molecules, a balanced equation must balance and use an arrow (→, or ⇌ for a reversible reaction); "=" is not accepted.

## §9f Checkpoints *(owner, 2026-12-12; docs/plan-checkpoints.md)*

- Every 4th exam of a track (4, 8, 12…) is a **checkpoint**, once at least 3 topics have been tried. Never an end-game paper, a test prep paper or a sample track's.
- A checkpoint is **2 written answers only**, no multiple choice or short answers (owner, 2026-12-12: "1 or 2 descriptive questions only"). Each covers 2 tried topics, those needing work first, then those not yet mastered. Each is one task in which both topics are needed, never separate parts per topic, and at least one marking point uses both topics together (credited to the topic whose step it mainly shows; owner, 2026-12-12). Code can't check this; the AI's instructions carry it.
- A written answer is worth 3 marks: 3 marking points, one mark each, each showing one of its topics. The score is the marks out of 6, scaled to 10.
- The learner types the answer (up to 2,000 characters), adds up to 3 photos of working on paper (button, drag and drop, or paste), or both. Blank means no text and no photo.
- The AI marks the text and photos together, point by point, and says what it read from the photos. Each covered topic gets a result: right when all its points were met. Written answers are difficulty 3 or more and count as "explain" (§9e).
- Today's card says "Exam 8 · checkpoint", "2 written answers · about 15 minutes", and the button reads "Start checkpoint" with a pen.
- The marked paper shows "Correct / Partly correct / Not correct · x of 3 marks", the answer and photos, what owlrnd read from the photos, each marking point met or missed with its topic, a short note, and a full-marks answer.
- On the paper each written answer has a full column to itself and its answer box fills the column (two columns side by side on a wide screen, one question to a page on a narrow one).
- A checkpoint is left out of the goal run (§3) and earns no improvement points; the next ordinary exam is compared with the last ordinary one (§8). It still counts for topic strength and mastery, and earns the other points.
- To hand it in, at least 1 of the 2 must be answered, and at least a minute must have passed for each written answer (`rules.rushGuard.minSecondsPerWritten`).
- If the written answers can't be written (AI limits or an error), the paper is an ordinary one. Written answers are never reused from the question pool, made into flashcards or used in test prep.

## §9g Learn first *(owner, 2026-12-30; docs/plan-learn-first.md)*

This is how **Learner Track** works. §9h says what differs on Fast + Learner Track.

For a chapter not taught in class yet: the track teaches its key ideas before it examines them. The aim is a basic to average understanding, not full marks. Settings in `rules.learnFirst`.

- **Turning it on** *(2027-01-02, owner: by track type, §9h)*. Creating a track asks "How do you want to start?" (a parent: "How should Scout start?"). Learner Track and Fast + Learner Track start with lessons. A running track gets them by switching its type on Tracks; an exam waiting unstarted is replaced, one already started is finished first, and scores so far stay. The learner may switch too (permission `learnFirst`). What is taught *(2026-12-31, owner)*:
  1. **Stopped by hand, with no normal exam marked since** (it may have been a slip): learning goes on where it stopped (part, lessons done, exams so far). If the basics were done, the track waits for class again.
  2. **Enough progress** (at least 3 normal exams marked and half the topics asked, or the basics done before) **and a topic that needs work**: a round on weak topics.
  3. **Otherwise** the whole chapter, from the start or where its lessons stopped. If it has been taught and nothing is weak, there is nothing to start.

  The message before switching says what was picked and names the topics before anything changes, and offers "Teach the whole chapter instead" beside weak topics.
- **A round on weak topics** *(2026-12-31, owner)*. Up to 3 topics that need work, the lowest share right in their last answers first (ties in track order; topics of a round just finished last). A new lesson on each, written from the learner's own recent wrong answers, then bridge exams (below) on those topics only. It ends at the same goal as "Basics done", counted within the round, and **normal exams return by themselves**; the result page then offers the next topics. Switching to Fast Track stops it early. Scores, points, strengths and the normal goal stay; earlier lessons stay readable. Settings: `rules.learnFirst.weak`.
- **Parts.** The topics are split in track order into parts of at most 3, as even as possible. Topics added later become further parts; if the basics were done, learning starts again with them.
- **A lesson per topic** (AI §13): the main idea, a short explanation, a picture where one helps, an everyday example and three things to remember. Then two quick checks, marked on the server. A miss shows why, the idea again in simpler words and one more question; after a second miss the learner moves on. Checks never affect scores, points or topic strength. History, geography, civics and second-language chapters are taught their own way *(2026-12-30, owner)*: causes and results before dates; Hindi in simple English with the Hindi beside it (AI §13).
- **An easier exam after each part.** 10 questions, half multiple choice *(2027-01-02, owner; was 70%)*, a step easier than usual, only on topics taught so far: about 6 on the new part, the rest on earlier topics, those not answered right yet first. No checkpoints (§9f), end-game or missing piece (§9b). It waits until every lesson of its part is done and its recall round is over; a parent can open it without them (`unlockMissingPiece`), the learner can't.
- **The next part opens** when that exam is marked, whatever the score. After the last part, bridge exams follow until the goal.
- **Answers from memory** *(2027-01-02, owner)*. Each lesson has two short questions, typed by the learner and marked like an exam's short answers; "I don't know" counts as a miss. They never affect scores, points or topic strength. Settings: `rules.learnFirst.recall`; logic: `domain/recall.ts`.
  1. **Before a part's lessons** (chapter parts only): one question per topic. A topic answered right gets a shorter lesson, with the full one a press away.
  2. **After them, the recall round:** every question. A miss shows the answer and comes back after 3 others, until right twice. After 4 misses it waits for another day, so the round always ends. Then the exam opens.
  3. **On later days:** a question missed in the round comes back after 1 day, then 3, then 7; a miss starts that again. At most 6 a day, before anything new: at the start of the lessons, or from a line on Today. They can be skipped.

  Lessons written earlier get their questions when they are next opened, unless all were already read. When the questions can't be written, the lessons go on without them.
- **Bridge exams** *(2027-01-02, owner)*: between the easier exams and normal ones. 10 questions, about 70% typed, difficulty 2 to 3. They follow the last part's easier exam, and are the only exams in a round on weak topics. Settings: `rules.learnFirst.bridge`.
- **"Basics done"** *(2027-01-02, owner; before: 5 / 10 in any two of the exams)*: a bridge exam at 5 / 10 or more with at least half its typed answers right, on two different days of the learner, and every topic answered right at least once. A second good exam on the same day is practice. So the basics are never done on the day the last lesson is read. The track then waits, with no new exams, until "Switch to Fast Track" is pressed: a button on the result that got there, on a card on Today and on the track *(2027-01-01, owner)*.
- **Switching to Fast Track** (parent or learner, at any time) starts normal exams, called Fast Track exams on screen, and the track's normal goal. Learn first exams never count towards the normal goal; their answers do count for topic strength (§4) and points (§8). The lessons stay readable.
- **A gentler start** *(2027-01-02, owner)*: the first two normal exams after the chapter, and the first after a round on weak topics (mostly on that round's topics), keep the bridge level and are never a checkpoint or end-game. They count towards the normal goal as usual. Settings: `rules.learnFirst.gentleExams`.
- **Time learning** *(2027-01-01, owner)*: Today shows the day's time on lessons beside the time writing exams. It runs while the lessons are on screen; a gap between two moves (a page turned, a check answered) counts up to 15 minutes, as on an exam (`rules.activity.writingGapMinutes`). Lessons before this was added have no time.
- **Done for today** *(2027-01-02, owner)*: after the day's good exam the card says "✓ Done for today" and "1 of 2 good days", and its main button goes to the next track. The next exam can still be started from a link.
- **Daily email:** the stages "Learning the basics" and "Basics done", and the topics learned that day. A day with lessons only counts as practice.

## §9h Track types *(owner, 2027-01-02)*

Every track has one of three types, chosen when it is created. All three finish the same way: the track's goal (§3), by default 8 / 10 or more in 3 exams in a row with every topic strong enough.

| Type | What it is | For |
| --- | --- | --- |
| ⚡ **Fast Track** | Only exams (§4) | Taught already, or the basics are known |
| 📖 **Learner Track** | Lessons & exams, a little each day (§9g), then Fast Track exams | Not taught yet, with time before the test |
| ⚡📖 **Fast + Learner Track** | Lessons & exams in one sitting, then Fast Track exams | Not taught yet, test today or tomorrow |

- **Creating a track.** Fast Track is picked at first; Fast + Learner Track when the test date is today or tomorrow. Each choice says about how long it takes for the track's topics; Fast Track and Fast + Learner Track the hours nonstop, a Learner Track also the minutes of its longest days (`rules.trackTypes`, estimates).
- **Fast + Learner Track.** Parts of up to 3 lessons and answers from memory as in §9g, but the exam after a part has 6 questions, and questions missed earlier open the next part the same day. After the last part's exam, Fast Track exams start by themselves: no "Basics done", bridge exams or gentler start. Setting: `rules.learnFirst.quick`.
- **The day of the test.** The card says "Exam today"; the questions missed so far are at the top of Today and on the track's page. The learner can stop when happy with the expected score (§4a).
- **Switching.** A list at the top of the track's page (§9j), for the parent and the learner. Choosing a type says what will happen; nothing changes until it is confirmed. Scores, points and lessons done stay. It can't be switched while an exam is started, while lessons or an exam are being prepared, or once the track has reached its goal. Cards only show the type.
- **"Your plan"** is shown once per track, before its first exam or lesson: the steps to the finish. Start opens the exam or lesson; going back leaves the plan to be shown again.
- **Tracks from before 2027-01-02:** Learner Track if they were in lessons or had the basics done, else Fast Track. Those with an exam or lesson already done don't show the plan.

## §9i A drawing per track *(owner, 2027-01-02)*

Every track has one simple drawing of its chapter, so that it is found at a glance. It lies across the top of the track's cards (Today and Tracks, the parent's too) in the track's colour, and small beside the track's name in past exams and at the top of exams, lessons and flashcards.

- The AI draws it in the background once the track is created (AI §8a); nothing waits for it. Once per track.
- Until it is there, or when it can't be drawn, a symbol is shown: π for maths, λ for physics, H₂O for chemistry, अ for Hindi, Aa for English, else the chapter's first letter.
- It is decoration: hidden from screen readers, and it replaces the coloured chapter tag on these cards.
- An archived track without one gets it when restored. The sample track's was made by hand. Settings: `rules.covers`; logic: `domain/trackCover.ts`, `domain/coverCheck.ts`.

## §9j Cards and the track's page *(owner, 2027-01-02)*

Wherever a track is a card (a student's Exams, a self-managed learner's Tracks, a parent's Tracks) it is the same short card. What each row says at every stage: `domain/trackTile.ts`.

- **Every card has the same rows at the same height**, so they line up side by side: the drawing, the tags, the name (two lines at most), the topic strip, one **Next** line, the button, the links. A row with nothing to say stays empty.
- **The ring** on the drawing is the expected score (§4a) out of 100, in the track's colour. A line below the cards says what it is; there is none before the first marked exam. Once a mock test reaches the goal (§9c) the Ready stamp sits at the left of the drawing and the ring stays at the right.
- **One tag for the stage:** Preparing, On hold, Not ready, Checkpoint, Level up, End-game, Lesson first, ✓ Basics done, ✓ Done for today, Exam today, Test prep, ✓ Ready, ✓ Completed, Paused. In test prep the strip shows the weak topics cleared.
- **In the end-game** *(owner, 2027-01-02)* the strip shows the goal instead of the topics, which are all mastered: "Goal: 2 of 3 good exams", "1 to go!" and a bar per good exam needed, the next one outlined. It stays while the next exam is written and when that is a checkpoint. The topics are on the track's page.
- **The topic strip** has a bar per topic: green mastered, blue strong, red outline needs work, pale not tested yet. A topic that needs work is filled as far as its last 5 answers were right (2 of 5 fills 40%), so the strip agrees with the ring. When a topic turns strong or mastered is unchanged (§4, §9e). Cards have no progress edge on the left any more; the goal is on the track's page.
- **Buttons.** A student's card has the one thing to do next, **Flashcards** at the left and **See details** at the right. A parent's has only See details. Every button has an icon for what it opens *(owner, 2027-01-02; `components/ExamIcon.tsx`)*: a book (lessons), a sprout (easier exam), a clock turning back (exam from memory), three options with one picked (normal exam), a pen (checkpoint), a bulb (the missing piece), steps (Level up), a flag (end-game), a target (test prep), a dumbbell (practice round), a clipboard (mock test), a bolt (switch to Fast Track), a tick (mark as completed). The words stay on the button. The end-game's button is amber on every card, as the missing piece's is violet. Pressing anywhere else on a card opens the track's page too.
- **Completed tracks** are normal cards under "Completed", with Test prep. Paused tracks have no card on Exams.
- **One place for every track** *(owner, 2027-01-02)*: a parent's child has them on Exams, under **All tracks**, with no Tracks in the menu (`/tracks` leads there). A self-managed learner has them on **Tracks**, where they manage them, and no All tracks tab.
- **The track's page** has the rest: last scores, the goal or the steps, every topic with its strength, flashcards, missed questions, test prep (with "Mark as completed" between rounds), the exam history, the track type list and, for whoever controls the track, adding material, pausing, archiving, restarting and deleting. A parent's child sees the page without those.
- **"Track created"** is a small message in the corner that closes by itself after a few seconds. A reached goal is said on the card and on the Activity page (§10a), not in a box above the cards.

## §10 Permissions

From 0.2 the full table, with self-managed learners, is editions §2.3, enforced by one policy (`src/domain/permissions.ts`). For a parent and a parent-managed student it matches the table below.

| Action | Parent | Student |
| --- | --- | --- |
| Add, edit or remove students | Yes | No |
| Create, pause, resume, archive, restore, restart, delete tracks; add topics; set goals | Yes | No |
| Take exams | No | Yes |
| See results, marked papers, points, activity | Yes, for their own students | Yes, their own |
| Change password | Own; sets students' passwords | Through "Forgot password" only |

## §10a Activity *(owner, 2027-01-02)*

A line for each thing that happened on an account's tracks, newest first, by day. Words: `domain/activityLog.ts`; recording and reading: `server/activity.ts`.

- **Who:** a parent sees all their students'; a self-managed learner their own. A parent's child has no such page (permission `viewActivity`).
- **What is recorded.** Goals: goal reached, weak spot found or cleared (§9b). Exams and marks: each marked exam with its score, a mark checked again and whether it changed (§6a), an exam or lessons that couldn't be written. Track changes: created, topics or material added, type changed, paused, resumed, archived, restored, restarted, deleted. Account: a student added, edited or removed; an email or password changed (never the addresses or passwords themselves).
- **Pressing a line** shows when, what happened, before and after, and where to go from there.
- **The count in the menu** is of new goals reached, weak spots, marks that changed and exams that couldn't be written. Opening the page clears it; those lines stay marked New for that visit.
- **Nobody can change or delete a line.** They go when the student or the account is deleted; when only the track is deleted they stay, with its name.
- Lines from before 2027-01-02 were made from what was saved: tracks and students added, exams, goals, marks checked again and weak spots. Other changes start from that day.
- It sends nothing: no emails or push messages.
