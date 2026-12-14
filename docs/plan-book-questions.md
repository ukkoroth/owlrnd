# Book questions: practise every question in the uploaded pages (plan, 2026-12-14)

Status: **parked** by the owner (2026-12-14): owlrnd keeps its present model (questions written from the uploaded pages) rather than working around the book's printed questions. Step 0 (the planner fix) is a bug in the present model and is tracked separately. This is milestone 3 of `plan-topic-mastery.md` ("Facts"), cut down to the part that matters most: the questions printed in the book.

## Why

School papers reuse the book's review questions, sometimes word for word. owlrnd writes its own questions from the uploaded pages, but it never checks that the book's questions were practised.

A real track shows the gap. On a Class 8 Biology chapter (12 pages, nine papers so far), pages 55–58 hold about 60 review questions:

- 10 multiple choice;
- 4 assertion-reason;
- a 5-row match;
- define, location, table and source-and-function questions (about 25 parts);
- long answers ("Distinguish between…" with 5 pairs, "Give reason" with 2);
- a case study with 4 parts.

Some were asked in effect (glucagon breaks down glycogen; "too much insulin causes diabetes" is false). Others were never asked: "Distinguish insulin and glucagon (function)", the locations, the match, the case study. The learner's repeated mistakes are on exactly those (insulin, glucagon and glycogen mixed up three times).

## 0. First, a planner fix (ships on its own)

The same track shows a bug. After 8 marked papers, two of its 12 topics, **Stress** and **Managing stress**, have **never been on a paper**, although 3 questions for each are waiting in the pool.

- The first paper has 10 questions, so it covers only the first 10 topics. The rest "wait for the next exam".
- Later papers give each strength group a share (50 / 30 / 20). Inside a group, topics are taken in track order, starting from the first every time.
- On a mastery track, a topic that is strong but not yet mastered joins the "not tested" group. That group fills up with earlier topics, so the last topics are never reached.

