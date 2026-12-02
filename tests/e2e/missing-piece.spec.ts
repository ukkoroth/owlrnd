import { expect, test } from "@playwright/test";
import { sampleVisuals } from "../../src/content/visuals/samples";
import { closeDb, createFamily, createMissingPiece, createTrackWithExam, deleteParentByEmail } from "../fixtures";
import { signInFully, signOut } from "./helpers";

test.afterAll(closeDb);
const shots = process.env.PW_SHOTS ? "tmp/screenshots/missing-piece" : null;

// The missing piece (owner, 2026-12-02): the exam waits behind a four-step lesson; all four checks right opens it.
test("the learner works through the missing piece and only then gets the exam; the parent sees it and can open it", async ({ page }) => {
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    const { trackId, examId } = await createTrackWithExam(studentId, { name: "Physics: Light energy", topicNames: ["Spherical mirror terms"] });
    const pieceId = await createMissingPiece(studentId, trackId, { scene: sampleVisuals[0]!.scene });
    await signInFully(page, student.username, student.password, parent.email, /\/today$/);

    // The card: the violet button and the note instead of Start exam.
    await expect(page.getByText('you\'ve answered "principal axis"')).toBeVisible();
    await expect(page.getByRole("link", { name: /Start exam 1/ })).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/1-today.png` });
    await page.getByRole("link", { name: "The missing piece: Physics: Light energy" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/missing-piece/${pieceId}`));

    // Step 1: the idea and their own answers.
    await expect(page.getByRole("heading", { level: 1, name: "P to C is both a line and a length, and each has its own name." })).toBeVisible();
    await expect(page.getByRole("cell", { name: "principle axis" }).first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/2-step1.png`, fullPage: true });
    await page.getByRole("button", { name: "Next: the key idea" }).click();

    // Step 2: the key idea with the step-through picture.
    await expect(page.getByRole("img", { name: sampleVisuals[0]!.scene.alt })).toBeVisible();
    await expect(page.getByText(`Part 1 of ${sampleVisuals[0]!.scene.steps.length}`)).toBeVisible();
    await page.getByRole("button", { name: "Next step →" }).click();
    await expect(page.getByText(`Part 2 of ${sampleVisuals[0]!.scene.steps.length}`)).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/3-step2.png`, fullPage: true });
    await page.getByRole("button", { name: "Next: check it" }).click();

    // Step 3: shut until all four are right; a miss brings a new question.
    const open = page.getByRole("button", { name: "Open exam 1" });
    await expect(open).toBeDisabled();
    await page.getByRole("button", { name: "A The principal axis" }).click();
    await expect(page.getByText("✗ That's the line.")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/4-miss.png`, fullPage: true });
    await page.getByRole("button", { name: "Try a new question on this" }).click();
    await expect(page.getByText("What is the line through P and C called?")).toBeVisible();
    await page.getByRole("button", { name: "B The principal axis" }).click();
    await page.getByRole("button", { name: "C 20 cm" }).click();
    await page.getByRole("button", { name: "C the centre of curvature" }).click();
    await expect(page.getByText("3 of 4 right")).toBeVisible();
    await expect(open).toBeDisabled();
    // The exam still can't be opened by its address.
    await page.goto(`/exam/${examId}`);
    await expect(page).toHaveURL(new RegExp(`/missing-piece/${pieceId}`));
    await page.getByRole("button", { name: "Next: the key idea" }).click();
    await page.getByRole("button", { name: "Next: check it" }).click();
    await page.getByRole("button", { name: "B 25 cm" }).click();
    await expect(page.getByText("4 of 4 right")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/5-check.png`, fullPage: true });
    await open.click();

    // Step 4: the exam opens.
    await expect(page.getByRole("heading", { level: 1, name: "All four right." })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/6-open.png` });
    await page.getByRole("link", { name: "Start exam 1" }).click();
    await expect(page).toHaveURL(/\/exam\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("button", { name: /Submit exam|Next page/ }).first()).toBeVisible();
  } finally {
    await deleteParentByEmail(parent.email);
  }
});

test("the parent sees the missing piece on the track page and can open the exam without the check", async ({ page }) => {
  const { parent, student, studentId } = await createFamily({ studentName: "Scout" });
  try {
    const { trackId } = await createTrackWithExam(studentId, { name: "Physics: Light energy", topicNames: ["Spherical mirror terms"] });
    await createMissingPiece(studentId, trackId);
    await signInFully(page, parent.email, parent.password, parent.email, /\/students$/);
    await page.goto(`/students/${studentId}/tracks/${trackId}`);
    await expect(page.getByRole("heading", { name: "A missing piece in Spherical mirror terms" })).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/7-parent.png` });
    await page.getByRole("button", { name: "Open the next exam now" }).click();
    await expect(page.getByText("You opened the next exam without the check.")).toBeVisible();
    await signOut(page, parent.name);

    await signInFully(page, student.username, student.password, parent.email, /\/today$/);
    await expect(page.getByRole("link", { name: /Start exam 1/ }).first()).toBeVisible();
  } finally {
    await deleteParentByEmail(parent.email);
  }
});
