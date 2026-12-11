import { expect, test } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);

// Facts from history before an exam paper (owner, 2026-12-11).
test("a fact from history comes before every 3rd exam; Start exam opens the paper, and the fact isn't shown again", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", examNumber: 3, facts: true, topicNames: ["Reflection", "Refraction"] });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);

  await page.goto(`/exam/${examId}`);
  await expect(page.getByText("Before you begin · a story from history")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/The story behind (Reflection|Refraction)/);
  await expect(page.getByText("Picture: drawn by owlrnd")).toBeVisible();
  // Writing time hasn't started: the paper opens only from the button.
  await page.reload();
  await expect(page.getByText("Before you begin · a story from history")).toBeVisible();
  await page.getByRole("link", { name: "Start exam" }).click();
  await expect(page.locator('[data-question="0"]')).toBeVisible();

  // A started paper never shows the fact again.
  await page.goto(`/exam/${examId}`);
  await expect(page.locator('[data-question="0"]')).toBeVisible();
});

test("That doesn't look right hides the fact and opens the paper", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", examNumber: 6, facts: true, topicNames: ["Reflection"] });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);
  await page.goto(`/exam/${examId}`);
  await page.getByRole("button", { name: "That doesn't look right" }).click();
  await expect(page.locator('[data-question="0"]')).toBeVisible();
});

test("no fact before exam 1", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const { examId } = await createTrackWithExam(studentId, { name: "Physics: Light", facts: true });
  await signInFully(page, student.username, student.password, parent.email, /\/today$/);
  await page.goto(`/exam/${examId}`);
  await expect(page.locator('[data-question="0"]')).toBeVisible();
});
