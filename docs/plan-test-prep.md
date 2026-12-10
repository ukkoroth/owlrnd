# Test prep (owner, 2026-12-10)

**Why.** A track stops at its goal once its last scores and the last 5 answers per topic are good (rules §3, §4). Older misses, and topics that never got full marks, stay hidden. Agni's finished tracks still had topics he had never scored 10/10 on. Before a real test the learner wants one more go at exactly those.

**What.** A **Test prep** button on finished tracks (the learner's Today › Completed, Tracks page, and a self-managed learner's track card). It opens `/tracks/<id>/test-prep`:

1. **Round 1**: a paper on the hardest topics over the whole history, with new wordings of recent misses and a few harder questions on topics never missed.
2. **Round 2 and 3**: "only what you missed", one new wording per miss.
3. **Before your test**: one page of the points most often got wrong, printable.

Rules: `docs/05-rules.md` §9c. Defaults: `rules.testPrep` in `src/config/rules.ts`.

**Owner decisions (2026-12-10).** Name "Test prep" ("End-game" is the running track's short paper). The child starts it freely. The sheet ships with the first release. Answers update topic strength. No banner before the test date: it starts only when the button is pressed.

**Build.**
- `src/domain/testPrep.ts`: ranking, round plans, next step, sheet validation (unit tests).
- `src/server/testPrep.ts`: start, next round, retry, page view, jobs `write_test_prep` and `write_test_sheet` (integration tests).
- Migration 0025: table `test_preps`; `exams.test_prep_id` and `exams.test_prep_round`; AI purposes `write_test_prep`, `write_test_sheet`.
- Test prep papers are exams on the track, left out of the goal, the next-exam logic, score bars, missing pieces and improvement points.
- Cost: one paper write per round (~$0.06, the same as an exam) and one sheet (~$0.05), within the holder's AI allowance (held like exams when it's used up).

**Ready for your test (owner chose preview D, 2026-12-10).** When the latest test prep's last round has nothing missed, the track's cards get fine pale stripes, a "Ready for the test" stamp and a "Ready for your test" line, until the next test prep or new topics. The left strip keeps the track's colour (the child's Tracks card gets the strip for this). On Today › Completed the row gets the stripes and a "Ready for your test" tag. The parent's card says "Ready for the test".
