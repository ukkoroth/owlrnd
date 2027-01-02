import { describe, expect, it } from "vitest";
import { rules } from "@/config/rules";
import { sampleCovers, solarSystemCover } from "@/content/covers/samples";
import { checkCover, parseCover } from "./coverCheck";
import { coverSymbol } from "./trackCover";

const errors = (shapes: unknown[]) => {
  const r = checkCover({ shapes });
  return r.ok ? [] : r.errors;
};
const big = { t: "rect", x: 10, y: 10, w: 140, h: 100, fill: "main" };

describe("track drawings (rules §9i)", () => {
  it("accepts every drawing made by hand", () => {
    for (const c of [...sampleCovers.map((s) => s.cover), solarSystemCover]) expect(checkCover(c)).toEqual({ ok: true, cover: c });
  });
  it("turns down what can't be drawn well, and says why", () => {
    expect(parseCover("{").ok).toBe(false);
    expect(errors([big])[0]).toContain("2 to");
    expect(errors([big, { t: "circle", x: 150, y: 60, r: 30, fill: "dark" }])[0]).toContain("outside");
    expect(errors([big, { t: "circle", x: 50, y: 60, r: 10 }])[0]).toContain("fill or a stroke");
    expect(errors([big, { t: "circle", x: 50, y: 60, r: 10, fill: "red" }])).toHaveLength(1);
    expect(errors([{ ...big, w: 30, h: 30 }, { ...big, w: 20, h: 20 }])[0]).toContain("too small");
    expect(errors([big, { t: "text", x: 80, y: 60, s: "Carbon", size: 20, fill: "white" }])[0]).toContain("characters");
    expect(errors(Array(rules.covers.maxShapes + 1).fill(big))[0]).toContain("shapes");
  });
  it("takes paths of capital commands only, with the right count of numbers, inside the canvas", () => {
    const path = (d: string) => errors([big, { t: "path", d, fill: "dark" }]);
    expect(path("M10 10H50V60Q40 80 10 60Z")).toEqual([]);
    expect(path("M10 10l20 20")[0]).toContain("capital");
    expect(path('M10 10"/><script>')[0]).toContain("capital");
    expect(path("M10 10L20")[0]).toContain("count of numbers");
    expect(path("M10 10L400 20")[0]).toContain("outside");
  });
  it("has a sign for a subject, or the chapter's first letter", () => {
    expect(coverSymbol("Maths: Sets")).toBe("π");
    expect(coverSymbol("Chemistry: Carbon")).toBe("H₂O");
    expect(coverSymbol("Hindi: असाध्य एड्स")).toBe("अ");
    expect(coverSymbol("History: The Revolt of 1857")).toBe("R");
    expect(coverSymbol("The Solar System")).toBe("S");
    expect(coverSymbol("")).toBe("?");
  });
});
