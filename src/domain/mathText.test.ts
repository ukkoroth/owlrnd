import { describe, expect, it } from "vitest";
import { hasMath, mathParts } from "./mathText";

/** "[...]" marks maths (as LaTeX), the rest is text. */
const show = (s: string) => mathParts(s).map((p) => ("math" in p ? `[${p.math}]` : p.text)).join("");

describe("maths in text, typeset like an exam sheet", () => {
  it("finds powers, terms and whole expressions in a question, leaving the words as text", () => {
    expect(show("What is the HCF of 12x^2y^3z, 20x^3y^2 and 28x^4y?")).toBe("What is the HCF of [12x^{2}y^{3}z], [20x^{3}y^{2}] and [28x^{4}y]?");
    expect(show("Factorise by grouping: pq + 5q - 2p - 10")).toBe("Factorise by grouping: [pq + 5q - 2p - 10]");
    expect(show("For which value of k is x^2 + kx + 36 equal to (x + 6)^2?")).toBe("For which value of k is [x^{2} + kx + 36] equal to [{(x + 6)}^{2}]?");
    expect(show("m^4 - 16 = (m^2 + 4)(m^2 - 4)")).toBe("[m^{4} - 16 = {(m^{2} + 4)}{(m^{2} - 4)}]");
    expect(show("A rectangle has area 6x^2 + 9x square units and width 3x units.")).toBe("A rectangle has area [6x^{2} + 9x] square units and width [3x] units.");
  });

  it("turns roots, times, divide and plus-or-minus into maths symbols", () => {
    expect(show("the roots of the end terms (√9 = 3, √36 = 6)")).toBe("the roots of the end terms ([\\sqrt{9} = 3], [\\sqrt{36} = 6])");
    expect(show("f = R ÷ 2 so R = 2 × f")).toBe("[f = R \\div  2] so [R = 2 \\times  f]");
    expect(show("a^2 ± 2ab + b^2")).toBe("[a^{2} \\pm  2ab + b^{2}]");
  });

  it("leaves prose, lone numbers, lone letters, chemical formulas and words in brackets alone", () => {
    for (const s of ["Multiplication", "The HCF of 14, 21 and 35 is 7, not 35.", "Exam 5 is ready", "a", "2H2 + O2 → 2H2O", "Water is H2O.", "(see the table)", "It is 12 cm long."]) {
      expect(show(s)).toBe(s);
      expect(hasMath(s)).toBe(false);
    }
  });

  it("keeps the spaces around maths in the text", () => {
    expect(mathParts("so (x + 2) is")).toEqual([{ text: "so " }, { math: "{(x + 2)}" }, { text: " is" }]);
  });

  it("works on physics too", () => {
    expect(show("The distance P to C is 2f.")).toBe("The distance P to C is [2f].");
    expect(hasMath("x^2 + 3")).toBe(true);
  });

  it("keeps units upright and next to their number", () => {
    expect(show("36 m^2")).toBe("[36\\,\\mathrm{m}^{2}]");
    expect(show("A box of 8 cm^3 and area 6x^2 + 9x")).toBe("A box of [8\\,\\mathrm{cm}^{3}] and area [6x^{2} + 9x]");
    expect(show("sides of 23 m")).toBe("sides of 23 m");
  });
});
