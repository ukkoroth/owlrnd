# Mobile app: CBSE practice

Asked for by the owner on 2026-12-22. Code: `mobile/` (app), `src/server/appApi.ts` and `src/server/chapters.ts` (server),
`src/domain/chapterExams.ts` (rules), `src/content/catalogue/` (question bank).

## Decided by the owner

| Question | Answer |
|---|---|
| Built with | Expo (one app for iPhone and Android) |
| First question banks | Class 8, chapters 1–3 of Mathematics, Science and Social Science |
| Exam layout | One question per view (design 7b) |
| NCERT textbooks | Reference only. The PDFs stay on the owner's Mac (`private/`, never in git or the app). Questions are original; no text or figures copied |

## How it works

- **Sign-in:** email and a 6-digit code every time, no password. A child with a parent account enters their username and
  the code goes to the parent. New learners sign up in the app; under 13, a parent sets up the account on the website;
  13–17, a parent is asked to agree (same rules as the website).
- **Exams:** 10 questions from the chapter's bank, chosen by the website's rules: more from weak topics, every topic's
  question kinds covered, no idea repeated within 3 exams while the topic has others.
- **Marking:** choices and exact short answers by rule; other wording by the AI.
- **Goal:** every topic mastered, and 8 or more in 3 exams in a row. After that the chapter is done.
- **Flashcards:** 5 written cards a topic plus every missed question; "Not yet" returns tomorrow, "Got it" after longer gaps.
- Progress in the app is separate from the website's tracks (tables `app_profiles`, `chapter_exams`, `chapter_cards`).

## Question bank

`npx tsx scripts/catalogue-check.ts` checks every file: counts per question kind, one right option, options spread, no
nine words in a row shared with the textbook. `src/content/catalogue/WRITING.md` is the writing guide.

## Not in this version

Premium and daily limits, AI-written extra questions (questions come back once a topic runs out), picture questions,
facts while marking, reminders, "tell me when my board is ready", other classes and boards, offline use.
