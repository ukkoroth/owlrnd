import { describe, expect, it } from "vitest";
import { exactLanguageMatch, exactMatch, scoreOutOf10 } from "./scoring";

describe("scoreOutOf10 (rules §6)", () => {
  it("scales marks to 10 and rounds", () => {
    expect(scoreOutOf10(8, 10)).toBe(8);
    expect(scoreOutOf10(7, 9)).toBe(8); // 7.78
    expect(scoreOutOf10(5, 9)).toBe(6); // 5.56
    expect(scoreOutOf10(0, 10)).toBe(0);
    expect(scoreOutOf10(0, 0)).toBe(0);
  });
});

describe("exactMatch (skips the AI for identical answers)", () => {
  it("ignores case, spaces and punctuation", () => {
    expect(exactMatch("Ohm's law", "ohms law")).toBe(true);
    expect(exactMatch("10 V", "10V")).toBe(true);
    expect(exactMatch("0.25 A", "0.25 a")).toBe(true);
    expect(exactMatch("Kilowatt-hour", "kilowatt hour.")).toBe(true);
  });
  it("is strict otherwise, and never matches a blank", () => {
    expect(exactMatch("0.25 A", "0.5 A")).toBe(false);
    expect(exactMatch("2.5 Ω", "25 Ω")).toBe(false);
    expect(exactMatch("Ohm's law", "  ")).toBe(false);
  });
});

describe("Hindi answers (owner, 2026-12-26)", () => {
  it("a wrong matra or bindu is never an exact match (it was until 2026-12-26)", () => {
    for (const [a, b] of [["की", "का"], ["कि", "की"], ["खाई", "खाए"], ["है", "हैं"], ["दिन", "दीन"]] as const) {
      expect(exactMatch(a, b)).toBe(false);
      expect(exactLanguageMatch(a, b)).toBe(false);
    }
    expect(exactMatch("विद्यालय", "विद्यालय।")).toBe(true);
  });
  it("on a language track only the very same text skips the AI: punctuation and word breaks may be the question", () => {
    expect(exactLanguageMatch("वाह! कितना सुंदर दृश्य है।", " वाह!  कितना सुंदर दृश्य है। ")).toBe(true);
    expect(exactLanguageMatch("वाह! कितना सुंदर दृश्य है।", "वाह कितना सुंदर दृश्य है")).toBe(false);
    expect(exactLanguageMatch("\u095B", "\u091C\u093C")).toBe(true); // ज़ typed either way
    expect(exactLanguageMatch("", " ")).toBe(false);
  });
});
