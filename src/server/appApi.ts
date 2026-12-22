import "server-only";
import { POLICIES_VERSION } from "@/config/legal";
import { rules } from "@/config/rules";
import type { ApiError, CodeSent, Me } from "@/domain/appApi";
import { maskEmail } from "@/domain/codes";
import { ageOn, normalizeEmail, parseDateOfBirth, parseIdentifier, validateEmail, validateName } from "@/domain/identity";
import { can } from "@/domain/permissions";
import { todayIn } from "@/domain/tracks";
import { codeMessage, sendLimitMessage } from "@/lib/codeMessages";
import { codeOwnerOf, deleteOwnAccount, findAccount, markLearnerEmailVerified, ownAccount, upsertUnverifiedLearner } from "./auth/accounts";
import { issueCode, verifyCode, type CodeOwner } from "./auth/codes";
import { randomToken } from "./auth/crypto";
import { actorOf } from "./auth/current";
import { hashPassword } from "./auth/passwords";
import { readPending, signPending, type PendingKind } from "./auth/pending";
import { createSession, revokeSession, validateSession, type CurrentUser } from "./auth/sessions";
import { classesWithChapters } from "./catalogue";
import { answerCard, cardSession, chapterPage, getPaper, homeFor, profileOf, resetBoard, resultOf, saveAnswers, saveProfile, startExam, subjectPage, submitExam } from "./chapters";
import { learnerConsent, requestConsent } from "./consent";
import { hit, RATE_LIMITED, type RateLimitName } from "./rateLimit";

/**
 * The mobile app's API (/api/app/v1). Signing in takes an email (or a child's username) and the 6-digit code sent to
 * whoever controls the account, every time (rules §1); there is no password in the app. The session token is the same
 * kind the website keeps in its cookie, sent here as "Authorization: Bearer". What a learner may do is decided by the
 * one permission policy (`can`).
 */
export type AppRequest = { method: string; path: string[]; body: Record<string, unknown>; token: string | null; ip: string | null; userAgent: string | null };
export type AppResponse = { status: number; body: unknown };

const ok = (body: unknown = { ok: true }): AppResponse => ({ status: 200, body });
const fail = (status: number, error: string, more: Omit<ApiError, "error"> = {}): AppResponse => ({ status, body: { error, ...more } satisfies ApiError });
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const notFound = () => fail(404, "We couldn't find that.", { code: "not_found" });

