import { describe, expect, it } from "vitest";
import { looksLikeBot } from "./signUpGuard";

describe("sign-up bot check (owner, 2026-12-12)", () => {
  const now = 1_000_000_000;
  it("lets a person through", () => expect(looksLikeBot({ website: "", openedAt: String(now - 20_000) }, now, 3)).toBe(false));
  it("refuses a filled-in hidden field", () => expect(looksLikeBot({ website: "http://spam", openedAt: String(now - 20_000) }, now, 3)).toBe(true));
  it("refuses a form sent too fast, or without the page's time", () => {
    expect(looksLikeBot({ website: "", openedAt: String(now - 1_000) }, now, 3)).toBe(true);
    expect(looksLikeBot({ website: "", openedAt: "" }, now, 3)).toBe(true);
  });
});
