# Test prep (owner, 2026-12-10)

**Why.** A track stops at its goal once its last scores and the last 5 answers per topic are good (rules §3, §4). Older misses, and topics that never got full marks, stay hidden. Agni's finished tracks still had topics he had never scored 10/10 on. Before a real test the learner wants one more go at exactly those.

**What.** A **Test prep** button on finished tracks (the learner's Today › Completed, Tracks page, and a self-managed learner's track card). It opens `/tracks/<id>/test-prep`:

1. **Round 1**: a paper on the hardest topics over the whole history, with new wordings of recent misses and a few harder questions on topics never missed.
2. **Practice rounds, no limit** (owner, 2026-12-10, after Agni's Hydrogen test prep): 2 questions on each weak topic not cleared yet, until each is right 2 times in a row. A topic missed 2 rounds in a row gets a "How it works" note and a question a level easier.
3. **Mock test**: 10 questions on all topics. At the goal score or more: "Ready for your test", with the mark on the certificate. Mock tests keep coming (practice on what was missed first) until one gets full marks.
4. **Before your test**: one page of the points most often got wrong, printable; written again when the first mock test opens.

Rules: `docs/05-rules.md` §9c. Defaults: `rules.testPrep` in `src/config/rules.ts`.

**Owner decisions (2026-12-10).** Name "Test prep" ("End-game" is the running track's short paper). The child starts it freely. The sheet ships with the first release. Answers update topic strength. No banner before the test date: it starts only when the button is pressed.

**Until ready (owner, 2026-12-10, v0.3.24).** The first version stopped after 3 rounds or one clean round. Agni's Hydrogen test prep ended at round 3 still missing 3 of 4 on Bosch process and Hydrogen as a reducing agent, so: no round cap; a weak topic must be right 2 times in a row (owner: yes); a stuck topic gets a "How it works" note and an easier question that doesn't count towards clearing (owner: yes); then a mock test, ready at the track's goal score, and mock tests again until full marks, with the mark shown on the certificate (owner). One test prep at a time per track, across days (the one-per-day rule is gone). Existing test preps carry on under the new rules.

**Weak means recently missed (owner, 2026-12-10, v0.3.26).** "Ever missed" made all 11 topics of Agni's Chemical reactions weak. A topic is now weak when missed in its last 5 answers before test prep (`weakWindow`), missed in test prep, or never answered: 5 of 11 there. Applies to test preps already open (it is worked out from the answers each time).

**Build.**
- `src/domain/testPrep.ts`: ranking, round 1, topic progress (weak, streak, cleared, stuck), practice and mock plans, next step, readiness, sheet validation (unit tests, including a replay of Agni's rounds).
- `src/server/testPrep.ts`: start, next round, retry, page view, jobs `write_test_prep` and `write_test_sheet` (integration tests).
- Migration 0025: table `test_preps`; `exams.test_prep_id` and `exams.test_prep_round`; AI purposes `write_test_prep`, `write_test_sheet`.
- Migration 0026 (additive): `exams.test_prep_kind` (practice or mock), `test_preps.writing_kind`, `exam_questions.easier` and `exam_questions.how_it_works`.
- Test prep papers are exams on the track, left out of the goal, the next-exam logic, score bars, missing pieces and improvement points.
- Cost: one paper write per round (~$0.06, the same as an exam) and two sheets (~$0.05 each), within the holder's AI allowance (held like exams when it's used up). A test prep like Agni's: about 5 to 7 papers, $0.35 to $0.50.

**Ready for your test (owner chose preview D, 2026-12-10).** When the latest mock test reached the goal (it was: when the last round had nothing missed), the track's cards get fine pale stripes, a "Ready for the test" stamp with the mock test's mark and a "Ready for your test" line, until the next test prep or new topics. The left strip keeps the track's colour (the child's Tracks card gets the strip for this). On Today › Completed the row gets the stripes and a "Ready for your test" tag. The parent's card says "Ready for the test".