export async function handleApp(req: AppRequest): Promise<AppResponse> {
  const [area, id, action] = req.path;
  if (area === "auth") return auth(req, id ?? "");

  const user = req.token ? await validateSession(req.token) : null;
  if (!user || user.role !== "student") return fail(401, "Please sign in again.", { code: "signed_out" });
  const consent = await learnerConsent(user.student);
  const actor = actorOf(user, consent);
  const { student } = user;
  const route = `${req.method} ${area ?? ""}${id ? (action ? `/:id/${action}` : "/:id") : ""}`;

  // The learner's own account and progress.
  if (area === "me") {
    switch (`${req.method} ${id ?? ""}`) {
      case "GET ":
        return ok(await meOf(user, consent));
      case "DELETE ": {
        const account = await ownAccount(actor);
        return account && (await deleteOwnAccount(actor, account)) ? ok() : fail(403, "Your parent controls this account. They can delete it on owlrnd.com.");
      }
      case "PUT profile": {
        const classLevel = Number(req.body.classLevel);
        if (req.body.board !== "cbse" || !classesWithChapters("cbse").includes(classLevel)) return fail(400, "That class isn't ready yet.");
        await saveProfile(student.id, "cbse", classLevel);
        return ok(await meOf(user, consent));
      }
      case "POST reset":
        if (!can(actor, "practise", student)) return paused();
        if (req.body.board !== "cbse") return notFound();
        await resetBoard(student.id, "cbse");
        return ok();
      case "POST consent": {
        if (consent.state !== "pending" && consent.state !== "overdue") return fail(400, "No parent's agreement is needed.");
        if (!(await hit("codeSend", req.ip))) return fail(429, RATE_LIMITED);
        const res = await requestConsent(student, { parentName: str(req.body.parentName), parentEmail: str(req.body.parentEmail) }, consent.latest ? "email_changed" : "requested");
        return res.ok ? ok(await meOf(user, await learnerConsent(student))) : fail(400, "Check the details below.", { fields: res.fieldErrors });
      }
    }
    return notFound();
  }

  const profile = await profileOf(student.id);
  const found = (body: unknown) => (body ? ok(body) : notFound());
  // Seeing progress is always allowed; taking exams and cards stops while a parent's consent blocks practice (M10).
  switch (route) {
    case "GET home":
      return ok({ me: await meOf(user, consent), ...(await homeFor(student, profile)) });
    case "GET subjects/:id":
      return found(profile && (await subjectPage(student.id, profile, id!)));
    case "GET chapters/:id":
      return found(await chapterPage(student.id, id!));
    case "GET exams/:id/result":
      return found(await resultOf(student.id, id!));
  }
  if (!can(actor, "practise", student)) return paused();
  switch (route) {
    case "POST chapters/:id/exams":
      return found(await startExam(student.id, id!));
    case "GET exams/:id":
      return found(await getPaper(student.id, id!));
    case "PUT exams/:id/answers":
      return (await saveAnswers(student.id, id!, req.body.answers)) ? ok() : fail(409, "This exam has been handed in.");
    case "POST exams/:id/submit":
      return found(await submitExam(student.id, id!, req.body.answers));
    case "GET chapters/:id/cards":
      return found(await cardSession(student.id, id!));
    case "POST chapters/:id/cards": {
      const result = req.body.result;
      if (result !== "got_it" && result !== "not_yet") return fail(400, "Unknown answer.");
      return (await answerCard(student.id, id!, str(req.body.cardId), result)) ? ok() : notFound();
    }
  }
  return notFound();
}

const paused = () => fail(403, "Practice is paused until your parent agrees. You can send them a new link from Profile.", { code: "practice_paused" });

async function meOf(user: Extract<CurrentUser, { role: "student" }>, consent: Awaited<ReturnType<typeof learnerConsent>>): Promise<Me> {
  const { student } = user;
  const profile = await profileOf(student.id);
  return {
    name: student.name,
    email: student.email,
    selfManaged: student.type === "self_managed",
    board: profile?.board ?? null,
    classLevel: profile?.classLevel ?? null,
    classes: classesWithChapters("cbse"),
    consent: { state: consent.state, asked: !!consent.latest, parentEmail: consent.latest ? maskEmail(consent.latest.parentEmail) : null, answeredAt: consent.latest?.answeredAt?.toISOString() ?? null },
  };
}

// ── Signing up and in ───────────────────────────────────────────────────────

