import { expect, test, type Page } from "@playwright/test";
import { addMarkedExam, closeDb, createFamily, createTrackWithExam, deleteParentByEmail, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/checkpoint" : null;
test.use({ deviceScaleFactor: shots ? 2 : 1 });

// Checkpoints (owner, 2026-12-12): now and then a paper ends with two written answers, typed, on photos, or both.
const paper: FixtureQuestion[] = [
  { type: "multiple_choice", prompt: "Which of these is a factor of x^4 - 81?", options: ["x + 3", "x - 9", "x^2 - 3", "x^2 + 3"], correct: 0 },
  { type: "multiple_choice", prompt: "18a^2b - 24ab^2 factorises as:", options: ["6ab(3a - 4b)", "6a(3ab - 4b^2)", "3ab(6a - 8b)", "6ab(3a - 4b^2)"], correct: 0 },
  { type: "multiple_choice", prompt: "Which pair is in direct variation?", options: ["Pencils and their cost", "Speed and time for a fixed distance", "Workers and days for one job", "Pipes and time to fill a tank"], correct: 0 },
  { type: "short", prompt: "Factorise: 2y^2 - 20y + 50", expected: "2(y - 5)^2" },
  { type: "short", prompt: "Evaluate 54^2 - 46^2 using an identity.", expected: "800" },
  { type: "short", prompt: "x varies inversely as y, and x = 12 when y = 5. Find x when y = 15.", expected: "4" },
  {
    type: "long",
    prompt: "Factorise completely: (x^2 + x)^2 - 8(x^2 + x) + 12. Then use your answer to find the value of the expression when x = 2. Show your working.",
    expected: "Let u = x^2 + x: u^2 - 8u + 12 = (u - 6)(u - 2) = (x + 3)(x - 2)(x + 2)(x - 1). At x = 2 the factor (x - 2) is 0, so the value is 0.",
    explanation: "Substitution, then the difference of factors.",
    points: [
      { text: "Treats x^2 + x as one letter and gets (u - 6)(u - 2)", topic: 0 },
      { text: "Factorises fully: (x + 3)(x - 2)(x + 2)(x - 1)", topic: 0 },
      { text: "Uses the factor (x - 2) to get 0 at x = 2", topic: 1 },
    ],
  },
  {
    type: "long",
    prompt: "Pipes A and B fill a tank in 10 and 15 minutes. Pipe C empties it in 12 minutes. All three are opened together. How long does the tank take to fill? Show your working.",
    expected: "Per minute: 1/10 + 1/15 - 1/12 = (6 + 4 - 5)/60 = 1/12, so 12 minutes.",
    explanation: "Work per minute, added and subtracted.",
    points: [
      { text: "Writes each pipe's work per minute as a fraction", topic: 2 },
      { text: "Subtracts the emptying pipe: 1/12 a minute", topic: 2 },
      { text: "Turns it back into time: 12 minutes", topic: 3 },
    ],
  },
];

async function noScroll(page: Page) {
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
}

test("a checkpoint: the card says so, written answers take text and photos, and are marked point by point", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  try {
    const { trackId } = await createTrackWithExam(studentId, {
      name: "Maths: Factorisation and variation",
      questions: paper,
      topicNames: ["Substitution", "Factor theorem", "Pipes and cisterns", "Time and work"],
      examNumber: 8,
      checkpoint: true,
    });
    // Not the learner's first day: Today shows its usual cards.
    await addMarkedExam(studentId, trackId, { number: 7, startedAt: new Date(Date.now() - 86_400_000), submittedAt: new Date(Date.now() - 86_000_000), score: 8 });
    if (shots) await page.setViewportSize({ width: 1280, height: 860 });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);

    // Today: the card names the checkpoint and its written answers; no explainer.
    const card = page.locator("li", { hasText: "Maths: Factorisation and variation" }).first();
    await expect(card.getByText("Checkpoint", { exact: true })).toBeVisible();
    await expect(card.getByText("Exam 8 · checkpoint")).toBeVisible();
    await expect(card.getByText("8 questions · 2 written answers · about 25 minutes")).toBeVisible();
    await expect(page.getByText("What is a checkpoint?")).toHaveCount(0);
    const start = page.getByRole("link", { name: /Start checkpoint/ });
    await expect(start).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/today.png` });

    // The paper: Section C is the written answers. Opened by address (the link asks for full screen).
    await page.goto((await start.getAttribute("href"))!);
    await expect(page.locator("[data-paged-for]")).toHaveAttribute("data-paged-for", /\d+x\d+/);
    while (!(await page.locator('[data-question="6"]').isVisible())) await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.getByRole("heading", { name: /Section C · Written answers/ })).toBeVisible();
    const w1 = page.locator('[data-question="6"]');
    const w2 = page.locator('[data-question="7"]');
    await w1.locator("textarea").fill("Let u = x^2 + x, then u^2 - 8u + 12 = (u - 6)(u - 2) = (x + 3)(x - 2)(x + 2)(x - 1). point 1 point 2");
    await expect(w1.locator("[data-math-preview] .katex").first()).toBeVisible();
    // A photo of working for question 8: thumbnail shown, removable, the page still doesn't scroll.
    await noScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/paper-written-1.png` });
    while (!(await w2.isVisible())) await page.getByRole("button", { name: "Next page" }).click();
    await w2.locator('input[type="file"]').setInputFiles(["tests/fixtures-files/page-142.png", "tests/fixtures-files/page-143.png"]);
    await expect(w2.getByRole("img", { name: /Photo 2 of your working/ })).toBeVisible();
    await w2.getByRole("button", { name: "Remove photo 2" }).click();
    await expect(w2.getByRole("img")).toHaveCount(1);
    await noScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/paper-written.png` });

    // Answer the rest and hand it in.
    while (await page.getByRole("button", { name: "Previous page" }).isVisible()) await page.getByRole("button", { name: "Previous page" }).click();
    for (;;) {
      for (const i of await page.locator("[data-question]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-question"))))) {
        const q = page.locator(`[data-question="${i}"]`);
        if (i < 3) await q.locator("label", { hasText: "Option A:" }).click();
        if (i >= 3 && i < 6) await q.locator("input").fill(paper[i]!.expected!);
      }
      if (!(await page.getByRole("button", { name: "Next page" }).isVisible())) break;
      await page.getByRole("button", { name: "Next page" }).click();
    }
    await page.getByRole("button", { name: "Submit exam" }).click();
    await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
    await page.getByRole("link", { name: "See marked paper" }).click();
    await expect(page).toHaveURL(/\/marked$/);
    while (!(await page.locator('[data-question="6"]').isVisible())) await page.getByRole("button", { name: "Next page" }).click();

    // Marked point by point: 2 of 3 typed, 3 of 3 from the photo, with what was read from it.
    while (!(await page.locator('[data-question="6"]').isVisible())) await page.getByRole("button", { name: "Previous page" }).click();
    await expect(page.locator('[data-question="6"]').getByText("Partly correct · 2 of 3 marks")).toBeVisible();
    await expect(page.locator('[data-question="6"]').getByRole("list", { name: "Marking points" }).getByText("Factor theorem")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/marked-written-1.png` });
    while (!(await page.locator('[data-question="7"]').isVisible())) await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.locator('[data-question="7"]').getByText("Correct · 3 of 3 marks")).toBeVisible();
    await expect(page.locator('[data-question="7"]').getByText("What owlrnd read from your photo")).toBeVisible();
    await noScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/marked-written.png` });
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
