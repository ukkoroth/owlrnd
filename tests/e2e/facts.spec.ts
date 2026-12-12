import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);

/** Answers every question (first option, or a word), page by page, and hands the paper in. */
async function answerAndSubmit(page: Page) {
  for (;;) {
    for (const q of await page.locator("[data-question]").all()) {
      if (await q.getByRole("radio").count()) await q.getByRole("radio").first().check({ force: true });
      else await q.getByRole("textbox").fill("an answer");
    }
    const next = page.getByRole("button", { name: "Next page" });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "Submit exam" }).click();
}

// Facts from history (owner, 2026-12-11), shown while the paper is marked since 2026-12-12: learners skipped them
// when they came before the paper.
test("a fact from history comes while every 3rd exam is marked; the page waits for the learner, and the paper opens straight away", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", examNumber: 3, facts: true, topicNames: ["Reflection", "Refraction"] });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);

  // No fact before the paper any more.
  await page.goto(`/exam/${examId}`);
  await expect(page.locator('[data-question="0"]')).toBeVisible();
  await answerAndSubmit(page);

  await expect(page).toHaveURL(/\/marking$/);
  await expect(page.getByText("While we mark · a story from history")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(/The story behind (Reflection|Refraction)/);
  await expect(page.getByText("Picture: drawn by owlrnd")).toBeVisible();
  // Marked: the learner chooses when to see the result, and a reload shows the same story.
  const result = page.getByRole("link", { name: "See your result" });
  await expect(result).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/marking$/);
  await page.reload();
  await expect(page.getByText("While we mark · a story from history")).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/result$/);
});

test("That doesn't look right hides the fact, and the marking page goes on to the result", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", examNumber: 6, facts: true, topicNames: ["Reflection"] });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);
  await page.goto(`/exam/${examId}`);
  await answerAndSubmit(page);
  await page.getByRole("button", { name: "That doesn't look right" }).click();
  await expect(page).toHaveURL(/\/(marking|result)$/);
  await expect(page.getByText("While we mark · a story from history")).toHaveCount(0);
  await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
});

test("no fact after exam 1", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", facts: true });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);
  await page.goto(`/exam/${examId}`);
  await answerAndSubmit(page);
  await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
});
