import { describe, expect, it } from "vitest";
import { humanitiesResult, partsOf, shortMarking, subjectStyleOf } from "./subjectStyle";

describe("subjectStyleOf (owner, 2026-12-15)", () => {
  it("reads humanities subjects from the track name", () => {
    expect(subjectStyleOf({ name: "Geography: Disasters - Natural and Human-made" })).toBe("humanities");
    expect(subjectStyleOf({ name: "history: The Mughals" })).toBe("humanities");
    expect(subjectStyleOf({ name: "History and civics: The Union Parliament" })).toBe("humanities");
  });
  it("keeps science, maths and languages on the default marking", () => {
    expect(subjectStyleOf({ name: "Physics: Current electricity" })).toBe("science");
    expect(subjectStyleOf({ name: "Hindi: Vyakaran" })).toBe("science");
    expect(subjectStyleOf({ name: "Geography" })).toBe("science");
    expect(subjectStyleOf({ name: null })).toBe("science");
  });
  it("lets a stored style win over the name", () => {
    expect(subjectStyleOf({ name: "Physics: Light", subjectStyle: "humanities" })).toBe("humanities");
    expect(subjectStyleOf({ name: "Geography: Maps", subjectStyle: "science" })).toBe("science");
  });
});

describe("parts of a humanities short answer", () => {
  it("gives a mark per part, 2 to 3 parts, short answers only", () => {
    expect(shortMarking({ type: "short", parts: ["Galena", "Illinois"] }, "t1")).toEqual({ marks: 2, markingPoints: [{ text: "Galena", topicId: "t1" }, { text: "Illinois", topicId: "t1" }] });
    expect(shortMarking({ type: "short", parts: ["Mitigation"] }, "t1")).toEqual({ marks: 1, markingPoints: null });
    expect(shortMarking({ type: "short", parts: null }, "t1")).toEqual({ marks: 1, markingPoints: null });
    expect(partsOf({ type: "multiple_choice", parts: ["a", "b"] })).toEqual([]);
    expect(partsOf({ type: "short", parts: [" a ", "", "b", "c", "d"] })).toEqual(["a", "b", "c"]);
  });
});

describe("humanitiesResult", () => {
  const r = { correct: false, reason: "You missed clothes." };
  it("is correct only when every part is met", () => {
    expect(humanitiesResult({ key: "A1", parts: ["Food", "Freshwater", "Clothes"] }, { ...r, partsMet: [true, true, false] })).toMatchObject({ correct: false, partsMet: [true, true, false], partsFound: null });
    expect(humanitiesResult({ key: "A1", parts: ["Food", "Freshwater"] }, { ...r, correct: false, partsMet: [true, true] })).toMatchObject({ correct: true, reason: "" });
  });
  it("keeps parts the marker found for an older question, 2 to 3 of them", () => {
    expect(humanitiesResult({ key: "A1" }, { ...r, parts: ["Galena", "Illinois"], partsMet: [true, false] })).toMatchObject({ partsFound: ["Galena", "Illinois"], partsMet: [true, false] });
    expect(humanitiesResult({ key: "A1" }, { ...r, correct: true, parts: ["Only one"], partsMet: [true] })).toMatchObject({ correct: true, partsMet: null, partsFound: null });
  });
  it("falls back to one mark when parts met don't match the parts", () => {
    expect(humanitiesResult({ key: "A1", parts: ["a", "b"] }, { ...r, correct: true, partsMet: [true] })).toMatchObject({ correct: true, partsMet: null });
  });
  it("keeps a textbook note only when something was credited", () => {
    const note = "As per the textbook: uncovered food and water.";
    expect(humanitiesResult({ key: "A1" }, { correct: true, reason: "", textbookNote: note }).textbookNote).toBe(note);
    expect(humanitiesResult({ key: "A1" }, { correct: false, reason: "No.", textbookNote: note }).textbookNote).toBeNull();
    expect(humanitiesResult({ key: "A1", parts: ["a", "b"] }, { correct: false, reason: "No.", partsMet: [true, false], textbookNote: note }).textbookNote).toBe(note);
  });
});
