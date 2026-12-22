# Writing a chapter of the question bank

One JSON file per chapter, `cbse-<class>-<subject>-<number>.json`, of type `CatalogueChapter` (`src/domain/catalogue.ts`). Check it with `npx tsx scripts/catalogue-check.ts <file>`; it must print `ok`.

**Original work only.** The textbook is a reference for what the chapter covers, its terms, notation and level. Write new questions with new numbers, names and situations. Never copy or lightly reword its sentences, exercises or examples, and never refer to the book, a page, a figure or "the chapter": each question must stand on its own.

**Topics.** 6–9 for a normal chapter (4–5 for a very short one), in teaching order, covering everything examinable. Short names a student would recognise (max 48 characters).

**Per topic, 16 questions and 5 flashcards.**

| Angle | Type | Count | What it asks |
|---|---|---|---|
| recognise | multiple_choice | 2 | Pick the right fact, name or example; wrong options are near-misses |
| recall | short | 4 | Produce a name, term, value or rule from memory; the answer is not in the question |
| apply | 2 multiple_choice + 2 short | 4 | A new situation or new numbers |
| explain | short | 3 | Why, or why not, in one sentence; the answer is the reason |
| exception | multiple_choice | 2 | "Which statement is correct?" / "Which of these is NOT…", testing over-generalisations |
| assertion_reason | multiple_choice | 1 | Prompt is exactly `Assertion (A): …\nReason (R): …`; leave out `options` |

- **Groups:** a missed question comes back as another of its group. In each topic pair up at least 2 recall, 2 apply and 2 explain questions: same `group`, same idea, different wording and numbers. Other questions get their own group.
- **Difficulty** 1–5. In every topic at least 2 recall, 2 apply and 2 explain questions are 3 or more. Spread the rest.
- **Facts must be right.** Work out every numerical answer yourself, twice. Exactly one option may be defensible. Wrong options reflect real mistakes and are about as long as the right one. Spread the right option evenly over the four positions; vary the assertion_reason answer from topic to topic.
- **Short answers** are a word, a number with its unit, or one sentence, with one clearly expected answer. `accept` lists other forms that are fully right (spellings, with and without unit, words for digits). Not needed for explain.
- **Explanations:** one or two plain sentences saying why the answer is right. Never name an option by its letter.
- **Text only:** no pictures, no LaTeX. Powers are written with ^ (`3^4`, `2^-3`, `x^2`), roots with √ (`√49`, `∛27`), × ÷ − as characters, fractions as `3/4`. Chemical formulas and units in plain characters.
- **Language:** plain English for a 13-year-old, Indian names and settings, neutral and fair on people, religions and communities.
- **Flashcards:** front under 200 characters, answer under 120, explanation under 300. Don't reuse a question's wording.

Ids: questions `<topicKey>-01`…`-16`, cards `<topicKey>-c1`…`-c5`.

```json
{ "id": "cbse-8-mathematics-1", "board": "cbse", "classLevel": 8, "subject": "mathematics", "number": 1, "title": "…",
  "topics": [ { "key": "perfect_squares", "name": "Perfect squares",
    "questions": [
      { "id": "perfect_squares-01", "angle": "recognise", "type": "multiple_choice", "difficulty": 1, "group": "ps_a", "prompt": "…", "options": ["…","…","…","…"], "correctIndex": 2, "explanation": "…" },
      { "id": "perfect_squares-03", "angle": "recall", "type": "short", "difficulty": 3, "group": "ps_c", "prompt": "…", "answer": "…", "accept": ["…"], "explanation": "…" } ],
    "cards": [ { "id": "perfect_squares-c1", "front": "…", "answer": "…", "explanation": "…" } ] } ] }
```
