import { expect, test, type Page } from "@playwright/test";
import { closeDb, createFamily, createTrackWithExam, deleteParentByEmail, finishBasics, giveDueRecall, giveLessons, giveWrongExams, lessonVisits } from "../fixtures";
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
    await expect(page.getByText(/First the basics: 5 \/ 10 on 2 days/)).toBeVisible();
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
    // One question per topic first (owner, 2027-01-02): a topic known already gets the short lesson.
    await expect(page.getByRole("heading", { level: 1, name: "What do you know already?" })).toBeVisible();
    const answer = page.getByRole("textbox", { name: /Recall/ });
    await expect(answer).toBeFocused();
    await shot(page, "4a-sort");
    await answer.fill("answer 1");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByText("You know this already")).toBeVisible();
    await page.getByRole("button", { name: "Next question" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    await expect(page.getByText("Not yet. The lesson teaches it.")).toBeVisible();
    await page.getByRole("button", { name: "Go on" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "The main idea of Covalent bonds." })).toBeVisible();
    await shot(page, "4-lesson");
    await page.getByRole("button", { name: "Show the full lesson" }).click();
    await expect(page.getByText("here is the short version")).toHaveCount(0);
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
    // From memory: a miss shows the answer and comes back until it is right twice; then the exam opens.
    await expect(page.getByRole("heading", { level: 1, name: "Now from memory" })).toBeVisible();
    await expect(page.getByText("4 to go")).toBeVisible();
    await page.getByRole("button", { name: "I don't know" }).click();
    await expect(page.getByText("It comes back in a little while.")).toBeVisible();
    await shot(page, "5a-recall-miss");
    await page.getByRole("button", { name: "Next question" }).click();
    for (let i = 0, last = false; !last; i++) {
      expect(i).toBeLessThan(12);
      const n = /Recall (\d)/.exec((await page.locator("label[for=recall]").innerText()))![1];
      await answer.fill(`answer ${n}`);
      await answer.press("Enter");
      const go = page.getByRole("button", { name: /^(Next question|Go on)$/ });
      last = (await go.innerText()) === "Go on";
      await go.click();
    }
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

    // Pressed by mistake: the way back is still there, more than once (owner, 2026-12-31).
    for (let i = 0; i < 2; i++) {
      await page.getByRole("button", { name: /Teach me this first/ }).click();
      await page.getByRole("button", { name: "Back to the basics" }).click();
      await expect(page.getByRole("button", { name: /Teach me this first/ })).toHaveCount(0);
      await page.getByRole("button", { name: /Taught in class now/ }).click();
      await page.getByRole("button", { name: "Start normal exams" }).click();
      await expect(page.getByRole("button", { name: /Teach me this first/ })).toBeVisible();
    }
  } finally {
    await deleteParentByEmail(parent.email);
  }
});

// "Teach me this first" picks by progress (owner, 2026-12-31): after 3 exams, the weakest topics.
test("a track with progress: the panel names the weakest topics, and a round on them starts and stops", async ({ page }) => {
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Maths: Linear equations", topicNames: ["Cross multiplication", "Solution sets", "Solving inequalities", "Word problems"] });
    await giveWrongExams(trackId, 3);
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await page.goto("/tracks");
    await page.getByRole("button", { name: /Teach me this first/ }).click();
    const panel = page.getByRole("group", { name: "Teach me this first" });
    await expect(panel.getByRole("listitem")).toHaveText(["Cross multiplication", "Solution sets", "Solving inequalities"]);
    await expect(panel).toContainText("1 more weak topic can follow");
    await expect(panel.getByRole("button", { name: "Teach the whole chapter instead" })).toBeVisible();
    await shot(page, "20-weak-panel");
    await panel.getByRole("button", { name: "Teach these 3 topics" }).click();
    await expect(page.getByText("Working on the weakest topics.")).toBeVisible();
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole("link", { name: "Start the lessons: Maths: Linear equations" })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 40_000 });
    await shot(page, "21-weak-card");
    await page.goto("/today");
    await expect(page.getByText("Weak topics", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Start the lessons/ }).first().click();
    await expect(page.getByText("Maths: Linear equations · Your weak topics")).toBeVisible();
    await shot(page, "22-weak-lesson");
    await page.goto("/tracks");
    await page.getByRole("button", { name: /Back to normal exams/ }).click();
    await page.getByRole("button", { name: "Start normal exams" }).click();
    await page.getByRole("button", { name: /Teach me this first/ }).click();
    await expect(page.getByText("from where they stopped")).toBeVisible();
  } finally {
    await deleteParentByEmail(parent.email);
  }
});

// The basics done (owner, 2027-01-01): "Start normal exams" is on Today and on the track; lesson time shows on Today.
test("once the basics are done, normal exams start from Today, and the time on lessons shows", async ({ page }) => {
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Chemistry: Carbon", topicNames: ["Diamond", "Graphite"] });
    const q = (question: string) => ({ question, options: ["Yes", "No", "Maybe", "Never"], answer: 0, why: ["a", "b", "c", "d"] });
    const check = (n: number) => ({ about: "Idea", first: q(`Q${n}?`), retry: q(`R${n}?`) });
    const lesson = { idea: "Carbon has forms.", explain: ["One.", "Two."], example: "A pencil.", remember: ["a", "b", "c"], simpler: "Same atoms.", checks: [check(1), check(2)] };
    await giveLessons(trackId, [{ lesson }, { lesson }]);
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);

    // A visit is kept as the lessons are read.
    await page.goto(`/learn/${trackId}`);
    await expect.poll(() => lessonVisits(trackId)).toHaveLength(1);
    await page.getByRole("button", { name: "Next: two quick checks" }).click();
    await expect.poll(async () => (await lessonVisits(trackId))[0]!.ms).toBeGreaterThan(0);

    await page.goto("/today");
    await finishBasics(trackId, 25);
    await page.goto("/tracks");
    await expect(page.getByRole("button", { name: "Start normal exams: Chemistry: Carbon" })).toBeVisible();
    await shot(page, "30-basics-track");
    await page.goto("/today");
    await expect(page.getByText(/25 min learning today/)).toBeVisible();
    await expect(page.getByText("Basics done", { exact: true })).toBeVisible();
    await shot(page, "31-basics-today", false);
    await page.getByRole("button", { name: "Start normal exams: Chemistry: Carbon" }).click();
    await expect(page.getByRole("button", { name: /Start normal exams/ })).toHaveCount(0);
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole("link", { name: /Start exam/ }).first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 40_000 });
  } finally {
    await deleteParentByEmail(parent.email);
  }
});

