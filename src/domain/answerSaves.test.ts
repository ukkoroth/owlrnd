import { describe, expect, it } from "vitest";
import { localIsNewer, nextEditAt, readEdit } from "./answerSaves";

describe("which copy of an answer is the newest", () => {
  it("compares typing times within a tab, even when an older save arrived later", () => {
    expect(localIsNewer({ at: 200, tab: "a" }, { savedAt: 900, editedAt: 100, editedIn: "a" })).toBe(true);
    expect(localIsNewer({ at: 200, tab: "a" }, { savedAt: 100, editedAt: 200, editedIn: "a" })).toBe(false);
  });
  it("keeps the later arrival from another tab or an older save without a time", () => {
    expect(localIsNewer({ at: 200, tab: "a" }, { savedAt: 900, editedAt: 100, editedIn: "b" })).toBe(false);
    expect(localIsNewer({ at: 200, tab: "a" }, { savedAt: 900, editedAt: null, editedIn: null })).toBe(false);
    expect(localIsNewer({ at: 200, tab: "a" }, { savedAt: 100, editedAt: null, editedIn: null })).toBe(true);
    expect(localIsNewer({ at: 200, tab: "a" }, undefined)).toBe(true);
  });
  it("always moves forward, also when the clock is put back", () => {
    expect(nextEditAt(500, undefined)).toBe(500);
    expect(nextEditAt(500, 400)).toBe(500);
    expect(nextEditAt(300, 400)).toBe(401);
  });
  it("ignores an edit that isn't valid", () => {
    expect(readEdit({ at: 5, tab: "abc-1" })).toEqual({ at: 5, tab: "abc-1" });
    for (const bad of [null, undefined, {}, { at: -1, tab: "a" }, { at: 1.5, tab: "a" }, { at: 1, tab: "" }, { at: 1, tab: "x".repeat(65) }, { at: "1", tab: "a" }]) expect(readEdit(bad)).toBeNull();
  });
});
