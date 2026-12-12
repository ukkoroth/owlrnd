# Checkpoints: written answers with photos (owner, 2026-12-12)

Now and then an exam ends with two written answers, so the learner practises the longer questions of a school paper and the AI sees how well two topics are understood together.

## Decisions

- Every 4th exam of a track, once 3 topics have been tried (`rules.checkpoint`). 2 written answers of 3 marks, nothing else (owner, 2026-12-12; v0.3.33 had shipped 6 ordinary questions too).
- Each written answer covers 2 tried topics (weak first, then not yet mastered). Marking points name their topic, so one answer gives a result per topic.
- Type, photos of working (up to 3, also drag and drop or paste), or both. No help text on Today: the button carries a pen icon (owner's review of the previews).
- The AI shows what it read from the photos on the marked paper, so a misread is easy to spot.
- A topic with all its points met counts as an "explain" answer at difficulty 3+.

## Build

- Data: `question_type` gains `long`; `questions.marking_points`; `exams.checkpoint`; `answer_files`; `marks.points`, `marks.read_from_photo` (migration 0030).
- Planning: `domain/checkpoint.ts` (`checkpointDue`, `writtenSlots`, `shortenPlan`, `validateLongQuestions`, `topicCredit`), used by `planNextExam`.
- Writing and marking: `server/ai/checkpoint.ts` (one call each per paper; photos sent as image blocks). A failure or AI limit gives an ordinary paper instead.
- Paper: `WrittenAnswer` in `ExamPaper.tsx`, fixed heights so the page never scrolls. Photos: `/api/exam/[id]/photos` (learner) and `/api/students/[id]/exams/[examId]/photos/[photoId]` (parent).

## Open questions for the owner

- A "Photo read wrongly?" link that asks for marking again.
- A parent or learner setting to turn checkpoints off.

## v0.3.34 (owner, 2026-12-12)

- Written answers only, 2 of them; one to a full column, the box filling it.
- Out of the goal run and of improvement points; a minute per written answer before handing in.
