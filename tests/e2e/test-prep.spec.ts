import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, type FixtureQuestion } from "../fixtures";
import { openTrack, signInFully } from "./helpers";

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
      // Right for the fixture paper ("Ohm's law") and for the fake AI's papers ("An idea from <topic>").
      else await q.getByRole("textbox").fill(right ? "ohms law, an idea from resistors" : "dont know");
    }
    const next = page.getByRole("button", { name: "Next page" });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "Submit exam" }).click();
  await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
}

test("test prep: starts only from the button, practises until topics are cleared, then a mock test makes the learner ready", async ({ page }) => {
  test.setTimeout(90_000); // the whole test prep, then a second one marked completed early and continued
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
  // On paper the sheet takes the whole page width, not the grid's first column (owner, 2026-12-10).
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ media: "print" });
  const sheetBox = (await page.getByRole("region", { name: "Before your test" }).boundingBox())!;
  expect(sheetBox.width).toBeGreaterThan(1280 * 0.9);
  await page.emulateMedia({ media: "screen" });

  await start1.click();
  await takeAll(page, false);
  await expect(page.getByRole("heading", { name: "Test prep result" })).toBeVisible();
  await expect(page.getByText(/Test prep · round 1/)).toBeVisible();
  await page.getByRole("link", { name: "Back to test prep" }).click();

  // Every topic was missed in round 1: all three must be cleared now.
  await expect(page.getByRole("heading", { name: "Your topics to clear" })).toBeVisible();
  await expect(page.getByText("0 of 2 right in a row")).toHaveCount(3);
  await page.getByRole("button", { name: /Round 2: topics not cleared yet · 6 questions/ }).click();
  await expect(page.getByRole("link", { name: "Start round 2" })).toBeVisible({ timeout: 30_000 });

  // Today lists the round with the other exams (owner, 2026-12-10), not only under Completed.
  await page.goto("/today");
  const suggested = page.getByRole("region", { name: "Suggested practice exams" });
  await expect(suggested.getByRole("link", { name: `Start test prep round 2: ${trackName}` })).toBeVisible();
  // While test prep is under way the track is a card, not under Completed (owner, 2026-12-11).
  await expect(page.getByRole("region", { name: "Completed" })).toHaveCount(0);

  // The rounds show in past exams by name, and the goal stays reached.
  await page.goto("/today?tab=recent");
  await expect(page.getByText("· Test prep · round 1")).toBeVisible();
  await page.goto("/tracks");
  await expect(page.getByText(/Goal reached on \d+ \w+/)).toBeVisible();

  // Round 2 all right clears every topic; then the mock test, and full marks makes the learner ready, with the mark.
  await page.goto("/today");
  await page.getByRole("link", { name: `Start test prep round 2: ${trackName}` }).click();
  await takeAll(page, true);
  await page.getByRole("link", { name: "Back to test prep" }).click();
  await expect(page.getByText("✓ Cleared")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Round 3: mock test · 10 questions/ })).toBeVisible();
  // Between rounds Today still has the card (owner, 2026-12-11); its button asks for the next round.
  await page.goto("/today");
  await suggested.getByRole("button", { name: `Start test prep mock test: ${trackName}` }).click();
  const startMock = suggested.getByRole("link", { name: `Start test prep mock test: ${trackName}` });
  await expect(startMock).toBeVisible({ timeout: 30_000 });
  await startMock.click();
  await takeAll(page, true);
  await expect(page.getByText("Full marks on the mock test. You're ready for your test!")).toBeVisible();

  // Full marks: the card stays on Today until it's marked as completed, then the track is under Completed again.
  await page.goto("/today");
  await suggested.getByRole("button", { name: `Mark test prep as completed: ${trackName}` }).click();
  await expect(page.getByRole("region", { name: "Completed" }).getByRole("button", { name: `Test prep: ${trackName}` })).toBeVisible();
  await expect(page.getByRole("region", { name: "Suggested practice exams" })).toHaveCount(0);

  await page.goto("/tracks");
  await openTrack(page, trackName);
  await expect(page.getByText(/Ready for your test\. Mock test 10 \/ 10 today: full marks\./)).toBeVisible();

  // A new test prep can be marked as completed at any stage, e.g. once the real test is over (owner, 2026-12-11).
  await page.goto("/today");
  await page.getByRole("region", { name: "Completed" }).getByRole("button", { name: `Test prep: ${trackName}` }).click();
  await expect(page).toHaveURL(/\/test-prep$/);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: `Start test prep round 1: ${trackName}` })).toBeVisible({ timeout: 30_000 });
  await openTrack(page, trackName);
  await page.getByRole("button", { name: `Mark test prep as completed: ${trackName}` }).click();
  await expect(page.getByText("Test prep · stopped at round 1")).toBeVisible();
  await page.goto("/today");
  const done = page.getByRole("region", { name: "Completed" });
  // Test prep opens it again, to continue where it was left off (owner, 2026-12-11).
  await done.getByRole("button", { name: `Test prep: ${trackName}` }).click();
  await expect(page).toHaveURL(/\/test-prep$/);
  await expect(page.getByRole("button", { name: "Start a new test prep" })).toBeVisible();
  await page.getByRole("button", { name: "Continue where you left off" }).click();
  await expect(page.getByRole("button", { name: "Continue where you left off" })).toHaveCount(0);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: `Start test prep round 1: ${trackName}` })).toBeVisible();
});