**Fix:** inside a group, take the topics asked least so far first (never asked before anything else), then track order. One function in `domain/examMix.ts` (and the same ordering in the pool's stock plan), with tests. The only track affected today is that Biology track. Other tracks have 10 topics or fewer, or are not mastery tracks.

## 1. The book-question list

When a track becomes active, or a material update is applied, one AI call reads the material and lists every question printed in it.

- **One item per part.** "Define: (a) Endocrine glands … (f) Hormone" becomes 6 items. "Distinguish between (a)…(e)" becomes 5. A question split over two pages is joined.
- **Each item keeps:**
  - its topic;
  - the question as printed (the options too, for multiple choice and assertion-reason);
  - the book's answer if the pages give one, otherwise a short answer from the material;
  - where it is ("Page 57, Short answer 2(b)");
  - its kind: objective, assertion-reason, match, short, long, case study, or diagram.
- **Diagram questions** ("Draw a labelled diagram of the thyroid gland") can't be answered on screen. They are listed as "practise on paper" and don't count towards coverage. A "label the parts" picture question may come later.
- **An answer key in the pages** (for example, answers at the back) is used as the answer. The AI never adds questions that are not printed in the pages.
- **Stored** in a new table `book_questions` (track, topic, text, options, answer, source, kind, position, created_at). The name avoids `track_facts`, which holds the "facts from history" cards.
- **Validation:** every item names a topic of the track; there are no duplicates; there are at most 200 items per track. A failed list is written once more, then the track goes on without one: nothing blocks practice.
- **Material updates** list only the new pages, so earlier items keep their history.

## 2. Papers use the list

- `questions.book_question_id` (nullable) links a question to the item it tests.
- **Picking items:** when a pool batch or a paper is written, each slot on a topic is offered that topic's items, least practised first, never practised before anything else. The writer bases the question on one item and returns its id.
- **Wording:**
  - The first time, the question is asked **as printed**, the way the school paper will ask it. An objective item is a multiple-choice question; assertion-reason uses the board's four codes; define, name and location are short answers; "give reason" is an explain question.
  - Later, the item comes back **reworded or applied**, so the learner doesn't just learn the wording.
- **Retries** of a missed book question keep its item.
- **Long answers and case studies** go to checkpoints (section 4). A case study's short parts can also be ordinary questions that share the case text.
- The usual rules stay: the paper's type and angle mix, the topic shares, and no repeats within 3 exams.

**Covered:** an item is practised once a question linked to it has been answered right, at the same angle or a harder one.

## 3. Mastery, goal and display

- **Mastery:** on a mastery track, a topic with book questions is mastered only when at least `rules.mastery.bookShare` of its items are practised (default 0.8, configurable). This is in addition to today's rule. A topic with no items is unchanged.
- **The goal** follows, since a mastery track's goal is every topic mastered.
- **The track page** shows "Book questions: 23 of 61 practised". A list grouped by page marks each item practised, not yet, or practise on paper (diagram questions). The parent and the learner both see it.
- **Test prep** prefers items not yet practised, then items missed last.

## 4. Checkpoints use the book's long answers

The book's long answers ("Distinguish between…", "Give reason…") are what checkpoints are for. When a topic has a long answer not yet practised, one of the two written answers is that book question, marked point by point like the others. The other written answer stays a two-topic question. The marking points follow v0.3.37's rules: one idea each, never repeated, and a point for every part asked.

## Previous years' question papers (owner question, 2026-12-14)

**Owner's question:** would this include previous years' question papers uploaded with the chapters?

**Today:** an uploaded paper is read like any other page. Its text joins the material the questions are written from, but nothing makes sure its questions are practised, and it is not told apart from a chapter page.

**With this plan:** yes, with three additions.

- **Recognised as a paper.** The list job marks each page as chapter, exercise or past paper, and keeps the paper's year and board ("ICSE 2023, Q3(b)").
- **Only the questions on the track's topics.** A full paper covers the whole syllabus. Questions on other chapters are left out, and the parent sees how many ("14 of 52 questions are on this track's topics").
- **The same question in several years counts once,** shown as "asked in 2021, 2023 and 2024". Questions asked more often are practised first and come back more often, since a repeated question is the strongest hint of what the next paper will ask.

The marks printed next to a question ([3]) tell its weight: a 3-mark question becomes a checkpoint written answer, and a 1-mark question an ordinary question.

One upload can serve several tracks. A paper uploaded to one track could later be offered to the learner's other tracks on the same subject. That is not in this plan.

## Cost

- **The list:** one call per track or material update. The material is about 20,000 characters and about 60 items come back: roughly $0.05–0.10.
- **Writing:** each pool batch grows by the offered items, about 1,000–2,000 tokens of input.
- **Existing tracks:** listing the owner family's active tracks once costs well under $1.

## Milestones

| Step | Builds | Done when |
|---|---|---|
| 0 | Planner fix: least-asked topics first inside a group | No topic is left off for more than 2 papers in a row; tested on the real 12-topic plan |
| 1 | `book_questions` table and migration, the list job, validation, a one-off listing for existing active tracks | The Biology chapter gives about 60 items with the right topics and sources |
| 2 | `questions.book_question_id`, items offered to the writer, as-printed then reworded, practised status | New papers on that track ask its unpractised book questions first |
| 3 | `rules.mastery.bookShare`, the track page count and list, test prep preference | Mastery waits for 80% of a topic's book questions; parent sees the list |
| 4 | Checkpoints use the book's long answers | A checkpoint asks "Distinguish insulin and glucagon (function)" with its own marking points |

Tests: the list's validation and splitting (`domain`), item picking and practised status, mastery with and without items, the planner fix, and an integration test of the list job with the fake AI.

## Owner decisions (defaults until decided)

1. **Book questions only, or key facts too?** Default: book questions only. A key-facts list (plan-topic-mastery §3) can follow if papers still miss facts.
2. **Ask as printed the first time?** Default: yes, the first time as printed, later reworded or applied.
3. **Book questions count towards mastery?** Default: yes, 80% of a topic's items.
4. **Diagram questions:** default: listed as "practise on paper", not counted.
5. **List existing tracks?** Default: yes, all active tracks once.
6. **Checkpoints from the book's long answers?** Default: yes, one of the two written answers when one is waiting.
7. **Step 0 now, on its own?** Default: yes, as v0.3.38.