async function auth(req: AppRequest, action: string): Promise<AppResponse> {
  if (req.method !== "POST") return notFound();
  const limit = async (...names: RateLimitName[]) => (await Promise.all(names.map((n) => hit(n, req.ip)))).every(Boolean);

  switch (action) {
    case "start": {
      const identifier = parseIdentifier(str(req.body.identifier));
      if (!identifier) return fail(400, "Enter your email.");
      if (identifier.kind === "email") {
        const bad = validateEmail(identifier.value);
        if (bad) return fail(400, bad);
      }
      if (!(await limit("signIn", "codeSend"))) return fail(429, RATE_LIMITED);
      const account = await findAccount(identifier);
      if (!account) return identifier.kind === "email" ? fail(404, "New here? Tell us a little about you.", { code: "new_email" }) : fail(404, "We couldn't find that username.");
      if (account.kind === "parent") return fail(400, "That email belongs to a parent account. To practise here, sign in with your child's username.");
      const unverified = account.student.type === "self_managed" && !account.student.emailVerifiedAt;
      return sendCode({ ...codeOwnerOf(account), purpose: unverified ? "verify_email" : "sign_in" });
    }
    case "sign-up": {
      if (!(await limit("signUp", "codeSend"))) return fail(429, RATE_LIMITED);
      if (rules.access.inviteOnly) return fail(403, "Sign-up is by invitation at the moment. Ask for access on owlrnd.com.");
      const name = str(req.body.name).trim();
      const email = normalizeEmail(str(req.body.email));
      const timeZone = validTimeZone(str(req.body.timeZone));
      const birth = parseDateOfBirth({ day: str(req.body.day), month: str(req.body.month), year: str(req.body.year) }, todayIn(timeZone), { min: 0, max: rules.accounts.ages.learner.max });
      const fields: Record<string, string> = {};
      const nameError = validateName(name);
      const emailError = validateEmail(email);
      if (nameError) fields.name = nameError;
      if (emailError) fields.email = emailError;
      if (!birth.ok) fields.dob = birth.error;
      if (req.body.agree !== true) fields.agree = "Please agree to the terms and privacy policy to create your account.";
      if (Object.keys(fields).length || !birth.ok) return fail(400, "Check the details below.", { fields });
      const age = ageOn(birth.iso, todayIn(timeZone));
      if (age < rules.accounts.ages.learner.min || (age < rules.accounts.ages.adult && !rules.accounts.ages.under18SelfSignUp))
        return fail(403, "A parent needs to set up your account. Ask them to add you on owlrnd.com, then sign in here with the username they choose.", { code: "too_young" });
      // The account needs a password for the website; nobody knows this one, so "Forgot password" there sets a real one.
      const passwordHash = await hashPassword(randomToken());
      const res = await upsertUnverifiedLearner({ name, email, passwordHash, timeZone, dateOfBirth: birth.iso, consentedAt: new Date(), consentVersion: POLICIES_VERSION }, null);
      if (!res.ok) return fail(400, "Check the details below.", { fields: { email: "An account with this email already exists. Go back and sign in." } });
      return sendCode({ parentId: null, studentId: res.studentId, purpose: "verify_email" });
    }
    case "resend":
    case "verify": {
      if (!(await limit(action === "verify" ? "codeEntry" : "codeSend"))) return fail(429, RATE_LIMITED);
      const step = str(req.body.step);
      const pending = readPending(step, "sign_in") ?? readPending(step, "verify_email");
      if (!pending?.studentId) return fail(400, "That took a little long. Enter your email again.", { code: "signed_out" });
      const owner: CodeOwner = { parentId: pending.parentId, studentId: pending.studentId, purpose: pending.kind as "sign_in" | "verify_email" };
      if (action === "resend") return sendCode(owner);
      const res = await verifyCode(owner, str(req.body.code));
      if (res.result !== "ok") return fail(400, codeMessage(res)?.error ?? "That code is not right.");
      if (owner.purpose === "verify_email") await markLearnerEmailVerified(pending.studentId);
      return ok({ token: await createSession({ studentId: pending.studentId }, req.userAgent) });
    }
    case "sign-out":
      if (req.token) await revokeSession(req.token);
      return ok();
  }
  return notFound();
}

async function sendCode(owner: CodeOwner): Promise<AppResponse> {
  const sent = await issueCode(owner);
  const step = signPending({ kind: owner.purpose as PendingKind, parentId: owner.parentId, studentId: owner.studentId });
  return ok({ step, sentTo: sent.sent ? maskEmail(sent.sentTo) : "", toParent: !!owner.parentId, ...(sent.sent ? {} : { notice: sendLimitMessage }) } satisfies CodeSent);
}

function validTimeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz || "UTC" });
    return tz || "UTC";
  } catch {
    return "UTC";
  }
}