// Lessons for Hindi (owner, 2026-12-30): taught in English, with the Hindi marked as Hindi for screen readers.
test("a Hindi lesson: the picture's words are drawn, and Hindi options are marked as Hindi", async ({ page }) => {
  const { parent, student, studentId } = await createFamily();
  const q = (question: string, options: string[], answer: number) => ({ question, options, answer, why: options.map(() => "रोटी is feminine, so the verb is खाई.") });
  const checks = [
    { about: "Verb with ने", first: q("राम ने रोटी ___।", ["खाया", "खाई", "खाए", "खाता"], 1), retry: q("सीता ने आम ___।", ["खाया", "खाई", "खाती", "खाते"], 0) },
    { about: "Which word it follows", first: q("In राम ने रोटी खाई, which word does खाई match?", ["राम", "ने", "रोटी", "None of them"], 2), retry: q("In सीमा जाती है, which word does जाती match?", ["सीमा", "है", "ने", "None of them"], 0) },
  ];
  const lesson = {
    idea: "With ने, the verb matches the object; without ने, it matches the doer.",
    explain: ["Look at two sentences: राम ने रोटी खाई (Ram ate a roti) and राम ने आम खाया (Ram ate a mango). The doer is the same, but the verb changed.", "रोटी is feminine, so the verb is खाई. आम is masculine, so the verb is खाया."],
    example: "मैंने किताब पढ़ी। (I read a book.) किताब is feminine, so the verb is पढ़ी.",
    remember: ["With ने, the verb matches the कर्म (object).", "Without ने, it matches the कर्ता (doer).", "Look for ने first."],
    simpler: "ने turns the verb away from the person and towards the thing.",
    checks,
  };
  const word = (x: number, s: string) => ({ t: "text", at: [x, 90], s, size: 18 });
  const scene = { size: [400, 150], alt: "An arrow from खाई to रोटी", steps: [{ caption: "रोटी is feminine, so the verb is खाई.", add: [word(70, "राम"), word(140, "ने"), word(220, "रोटी"), word(310, "खाई"), { t: "seg", a: [310, 65], b: [220, 65], color: "right", arrow: "end" }] }] };
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Hindi: Vyakaran", topicNames: ["ने और क्रिया का मेल"] });
    await giveLessons(trackId, [{ lesson, scene }]);
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await page.goto(`/learn/${trackId}`);
    await expect(page.getByText("ने और क्रिया का मेल")).toHaveAttribute("lang", "hi");
    await expect(page.getByRole("img", { name: "An arrow from खाई to रोटी" }).getByText("रोटी")).toBeVisible();
    await shot(page, "10-hindi-lesson");
    await page.getByRole("button", { name: "Next: two quick checks" }).click();
    await expect(page.getByText("खाई", { exact: true }).first()).toHaveAttribute("lang", "hi");
    // A question or option with English in it is read as English.
    await expect(page.getByText("None of them")).not.toHaveAttribute("lang", /./);
    await page.getByRole("button", { name: "B खाई" }).click();
    await page.getByRole("button", { name: "C रोटी" }).click();
    await shot(page, "11-hindi-checks");
    await expect(page.getByRole("button", { name: "Finish this part" })).toBeEnabled();
  } finally {
    await deleteParentByEmail(parent.email);
  }
});

// What was missed in the lessons comes back on a later day (owner, 2027-01-02).
test("a miss from an earlier day is offered on Today and goes once it is right", async ({ page }) => {
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Chemistry: Carbon", topicNames: ["Diamond", "Graphite"] });
    const q = (question: string) => ({ question, options: ["Yes", "No", "Maybe", "Never"], answer: 0, why: ["a", "b", "c", "d"] });
    const check = (n: number) => ({ about: "Idea", first: q(`Q${n}?`), retry: q(`R${n}?`) });
    const lesson = { idea: "Carbon has forms.", explain: ["One.", "Two."], example: "A pencil.", remember: ["a", "b", "c"], simpler: "Same atoms.", checks: [check(1), check(2)] };
    await giveLessons(trackId, [{ lesson }, { lesson }]);
    await finishBasics(trackId, 5);
    await giveDueRecall(trackId, { question: "Which form of carbon is hardest?", answer: "diamond" });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await expect(page.getByText("1 question you missed before, in Chemistry: Carbon")).toBeVisible();
    await shot(page, "40-comes-back", false);
    await page.getByRole("link", { name: "Answer them: Chemistry: Carbon" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "First, what you missed before" })).toBeVisible();
    await page.getByRole("textbox", { name: "Which form of carbon is hardest?" }).fill("Diamond");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await shot(page, "41-comes-back-right");
    await page.getByRole("button", { name: "Go on" }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByText("you missed before")).toHaveCount(0);
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
