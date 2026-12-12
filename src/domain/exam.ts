export type PaperQuestion = { id: string; type: "multiple_choice" | "short" | "long" };
/** `photos`: a written answer's photos of working (checkpoints, owner 2026-12-12); not saved with the answer. */
export type AnswerValue = { chosenOption: number | null; text: string | null; photos?: number };

export function isBlank(q: PaperQuestion, a: AnswerValue | undefined): boolean {
  if (!a) return true;
  if (q.type === "long" && (a.photos ?? 0) > 0) return false;
  return q.type === "multiple_choice" ? a.chosenOption === null : !(a.text ?? "").trim();
}

/** Question numbers (1-based, in paper order) with no answer (screen 4.1c). */
export function blankQuestions(questions: PaperQuestion[], answers: Record<string, AnswerValue | undefined>): number[] {
  return questions.flatMap((q, i) => (isBlank(q, answers[q.id]) ? [i + 1] : []));
}

/** "Question 8 is blank." / "Questions 8 and 10 are blank." / "Questions 3, 5 and 8 are blank." */
export function blankSentence(numbers: number[]): string {
  if (numbers.length === 1) return `Question ${numbers[0]} is blank.`;
  const list = `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
  return `Questions ${list} are blank.`;
}
