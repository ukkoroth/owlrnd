import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, deleteParentByEmail } from "../fixtures";
import { signInFully, signOut } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/learn-first" : null;
const shot = async (page: Page, name: string, fullPage = true) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage });
};

async function say(page: Page, text: string) {
  await page.getByLabel("Message").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

// Learn first (owner, 2026-12-30): a chapter not taught in class yet starts with lessons, then an easier exam.
test("a track not taught in class yet starts with lessons; the exam opens after them; the parent ends it", async ({ page }) => {
  test.setTimeout(120_000);
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    await signInFully(page, parent.email, parent.password, parent.email, /\/students$/);
    await page.goto(`/students/${studentId}/tracks/new`);
    // The question is there from the start; the starter for an untaught chapter answers it, and a reload keeps it.
    await expect(page.getByRole("radio", { name: "Yes" })).toBeChecked();
    if (shots) await page.screenshot({ path: "tmp/screenshots/new-track-panel/built-start.png" });
    await page.getByRole("button", { name: "A chapter not taught in class yet" }).click();
    await expect(page.getByRole("radio", { name: "Not yet" })).toBeChecked();
    await page.reload();
    await expect(page.getByRole("radio", { name: "Not yet" })).toBeChecked();
    await page.getByRole("radio", { name: "Yes" }).check();
    const info = page.getByRole("button", { name: "What Yes and Not yet mean" });
    await info.hover();
    await expect(page.getByRole("tooltip")).toContainText("Not yet: short lessons, then easier exams.");
    await page.mouse.move(0, 0);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await say(page, "Chemistry chapter 4: covalent bonds, carbon chains, saturated compounds and functional groups.");
    await expect(page.getByRole("main")).toContainText("Chemistry: Covalent bonds");
    await say(page, "Looks good.");
    await expect(page.getByRole("radio", { name: "Yes" })).toBeChecked();
    await page.getByRole("radio", { name: /Not yet/ }).check();
    await expect(page.getByText(/First the basics: 5 \/ 10 in 2 exams/)).toBeVisible();
    await info.hover();
    if (shots) await page.screenshot({ path: "tmp/screenshots/new-track-panel/built-info.png" });
    await page.mouse.move(0, 0);
    await shot(page, "1-create", false);
    await page.getByRole("button", { name: "Create track" }).click();
    await expect(page.getByText("It starts with the basics")).toBeVisible();
    await page.getByRole("link", { name: /Open .* tracks/ }).click();
    await expect(page.getByText("First track created. Scout will see its first lessons")).toBeVisible();
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole("article")).toContainText("Lessons are ready", { timeout: 1000 });
    }).toPass({ timeout: 40_000 });
    await shot(page, "2-parent-track");
    await signOut(page, parent.name);

    // The learner's card offers the lessons, not the exam.
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await expect(page.getByRole("link", { name: /Start exam/ })).toHaveCount(0);
    await shot(page, "3-today", false);
    await page.getByRole("link", { name: "Learn part 1: Chemistry: Covalent bonds" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "The main idea of Covalent bonds." })).toBeVisible();
    await shot(page, "4-lesson");
    await page.getByRole("button", { name: "Next: two quick checks" }).click();
    const next = page.getByRole("button", { name: "Next: Carbon chains" });
    await expect(next).toBeDisabled();
    // A miss explains it more simply and asks once more.
    await page.getByRole("button", { name: "B Wrong A 1" }).click();
    await expect(page.getByText("Put another way")).toBeVisible();
    await shot(page, "5-miss");
    await page.getByRole("button", { name: "A Right 1" }).last().click();
    await page.getByRole("button", { name: "A Right 2" }).click();
    await next.click();
    await page.getByRole("button", { name: "Next: two quick checks" }).click();
    // Leaving and coming back picks up at the topic not done.
    await page.goto("/today");
    await page.getByRole("link", { name: /Continue learning/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "The main idea of Carbon chains." })).toBeVisible();
    await page.getByRole("button", { name: "Next: two quick checks" }).click();
    await page.getByRole("button", { name: "A Right 1" }).click();
    await page.getByRole("button", { name: "A Right 2" }).click();
    await page.getByRole("button", { name: "Finish this part" }).click();
    await expect(page.getByRole("heading", { name: "You've learned this part." })).toBeVisible();
    await shot(page, "6-done");
    await page.getByRole("link", { name: "Start exam 1" }).click();
    await expect(page).toHaveURL(/\/exam\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("button", { name: /Submit exam|Next page/ }).first()).toBeVisible();

    await page.goto("/tracks");
    await shot(page, "7-tracks");
    await page.getByRole("button", { name: /Taught in class now/ }).click();
    await page.getByRole("button", { name: "Start normal exams" }).click();
    await expect(page.getByRole("button", { name: /Taught in class now/ })).toHaveCount(0);
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
