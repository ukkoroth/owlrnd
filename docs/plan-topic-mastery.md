# Plan: topic mastery with multiple choice and short answers

Status: approved and built (milestones 1–2 and the missing-pages warning, 2026-12-11); milestone 3 (book questions) parked by the owner 2026-12-14 (see plan-book-questions.md); 4 parked.

## Why

A real school paper (Class 8 ICSE chemistry, 40 marks) was compared with the learner's 68 practice papers on the same two chapters. The learner was predicted to score about 72%.

The learner had been practising the right chapters. They lost marks because practice tested each fact from only one direction:

- **Recognition, not recall.** Practice mostly asked the learner to recognise a fact: the name sat in the question or the options. The paper asked them to recall it ("name the…"), apply it to a scenario with lettered substances, explain it, or spot an exception.
  - Multiple choice: 77% right.
  - Short answer: 57% right.
- **Equations written out.** Balanced equations had to be written out on the paper. The learner got 36% of them right in practice, and "=" was accepted as an arrow.
- **Uploaded pages missing.** Some facts on the paper were never in the uploaded pages, and the exercise questions were not all practised.
- **Goal reached too early.** The goal was reached on easy questions: 95% in 7 papers, then 63% in test prep.

The owner's decision: **keep multiple choice and short answers**, and add at most one third type. The plan therefore changes **what a question asks of a fact (its angle)**, not its format.

## 1. Angles

Every question gets an `angle` as well as its topic and type. The exam plan picks it the way it picks the type now.

| Angle | Type | What it asks | Example |
|---|---|---|---|
| recognise | MC | Pick the fact | "Which oxide is amphoteric?" |
| recall | short | Produce the name or term. The answer must not appear in the stem, the options or any other question on the same paper | "Name the solution that absorbs carbon monoxide in the Bosch process." |
| apply | MC or short | A new scenario, often with lettered substances (A, B, gas P) or new numbers | "Calcium burns in air to form white solid A…" |
| explain | short | Why, or why not, in one sentence | "Why does copper not react with zinc sulphate solution?" |
| exception | MC | "Which statement is correct?" or "Which does NOT…". The wrong options are true-sounding over-generalisations. **This is how true/false is covered** | "Which carbonate does not decompose on heating?" |
| assertion-reason | MC | The board's four fixed options. These already fit the "exactly 4 options" rule | |
| picture | MC or short | A drawn apparatus or figure in the stem, drawn by the existing picture engine (draw_visuals scenes) | Zinc and dilute HCl collected over water: "Name gas P." |

Other paper formats map onto these angles:

| Paper format | Covered by |
|---|---|
| True/False | exception (MC) |
| Fill in from the brackets | recognise (MC), with the two bracket options among the four |
| Name the following | recall (short) |
| Assertion-reason | assertion-reason (MC) |
| Structured question (A, B, (a)–(c)) | apply questions that share a stem. They can sit next to each other on a paper ("Use this for questions 7–9"), and each is still MC or short and marked on its own |
| Diagram questions | picture |
| Balanced equations | short with strict marking, or the third type (section 5) |

Writer rules (added to the question-writing prompt):

- Each angle gets 2–3 lines of instructions.
- A recall question never gives the answer away. The validator checks that the expected answer does not appear in the stem.
- Wrong options include near-misses: similar colours (dirty green against reddish-brown), "does not react", and steps from real lab procedure.
- About half of the exception statements are false.

## 2. The angle ladder: how a topic moves through angles

A topic's next question takes the **lowest angle it has not yet got right**, in this order:

`recognise → recall → apply / explain → exception / assertion-reason → picture`

- Once a topic is right at recognise, it moves on to recall, and so on.
- The multiple-choice share falls as topics climb: about 70% MC on a new topic, about 40% MC once it is past recall.
- `rules.exam.minMultipleChoiceShare` becomes a starting value rather than a floor.
- Retries ("retry of…") keep the angle that was missed.

## 3. Facts to cover, taken from the material

When a track is created, or material is added, the AI makes a **fact list** for each topic from the material. The list covers:

- key facts;
- exceptions;
- colours and observations;
- conditions (temperature, catalyst);
- equations;
- **every question in the book's exercise and objective pages**.

These are stored as `topic_facts` (topic, text, kind, source page). Plans prefer facts not yet asked, and a fact counts as covered once it has been right at recall or apply.

**Material check.** The AI also says what the pages do not cover, and asks for the missing pages before the track starts. An example: "These are summary and exercise pages; the chapter's explanation pages are missing." Two of the learner's tracks so far were built without explanation pages: Chemical reactions and Factorisation.

## 4. Mastery and the goal

**Mastered.** A topic is mastered when all three hold:

- it is strong by today's rule (80% of its last 5 answers);
- it has been right at least once at recall, apply and explain, at difficulty 3 or above, among its recent answers;
- most of its facts are covered (`rules.mastery.factShare`, default 0.8).

**The goal.** `rules.goal.coverage` gets a new value, `"all_mastered"`, which becomes the default for new tracks. The goal is then the score run plus every topic mastered.

On this learner's Hydrogen track, the goal would not have come after 7 easy papers.

**Display.** The track card's topic strip shows mastered, strong (recognised only), needs work and not tested.

**Test prep.** The mock test uses a school-paper mix of angles.

## 5. The third type, if any: "Write it out"

The recommended third type, if one is added, is a written-out answer marked on its notation.

**Where it is used:**

- chemistry: balanced equations;
- maths: a final expression ("factorise completely").

**What it adds over a short answer:**

- **An input with → and ⇌ keys.** Digits after a letter become subscripts as the learner types. A "reads as …" line shows the answer as it will be marked, the same as the typed-maths preview.
- **Marking in separate checks.**
  - For an equation: formulas (including diatomic gases), balance, and arrow.
  - In maths: complete or not.
  - Each check gets its own tick or cross on the marked paper.
  - "=" is a miss in chemistry.
- **A quota.** At least 15% of questions on topics that have equations, always written from words only, with no skeleton given.

**Without the third type,** equations stay short answers with a stricter marking prompt and a "reads as" line. That is cheaper, but it gives no arrow keys and no per-check feedback.

## Milestones

1. **Angles.** Add `questions.angle` (migration). Extend the writer prompt and validator, and add the angle to `examPlan`. The ladder at first uses only right and wrong per angle.
2. **Mastery and goal.** Add `rules.mastery`, the `all_mastered` coverage, the track card strip, and a test prep mock mix.
3. **Facts.** Add `topic_facts` (migration), a fact list job when a track is created or material is added, the material check in the creation chat, and fact coverage in plans.
4. ~~Write it out~~: parked (decision 1).

## Cost

- Question writing grows by a short fact list in the prompt.
- Mastery needs more papers per track: roughly a third more, judging by the Hydrogen track.
- The fact list job is one call per track or material update, about $0.05–0.10.

## Owner decisions (2026-12-11)

1. **Write it out: parked.** Equations stay short answers. The writer is told to ask for them from words only, and the marker is told to be strict on formulas, balance and the arrow ("=" is a miss in chemistry). The separate input and per-check marking go to the roadmap.
2. **Mastery goal on new tracks only.** Tracks created from now on get `coverage: "all_mastered"`. Existing tracks keep their rule. The owner will create a fresh Factorisation track with every page.
3. **Picture angle: now.** Use the picture engine's scenes in the question stem.
4. **No syllabus facts beyond the material.** Instead, the create-track side panel warns the parent when the uploaded pages look incomplete (for example only summary, question or exercise pages, or gaps in page numbers), and says which kinds of pages are missing.
