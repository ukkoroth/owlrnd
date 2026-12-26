import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail, type FixtureQuestion } from "../fixtures";
import { signInFully } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/hindi" : null;
test.use({ deviceScaleFactor: shots ? 2 : 1 });

// Second languages (owner, 2026-12-26): a Hindi paper in Devanagari, with no spelling help from the browser, a mark per
// part, and the correct form of a slip that cost nothing.
const paper: FixtureQuestion[] = [
  { type: "multiple_choice", prompt: "रिक्त स्थान भरिए: सीमा ने मीठी रोटी ______।", options: ["खाया", "खाई", "खाए", "खाना"], correct: 1, explanation: "रोटी is feminine, so the verb is खाई." },
  { type: "short", prompt: "‘पानी’ के दो पर्यायवाची शब्द लिखिए।", expected: "जल, नीर", explanation: "जल and नीर both mean water.", points: [{ text: "जल", topic: 0 }, { text: "नीर", topic: 0 }] },
  { type: "short", prompt: "किसान खेत में सुबह से शाम तक काम करता था, इसलिए उसकी फ़सल अच्छी हुई। उसकी सफलता का कारण अपने शब्दों में लिखिए।", expected: "मेहनत", explanation: "He worked from morning to evening, so the reason is hard work." },
  { type: "short", prompt: "शुद्ध वर्तनी लिखिए: ‘आशिर्वाद’।", expected: "आशीर्वाद", explanation: "The second letter takes the long matra: शी." },
];
const answers = ["", "जल और आग", "मेहनत slip", "आर्शीवाद"];

const at = async (page: Page, i: number) => {
  await expect(page.locator("[data-paged-for]")).toHaveAttribute("data-paged-for", /\d+x\d+/);
  const q = page.locator(`[data-question="${i}"]`);
  while (!(await q.isVisible())) await page.getByRole("button", { name: "Next page" }).click();
  return q;
};

test("a Hindi paper: Devanagari, no spell check, a mark per part and the correct form", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  try {
    await createTrackWithExam(studentId, { name: "Hindi: Vyakaran", questions: paper, topicNames: ["पर्यायवाची", "वर्तनी"] });
    if (shots) await page.setViewportSize({ width: 1280, height: 860 });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await page.getByRole("link", { name: /Start exam 1/ }).click();
    for (const [i, a] of answers.entries()) {
      const q = await at(page, i);
      if (i === 0) {
        await q.getByText("खाई").click();
        continue;
      }
      const box = q.getByRole("textbox");
      await expect(box).toHaveAttribute("lang", "hi");
      await expect(box).toHaveAttribute("spellcheck", "false");
      await expect(box).toHaveAttribute("placeholder", "In Hindi, or in English letters");
      await box.fill(a);
    }
    // The page's own Devanagari font is there, whatever the computer has.
    expect(await page.evaluate(() => [...document.fonts].some((f) => /Devanagari/.test(f.family) && f.status === "loaded"))).toBe(true);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/paper.png` });
    await page.getByRole("button", { name: "Submit exam" }).click();
    await expect(page).toHaveURL(/\/result$/, { timeout: 20_000 });
    await expect(page.getByText("6 / 10")).toBeVisible(); // 1 + 1 of 2 + 1 + 0 = 3 of 5
    await page.getByRole("link", { name: "See marked paper" }).click();
    await expect(await at(page, 1)).toContainText("1 of 2 marks");
    const slip = await at(page, 2);
    await expect(slip).toContainText("Correct.");
    await expect(slip).toContainText("Correct form");
    await expect(page.getByText("As per the textbook")).toHaveCount(0);
    await expect(await at(page, 3)).toContainText("Wrong.");
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/marked.png` });
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
