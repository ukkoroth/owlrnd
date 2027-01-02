import { expect, test } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail } from "../fixtures";
import { openTrack, signInFully } from "./helpers";

test.afterAll(closeDb);

// The Activity page (owner, 2027-01-02; rules §10a).
test("a parent sees what happened: in detail, filtered, and the menu's count clears", async ({ page, browser }) => {
  const { parent, student, studentId } = await createFamily();
  const name = "Maths: Linear equations";
  try {
    const q = (i: number) => ({ type: "short" as const, prompt: `Question ${i}?`, expected: "yes" });
    await createTrackWithExam(studentId, { name, questions: [1, 2, 3, 4].map(q), topicNames: ["Equations"], goal: { threshold: 8, runLength: 1 } });
    const ctx = await browser.newContext();
    const kid = await ctx.newPage();
    await signInFully(kid, student.username, student.password, parent.email, /\/today$/);
    await kid.getByRole("link", { name: /Start exam 1/ }).click();
    await expect(kid.locator('[data-question="3"]')).toBeVisible();
    for (const i of [0, 1, 2, 3]) await kid.locator(`[data-question="${i}"]`).getByRole("textbox").fill("yes");
    await kid.getByRole("button", { name: "Submit exam" }).click();
    await expect(kid).toHaveURL(/\/result$/, { timeout: 20_000 });
    await ctx.close();

    await signInFully(page, parent.email, parent.password, parent.email, /\/students$/);
    const menu = page.getByRole("complementary").getByRole("link", { name: /Activity/ });
    await expect(menu).toHaveAccessibleName(/1 new/);
    await menu.click();
    await expect(page.getByRole("heading", { level: 1, name: "Activity" })).toBeVisible();
    await expect(menu).toHaveAccessibleName("Activity"); // counted as seen now
    const goal = page.getByRole("button", { name: /Goal reached/ });
    await expect(goal).toContainText("New"); // and still marked for this visit
    await goal.click();
    await expect(page.getByText("The track has stopped. Add topics to set a new goal.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Add topics" })).toBeVisible();

    await page.getByRole("button", { name: "Exams and marks" }).click();
    await expect(goal).toHaveCount(0);
    await page.getByRole("button", { name: /Exam 1 marked: 10 \/ 10/ }).click();
    await page.getByRole("link", { name: "Open exam 1" }).click();
    await expect(page.locator('[data-question="0"]')).toBeVisible();

    await page.goto(`/students/${studentId}/tracks`);
    await openTrack(page, name);
    await page.getByRole("button", { name: `Archive ${name}` }).click();
    await page.getByRole("group", { name: /Archive/ }).getByRole("button", { name: "Archive" }).click();
    await expect(page.getByRole("button", { name: `Restore ${name}` })).toBeVisible();
    await page.goto("/activity");
    await expect(page.getByRole("button", { name: /Track archived/ })).toContainText(`${student.name} · ${name} · by you`);
    await expect(page.getByText("New", { exact: true })).toHaveCount(0);
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
