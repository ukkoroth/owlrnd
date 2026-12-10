import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);

const topics = ["Ohm's law", "Resistors in series", "Resistors in parallel"];
const paper: FixtureQuestion[] = Array.from({ length: 10 }, (_, i) =>
  i < 6
    ? { type: "multiple_choice", prompt: `MCQ ${i + 1} on ${topics[i % 3]}`, options: ["right", "wrong one", "wrong two", "wrong three"], correct: 0 }
    : { type: "short", prompt: `Short ${i + 1} on ${topics[i % 3]}`, expected: "Ohm's law" },
);

async function takeAll(page: Page, right: boolean) {
  await expect(page.locator('[data-question="0"]')).toBeVisible();
  for (;;) {
    for (const i of await page.locator("[data-question]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-question"))))) {
      const q = page.locator(`[data-question="${i}"]`);
      if (await q.getByRole("radio").count()) await q.locator("label", { hasText: right ? "Option A:" : "Option B:" }).click();
      else await q.getByRole("textbox").fill(right ? "ohms law" : "no idea");
    }
    const next = page.getByRole("button", { name: "Next page" });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "Submit exam" }).click();
  await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
}

test("test prep: a finished track's papers start only from the button, and a round on what was missed follows", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const trackName = "Physics: Current electricity";
  await createTrackWithExam(studentId, { name: trackName, questions: paper, topicNames: topics, goal: { threshold: 8, runLength: 1 } });

  await signInFully(page, student.username, student.password, parent.email, /\/today$/);
  await page.getByRole("link", { name: /Start exam 1/ }).click();
  await takeAll(page, true);
  await expect(page.getByRole("heading", { name: "Goal reached!" })).toBeVisible();

  // The finished track offers Test prep under Completed; nothing is written before it is pressed.
  await page.goto("/today");
  const completed = page.getByRole("region", { name: "Completed" });
  await completed.getByRole("button", { name: `Test prep: ${trackName}` }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]+\/test-prep$/);
  await expect(page.getByRole("heading", { name: "Test prep", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Before your test" })).toBeVisible();
  const start1 = page.getByRole("link", { name: "Start round 1" });
  await expect(start1).toBeVisible({ timeout: 30_000 });
  // Nothing was ever missed, so there is no sheet to write.
  await expect(page.getByText("No sheet this time")).toBeVisible({ timeout: 30_000 });

  await start1.click();
  await takeAll(page, false);
  await expect(page.getByRole("heading", { name: "Test prep result" })).toBeVisible();
  await expect(page.getByText(/Test prep · round 1/)).toBeVisible();
  await page.getByRole("link", { name: "Back to test prep" }).click();

  await page.getByRole("button", { name: /Round 2: only what you missed/ }).click();
  await expect(page.getByRole("link", { name: "Start round 2" })).toBeVisible({ timeout: 30_000 });

  // Today lists the round with the other exams (owner, 2026-12-10), not only under Completed.
  await page.goto("/today");
  const suggested = page.getByRole("region", { name: "Suggested practice exams" });
  await expect(suggested.getByRole("link", { name: `Start test prep round 2: ${trackName}` })).toBeVisible();
  // Its Completed row says test prep is under way, apart from finished tracks without one.
  const row = page.getByRole("region", { name: "Completed" });
  await expect(row.getByText("Test prep · round 2 to take")).toBeVisible();
  await expect(row.getByRole("button", { name: `Continue test prep: ${trackName}` })).toBeVisible();

  // The rounds show in past exams by name, and the goal stays reached.
  await page.goto("/today?tab=recent");
  await expect(page.getByText("· Test prep · round 1")).toBeVisible();
  await page.goto("/tracks");
  await expect(page.getByText("Goal reached. Well done!")).toBeVisible();
});
