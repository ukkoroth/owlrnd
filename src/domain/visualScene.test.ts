import { describe, expect, it } from "vitest";
import { sampleVisuals } from "@/content/visuals/samples";
import { checkScene, labelProblems, parseScene, polar, resolvePoint, type Scene } from "./visualScene";

const base = (): Scene => ({
  size: [400, 240],
  alt: "A ray and a mirror",
  points: { O: [200, 200], A: { from: "O", deg: 90, len: 100 } },
  steps: [{ caption: "A ray goes up.", add: [{ t: "seg", a: "O", b: "A", arrow: "mid" }] }],
});

const errorsOf = (s: unknown) => {
  const r = checkScene(s);
  return r.ok ? [] : r.errors;
};

describe("checkScene", () => {
  it("accepts all nine preview scenes", () => {
    for (const v of sampleVisuals) expect(errorsOf(v.scene), v.key).toEqual([]);
  });

  it("works out points from an angle and a length (0° right, 90° up)", () => {
    const [x, y] = polar([200, 200], 90, 100);
    expect(x).toBeCloseTo(200);
    expect(y).toBeCloseTo(100);
    expect(resolvePoint({ O: [10, 10], P: { from: "O", deg: 0, len: 5 } }, "P")).toEqual([15, 10]);
    expect(resolvePoint({ L: "L" }, "L")).toBeNull();
  });

  it("rejects unknown points and points outside the frame", () => {
    const s = base();
    s.steps[0]!.add.push({ t: "seg", a: "O", b: "Q" });
    s.steps[0]!.add.push({ t: "dot", at: { from: "O", deg: 0, len: 500 } });
    const errs = errorsOf(s);
    expect(errs.some((e) => e.includes('unknown point "Q"'))).toBe(true);
    expect(errs.some((e) => e.includes("outside the 400×240 frame"))).toBe(true);
  });

  it("keeps to the step, caption, label and shape limits", () => {
    const s = base();
    s.steps = Array.from({ length: 6 }, () => ({ caption: "x".repeat(141), add: [] }));
    s.base = Array.from({ length: 41 }, () => ({ t: "text" as const, at: [10, 10] as [number, number], s: "a label that is far too long to fit" }));
    const errs = errorsOf(s);
    expect(errs).toContain("use 1 to 5 steps");
    expect(errs.some((e) => e.includes("caption must be 1–140"))).toBe(true);
    expect(errs.some((e) => e.includes("labels must be 1–24"))).toBe(true);
    expect(errs.some((e) => e.includes("at most 40 shapes"))).toBe(true);
  });

  it("only moves or turns groups that were added earlier", () => {
    const s = base();
    s.steps[0]!.add.unshift({ t: "move", id: "fish", by: [0, -40] });
    s.steps.push({ caption: "Turn.", add: [{ t: "seg", id: "ray", a: "O", b: "A" }, { t: "rotate", id: "ray", deg: 90 }] });
    const errs = errorsOf(s);
    expect(errs.some((e) => e.includes('"fish" must be added before'))).toBe(true);
    expect(errs.some((e) => e.includes("only a group can be moved or turned"))).toBe(true);
  });

  it("allows only plain path commands and the fixed colours", () => {
    const s = base();
    s.steps[0]!.add.push({ t: "path", d: "M0 0 L10 10 <script>" });
    expect(errorsOf(s).some((e) => e.includes("d may use only"))).toBe(true);
    expect(errorsOf({ ...base(), steps: [{ caption: "x", add: [{ t: "seg", a: "O", b: "A", color: "#ff0000" }] }] }).length).toBeGreaterThan(0);
  });

  it("rejects unknown fields and bad JSON", () => {
    expect(errorsOf({ ...base(), script: "x" }).length).toBeGreaterThan(0);
    expect(parseScene("{nope")).toEqual({ ok: false, errors: ["the scene is not valid JSON"] });
    expect(parseScene(JSON.stringify(base())).ok).toBe(true);
  });
});

describe("label length", () => {
  const withText = (s: string) => ({ ...base(), steps: [{ caption: "A label.", add: [{ t: "text", at: [200, 100], s }] }] });
  it("names the label that is too long, and doesn't count Hindi vowel signs", () => {
    expect(errorsOf(withText("the verb matches the object"))[0]).toContain('"the verb matches the object" has 27');
    const hindi = "सीमा ने मीठी रोटी खाई थी";
    expect(hindi.length).toBeGreaterThan(20);
    expect(errorsOf(withText(hindi))).toEqual([]);
    expect(errorsOf(withText(" "))[0]).toContain("labels must be 1–24");
  });
});

describe("labelProblems (lesson pictures, owner 2026-12-30)", () => {
  const withItems = (...add: Scene["steps"][number]["add"]): Scene => ({ size: [460, 290], alt: "Idioms", steps: [{ caption: "Idioms.", add }] });

  it("finds a label cut off at the edge, in Hindi too", () => {
    expect(labelProblems(withItems({ t: "text", at: [30, 85], s: "नौ दो ग्यारह होना", size: 16 }))[0]).toContain("runs outside the frame");
    expect(labelProblems(withItems({ t: "text", at: [30, 85], s: "नौ दो ग्यारह होना", size: 16, anchor: "start" }))).toEqual([]);
    expect(labelProblems(withItems({ t: "text", at: [440, 85], s: "Governor-General", anchor: "start" }))).toHaveLength(1);
  });

  it("finds a filled box drawn over a label, and allows a box drawn first", () => {
    const box = { t: "rect" as const, x: 270, y: 60, w: 175, h: 205, fill: "pale" as const };
    const text = { t: "text" as const, at: [340, 85] as [number, number], s: "भाग जाना" };
    expect(labelProblems(withItems(text, box))[0]).toContain('hides the text "भाग जाना"');
    expect(labelProblems(withItems(box, text))).toEqual([]);
  });

  it("has nothing to say about the preview scenes", () => {
    for (const v of sampleVisuals) expect(labelProblems(v.scene), v.key).toEqual([]);
  });
});
