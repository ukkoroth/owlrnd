import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/humanities" : null;
test.use({ deviceScaleFactor: shots ? 2 : 1 });

// Humanities marking (owner, 2026-12-15): the idea, not the textbook's words; a mark per part; and a note in amber with
// how the textbook puts it when marks were given for other words.
const paper: FixtureQuestion[] = [
  {
    type: "multiple_choice",
    prompt: "Months after floods hit district D, workers rebuild bridges and schools. Which phase of disaster management is this?",
    options: ["Response and relief", "Rehabilitation and reconstruction", "Mitigation", "Preparedness"],
    correct: 1,
  },
  {
    type: "short",
    prompt: "According to the chapter, which three supplies should a family pack in waterproof bags to be ready for floods?",
    expected: "Food, freshwater and clothes.",
    explanation: "The chapter's flood kit: food, freshwater and clothes in waterproof bags.",
    points: [
      { text: "Food", topic: 0 },
      { text: "Freshwater", topic: 0 },
      { text: "Clothes", topic: 0 },
    ],
  },
  {
    type: "short",
    prompt: "During a chemical disaster, which kind of food and water should people not eat or drink?",
    expected: "Uncovered food and water.",
    explanation: "Uncovered food and water can take in the chemicals.",
  },
  { type: "short", prompt: "Who heads the disaster management committee at the village level?", expected: "The sarpanch", explanation: "The village committee is led by the sarpanch." },
];
const answers = ["", "food, freshwater and chargers", "in other words contaminated food and water", "home minister"];

const at = async (page: Page, i: number) => {
  await expect(page.locator("[data-paged-for]")).toHaveAttribute("data-paged-for", /\d+x\d+/);
  const q = page.locator(`[data-question="${i}"]`);
  while (!(await q.isVisible())) await page.getByRole("button", { name: "Next page" }).click();
  return q;
};

test("a geography paper: a mark per part, shown as [3 marks], and the textbook's words in amber", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  try {
    await createTrackWithExam(studentId, { name: "Geography: Disasters", questions: paper, topicNames: ["Floods", "Chemical disasters"] });
    if (shots) await page.setViewportSize({ width: 1280, height: 860 });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await page.getByRole("link", { name: /Start exam 1/ }).click();

    // The paper says how many marks the three-part answer is worth.
    await expect(await at(page, 1)).toContainText("[3 marks]");
    await expect(await at(page, 2)).not.toContainText("marks]");
    for (const [i, a] of answers.entries()) {
      const q = await at(page, i);
      if (i === 0) await q.getByText("Rehabilitation and reconstruction").click();
      else await q.getByRole("textbox").fill(a);
    }
    if (shots) await page.screenshot({ path: `${shots}/paper.png` });
    await page.getByRole("button", { name: "Submit exam" }).click();
    await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
    // 1 + 2 of 3 + 1 + 0 = 4 of 6 marks: 7 / 10.
    await expect(page.getByText("7 / 10")).toBeVisible();

    await page.getByRole("link", { name: "See marked paper" }).click();
    await expect(page).toHaveURL(/\/marked$/);
    const parts = await at(page, 1);
    await expect(parts).toContainText("Partly correct.");
    await expect(parts).toContainText("Partly correct · 2 of 3 marks");
    const list = parts.getByRole("list", { name: "Parts" });
    await expect(list.getByRole("listitem")).toHaveText(["✓Given: Food", "✓Given: Freshwater", "✗Missed: Clothes"]);

    const other = await at(page, 2);
    await expect(other).toContainText("Correct.");
    await expect(other).toContainText("As per the textbook");
    await expect(other).toContainText("Uncovered food and water. Write it this way in your exam.");
    await expect(page.getByText("As per the textbook", { exact: true }).last()).toBeVisible(); // the legend
    await expect(await at(page, 3)).not.toContainText("As per the textbook");
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/marked.png` });
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
