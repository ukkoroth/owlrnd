# Learn first: teaching before the exams (owner, 2026-12-30)

Some tracks cover a chapter the teacher hasn't reached. Exams alone then only show what the learner was never taught. Learn first teaches the key ideas quickly, a few topics at a time, and follows each part with an easier exam. The goal is some basic to average understanding, not the highest marks.

The rules are in `05-rules.md` §9g, the AI call in `07-ai.md` §13.

## Decisions (owner, 2026-12-30)

- A part's exam waits until its lessons are done; the parent can open it anyway.
- Basics done (changed 2027-01-02, below): 5 or more out of 10 in two exams, easy to change (`rules.learnFirst.goal`).

## Build

- Data (migration 0033): `tracks.learn_state` (null, `learning`, `basics_done`, `taught`), `learn_part`, `learn_unlocked_part`; `topics.learn_part`; `exams.learn_part` (set on Learn first exams); `topic_lessons` (lesson, picture, answers to the checks, done time).
- Rules: `domain/learnFirst.ts` (parts, checks, exam plan, goal).
- Server: `server/learnFirst.ts` (start, taught, unlock, `write_lessons` job, gate, views); `writeExamJob` asks for a part's lessons first and writes its exam fresh, without the question pool; `markExamJob` hands a learning track to `advanceLearning`.
- AI: `server/ai/writeLessons.ts`.
- Screens: `/learn/[trackId]` (lessons and checks); a "Learn first" card on Today; the "Learning the basics" box and buttons on the Tracks pages; the question on the new-track panel.

## Hindi and Social (owner, 2026-12-30)

The first lessons were written with science in mind. Tried on a Hindi grammar chapter, a Hindi poem and the Revolt of 1857, they were already usable, with these faults, now fixed:

- A poem whose text wasn't in the material was quoted from memory, and the exam then used the quotations. Now a line is quoted only from the material.
- History pictures included a map drawn from memory. Now places are a chain of boxes.
- A Hindi label could be cut off, or hidden under a box. Lesson pictures are now checked for both.
- Tracks named "Social: …" or "SST: …" with no stored style were treated as science (`rules.subjects.humanities`).
- Screen readers read Hindi options as English: they are now marked with the language.

## Recall and bridge exams (owner, 2027-01-02)

A learner who finished a chapter's lessons did well on multiple choice in the easier exams, then got none of the short answers right in the first normal exams. The lessons had asked them to recognise answers, never to recall them, and the step from the easier exams to normal ones was too big. Now the lessons are followed by answers from memory, what was missed returns on later days, and bridge exams stand between the two levels (rules §9g).

- Data (migration 0037): `topic_lessons.recall` and `recall_state`; `exams.learn_bridge`.
- Code: `domain/recall.ts`, `server/learnRecall.ts`, `server/ai/writeRecall.ts`, `components/learn/Recall.tsx`; the `write_recall` job for lessons without questions.
- Measure: at least half the short answers right in the first normal exam after the lessons.

## Left out

- Asking the AI questions during a lesson, videos and reading aloud.
