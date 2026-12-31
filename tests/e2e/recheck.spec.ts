import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

// "Check this mark again" (owner, 2026-12-31; rules §6a). PW_SHOTS=<folder> saves screenshots.
test.afterAll(closeDb);
const shot = async (page: Page, name: string) => void (process.env.PW_SHOTS && (await page.screenshot({ path: `${process.env.PW_SHOTS}/${name}.png` })));

const paper: FixtureQuestion[] = [
  { type: "multiple_choice", prompt: "Machines J, K, L and M give 30 dB, 60 dB, 100 dB and 130 dB. A worker stands next to one all day. Whose sound can harm the ears?", options: ["M only", "L and M", "K, L and M", "L only"], correct: 0, explanation: "The book calls only sound above 120 dB noise." },
  { type: "short", prompt: "A time period changes from 0.004 s to 0.02 s. Give the formula for frequency, find both frequencies and say how many times it changed.", expected: "f = 1/T; 250 Hz, then 50 Hz; it went down 5 times", explanation: "Frequency is 1 divided by the time period." },
  { type: "short", prompt: "Name the unit of frequency.", expected: "Hertz", explanation: "Frequency is measured in hertz." },
  { type: "short", prompt: "Name the unit of loudness.", expected: "Decibel", explanation: "Loudness is measured in decibels." },
];

test("a learner has marks checked again: raised, a mark per part, and one that stays", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Physics: Sound", questions: paper });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await page.getByRole("link", { name: /Start exam 1/ }).click();
    await page.locator('[data-question="0"]').locator("label", { hasText: "Option B:" }).click();
    await page.locator('[data-question="1"]').getByRole("textbox").fill("1/t, before 250, after 50");
    await page.locator('[data-question="2"]').getByRole("textbox").fill("metre");
    await page.getByRole("button", { name: "Submit exam" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Submit anyway" }).click();
    await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
    await page.getByRole("link", { name: "See marked paper" }).click();
    await expect(page.getByText("Marked paper · 0 / 10")).toBeVisible();
    await shot(page, "1-marked");

    const ask = async (n: number, note: string, name?: string) => {
      await page.getByRole("button", { name: `Check this mark again: question ${n}` }).click();
      await page.getByLabel(/Why do you think it's right/).fill(note);
      if (name) await shot(page, name);
      await page.getByRole("button", { name: "Check again", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    // The blank one can't be checked.
    await expect(page.locator('[data-question="3"]')).toContainText("(blank)");
    await expect(page.getByRole("button", { name: "Check this mark again: question 4" })).toHaveCount(0);

    await ask(1, "It's a fault: the question never says 120 dB", "2-ask");
    await expect(page.locator('[data-question="0"]')).toContainText("Checked again: now 1 of 1 mark (was 0 of 1)", { timeout: 20_000 });
    await expect(page.locator('[data-question="0"]')).toContainText("Your answer, L and M, was given the mark too.");
    await ask(2, "Most of the parts are right");
    await expect(page.locator('[data-question="1"]')).toContainText("Checked again: now 2 of 3 marks (was 0 of 1)", { timeout: 20_000 });
    await ask(3, "I am sure");
    await expect(page.locator('[data-question="2"]')).toContainText("Checked again: the mark stays", { timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Check this mark again/ })).toHaveCount(0);
    await expect(page.getByText("Marked paper · 5 / 10")).toBeVisible();
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
    await shot(page, "3-checked");
    if (await page.getByRole("button", { name: "Previous page" }).isVisible()) await page.getByRole("button", { name: "Previous page" }).click();
    await shot(page, "3-raised");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await shot(page, "4-phone");

    // The parent sees it in the exam history, and on the marked paper.
    await page.context().clearCookies();
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInFully(page, parent.email, parent.password, parent.email, /\/students/);
    await page.goto(`/students/${studentId}/tracks/${trackId}`);
    await expect(page.getByText("3 marks checked again, 2 raised")).toBeVisible();
    await shot(page, "5-parent-history");
    await page.getByRole("link", { name: /Marked paper for exam 1/ }).click();
    await expect(page.getByText("Checked again: now 1 of 1 mark (was 0 of 1)").first()).toBeVisible();
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
