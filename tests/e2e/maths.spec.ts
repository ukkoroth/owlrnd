import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/maths" : null;

// Maths typeset like an exam sheet (owner, 2026-12-02): stored as plain "x^2", shown with KaTeX, and the paper
// still never scrolls.
const paper: FixtureQuestion[] = [
  { type: "multiple_choice", prompt: "What is the HCF of 12x^2y^3z, 20x^3y^2 and 28x^4y?", options: ["4x^2y", "4x^4y^3z", "240x^4y^3z", "2xy"], correct: 0 },
  { type: "multiple_choice", prompt: "Which of these is equal to 49m^2 - 28mn + 4n^2?", options: ["(7m - 2n)^2", "(7m + 2n)^2", "(7m - 2n)(7m + 2n)", "(49m - 4n)^2"], correct: 0 },
  { type: "multiple_choice", prompt: "Factorise completely: 81x^4 - 16y^4", options: ["(9x^2 + 4y^2)(3x + 2y)(3x - 2y)", "(9x^2 + 4y^2)(9x^2 - 4y^2)", "(3x + 2y)^2(3x - 2y)^2", "(9x + 4y)(9x - 4y)"], correct: 0 },
  { type: "multiple_choice", prompt: "Using factorisation, (x^2 - 7x + 10) ÷ (x - 5) equals:", options: ["x - 2", "x + 2", "x - 5", "x^2 - 2"], correct: 0 },
  { type: "multiple_choice", prompt: "For which value of k is 4a^2 + ka + 9 exactly equal to (2a + 3)^2?", options: ["12", "6", "5", "36"], correct: 0 },
  { type: "multiple_choice", prompt: "Which pair multiplies to give exactly 12m^2n?", options: ["3m and 4mn", "6m and 2n", "12m and mn^2", "4m^2 and 3n^2"], correct: 0 },
  { type: "short", prompt: "Factorise by grouping: pq + 5q - 2p - 10", expected: "(p + 5)(q - 2)" },
  { type: "short", prompt: "Factorise by splitting the middle term: 3x^2 + 7x - 20", expected: "(3x - 5)(x + 4)" },
  { type: "short", prompt: "Find the HCF of 26x^4y^3 and 39x^2y^5.", expected: "13x^2y^3" },
  { type: "short", prompt: "Using a^2 - b^2 = (a + b)(a - b), find the value of 103^2 - 97^2.", expected: "1200" },
];

/** What a reader sees: the text without KaTeX's hidden MathML copy (which keeps the LaTeX source for screen readers). */
const visibleText = (page: Page, i: number) =>
  page.locator(`[data-question="${i}"]`).evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement;
    c.querySelectorAll(".katex-mathml").forEach((m) => m.remove());
    return c.textContent ?? "";
  });

/** The paper has laid itself out for this window and the maths fonts (loaded on first use) are in. */
async function settled(page: Page) {
  await expect(page.locator("[data-paged-for]")).toHaveAttribute("data-paged-for", /\d+x\d+/);
  await page.waitForFunction(() => document.fonts.status === "loaded");
}
/** A page button, clicked once the paper is still (a re-layout can replace it mid-click on a busy machine). */
async function turn(page: Page, name: "Previous page" | "Next page") {
  await settled(page);
  // After a resize the paper re-lays out and may already show another page: click only a button that's still there.
  await expect(async () => {
    const button = page.getByRole("button", { name });
    if (await button.isVisible()) await button.click({ timeout: 2000 });
  }).toPass();
  await settled(page);
}
/** Turns to the page that shows question `i`. */
async function pageWith(page: Page, i: number) {
  await toFirstPage(page);
  while (!(await page.locator(`[data-question="${i}"]`).isVisible())) await turn(page, "Next page");
}
async function toFirstPage(page: Page) {
  await settled(page);
  while (await page.getByRole("button", { name: "Previous page" }).isVisible()) await turn(page, "Previous page");
}

async function noPageScrolls(page: Page, label: string) {
  await toFirstPage(page);
  const seen = new Set<number>();
  for (let n = 1; ; n++) {
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight), `${label}, page ${n}`).toBe(true);
    for (const i of await page.locator("[data-question]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-question"))))) seen.add(i);
    if (shots) await page.screenshot({ path: `${shots}/paper-${label}-${n}.png` });
    if (!(await page.getByRole("button", { name: "Next page" }).isVisible())) break;
    await turn(page, "Next page");
  }
  expect(seen.size).toBe(10);
}

test("a maths paper shows its expressions typeset, still fits the window, and the marked paper too", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  try {
    await createTrackWithExam(studentId, { name: "Maths: Factorisation", questions: paper, topicNames: ["HCF", "Identities"] });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    // Opened by address, not the Start link: the link asks for full screen, which can't be resized.
    await page.goto((await page.getByRole("link", { name: /Start exam 1/ }).getAttribute("href"))!);
    const q1 = page.locator('[data-question="0"]');
    await expect(q1.locator(".katex").first()).toBeVisible();
    expect(await visibleText(page, 0)).not.toContain("^"); // no raw carets on the paper
    await expect(q1.locator(".katex-mathml").first()).toContainText("x"); // MathML for screen readers

    for (const size of [{ width: 1280, height: 800 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await noPageScrolls(page, `${size.width}`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await noPageScrolls(page, "1280-again");

    // Typed maths reads back beside the box, on one line (the page doesn't grow).
    await pageWith(page, 6);
    await page.locator('[data-question="6"] input').fill("(p + 5)(q - 2)");
    await pageWith(page, 8);
    await page.locator('[data-question="8"] input').fill("13x^2y^3");
    await expect(page.locator('[data-question="8"] [data-math-preview] .katex')).toBeVisible();
    // One line, never taller: the preview's line was already there before typing.
    expect(await page.locator('[data-question="8"] [data-math-preview]').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/typed-preview.png` });

    // Answer the rest and hand it in; the marked paper is typeset as well.
    await toFirstPage(page);
    for (;;) {
      for (const i of await page.locator("[data-question]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-question"))))) {
        if (i < 6) {
          const q = page.locator(`[data-question="${i}"]`);
          const o = i === 1 ? 1 : 0;
          await expect(async () => {
            await q.locator("label", { hasText: `Option ${"AB"[o]}:` }).click();
            await expect(q.locator("input[type=radio]").nth(o)).toBeChecked({ timeout: 1000 });
          }).toPass();
        }
        if (i === 7) await page.locator('[data-question="7"] input').fill("(3x - 5)(x + 4)");
        if (i === 9) await page.locator('[data-question="9"] input').fill("1200");
      }
      if (!(await page.getByRole("button", { name: "Next page" }).isVisible())) break;
      await turn(page, "Next page");
    }
    await page.getByRole("button", { name: "Submit exam" }).click();
    await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
    await page.getByRole("link", { name: "See marked paper" }).click();
    await expect(page).toHaveURL(/\/marked$/);
    await expect(page.locator('[data-question="1"] .katex').first()).toBeVisible();
    expect(await visibleText(page, 1)).not.toContain("^");
    if (shots) await page.screenshot({ path: `${shots}/marked.png` });
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
