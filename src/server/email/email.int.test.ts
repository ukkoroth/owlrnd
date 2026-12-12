import { beforeAll, describe, expect, it } from "vitest";
import { clearInbox, latestCode } from "../../../tests/mailpit";
import { emailSender, renderCodeEmail } from ".";

// Sends through Mailpit (npm run db:up starts it) and reads the code back from its API.
describe("email via Mailpit", () => {
  beforeAll(async () => {
    process.env.EMAIL_TRANSPORT = "smtp";
    await clearInbox();
  });

  it("delivers a sign-in code that a test can read back", async () => {
    const sentAt = new Date(Date.now() - 1000);
    await emailSender().sendCode({
      to: "parent@example.com",
      parentName: "Atticus",
      purpose: "sign_in",
      code: "482913",
      studentName: "Scout",
      ttlMinutes: 10,
    });
    expect(await latestCode("parent@example.com", { after: sentAt })).toBe("482913");
  });
});

describe("code emails to an unconfirmed address (owner, 2026-12-12)", () => {
  const base = { to: "x@example.com", parentName: "Atticus", code: "123456", ttlMinutes: 10 };
  it("never carry the typed name: a stranger's inbox gets no text someone else wrote", () => {
    for (const purpose of ["verify_email", "change_email"] as const) {
      const { text } = renderCodeEmail({ ...base, purpose });
      expect(text.startsWith("Hi,\n")).toBe(true);
      expect(text).not.toContain("Atticus");
    }
  });
  it("greet a confirmed account holder by name", () => {
    expect(renderCodeEmail({ ...base, purpose: "sign_in" }).text.startsWith("Hi Atticus,")).toBe(true);
  });
});
