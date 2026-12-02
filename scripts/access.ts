/**
 * Closed beta: see who asked for access and send invitations.
 *
 *   npm run access -- list               everyone who asked, oldest first
 *   npm run access -- list --pending     only those not invited yet
 *   npm run invite -- a@x.com b@y.com    email a sign-up link to each address
 *   npm run invite -- --pending          invite everyone still waiting
 *   npm run access -- announce [--dry-run]   sign-up is open: email everyone still waiting (0.2 release)
 *   npm run ai:allowance -- a@x.com            show an account's AI allowance
 *   npm run ai:allowance -- a@x.com 25         raise it to $25 (after they buy a package)
 *   npm run ai:allowance -- a@x.com default    back to the default (rules.aiLimits.perAccountUsd)
 *   npm run ai:allowance -- list               accounts with their own limit
 *
 *   npm run access -- missing-piece <track id> "<topic name>"   check one topic for a missing piece now (owner, 2026-12-02)
 *
 * On the live server, the same commands run with: npm run live:access -- allowance a@x.com 25
 *
 * Emails go through the app's email settings in .env.local (Mailpit in development). APP_URL sets the link's address.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

// Loaded after .env.local: the database module reads its settings as soon as it is imported.
const { announceOpenSignUp, invite, listAccessRequests } = await import("@/server/access");
const { customAllowances, holderByEmail, setAllowanceLimit } = await import("@/server/allowances");
const { allowanceOf } = await import("@/server/ai/usage");
const { formatUsd } = await import("@/domain/allowance");
const { checkTopicNow } = await import("@/server/missingPieces");

const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

async function list(pendingOnly: boolean) {
  const rows = await listAccessRequests(pendingOnly ? "pending" : undefined);
  if (!rows.length) return console.log(pendingOnly ? "Nobody is waiting." : "No access requests yet.");
  for (const r of rows) {
    console.log(`${date(r.createdAt)}  ${r.status.padEnd(7)}  ${r.name} <${r.email}>${r.invitedAt ? `  invited ${date(r.invitedAt)}` : ""}`);
    if (r.note) console.log(`            ${r.note.replace(/\s+/g, " ")}`);
  }
  console.log(`\n${rows.length} request${rows.length === 1 ? "" : "s"}.`);
}

async function sendInvites(args: string[]) {
  const emails = args.includes("--pending") ? (await listAccessRequests("pending")).map((r) => r.email) : args.filter((a) => !a.startsWith("--"));
  if (!emails.length) {
    console.log(args.includes("--pending") ? "Nobody is waiting." : "Give one or more email addresses, or --pending.");
    return;
  }
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error(`Skipped "${email}": not an email address.`);
      process.exitCode = 1;
      continue;
    }
    const { link, expiresAt } = await invite(email);
    console.log(`Invited ${email} (link expires ${date(expiresAt)})\n  ${link}`);
  }
}

async function announce(dryRun: boolean) {
  const waiting = await listAccessRequests("pending");
  if (!waiting.length) return console.log("Nobody is waiting.");
  for (const r of waiting) {
    if (dryRun) console.log(`Would email ${r.name} <${r.email}>`);
    else {
      await announceOpenSignUp(r.email);
      console.log(`Emailed ${r.name} <${r.email}>`);
    }
  }
  console.log(`\n${waiting.length} ${dryRun ? "would be emailed (dry run, nothing sent)" : "emailed"}.`);
}

async function allowance(args: string[]) {
  const [email, value] = args;
  if (email === "list") {
    const rows = await customAllowances();
    if (!rows.length) return console.log("Every account has the default allowance.");
    for (const r of rows) console.log(`${formatUsd(Number(r.limit))}  ${r.email}`);
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.log("Usage: npm run ai:allowance -- <email> [<usd> | default] | list");
    process.exitCode = 1;
    return;
  }
  const show = (a: { usedUsd: number; limitUsd: number; level: string }) =>
    `${formatUsd(Math.round(a.usedUsd * 100) / 100)} of ${formatUsd(a.limitUsd)} used (${a.level.replace("_", " ")})`;
  if (value === undefined) {
    const holder = await holderByEmail(email);
    if (!holder) {
      console.error(`No parent or self-managed learner signs in with ${email}.`);
      process.exitCode = 1;
      return;
    }
    console.log(`${holder.name} <${holder.email}>: ${show(await allowanceOf(holder))}`);
    return;
  }
  const limit = value === "default" ? null : Number(value);
  if (limit !== null && !(Number.isFinite(limit) && limit >= 0 && limit <= 10_000)) {
    console.error(`"${value}" isn't an amount in USD (0 to 10000) or "default".`);
    process.exitCode = 1;
    return;
  }
  const res = await setAllowanceLimit(email, limit);
  if (!res) {
    console.error(`No parent or self-managed learner signs in with ${email}.`);
    process.exitCode = 1;
    return;
  }
  console.log(`${res.holder.name} <${res.holder.email}>: ${show(res.allowance)}`);
  if (res.resumed) console.log(`Postponed exams and flashcards started now: ${res.resumed}.`);
}

/** Checks one topic of a track for a missing piece now: the AI reads the learner's misses, and if it finds a shared mistake the lesson is written, the next exam waits and the parent is emailed. */
async function missingPiece(args: string[]) {
  const [trackId, topic] = args;
  if (!trackId || !topic) return console.log('Usage: npm run access -- missing-piece <track id> "<topic name>"');
  const res = await checkTopicNow(trackId, topic);
  if ("error" in res) {
    console.log(`Not checked: ${res.error}.`);
    process.exitCode = 1;
  } else if ("postponed" in res) console.log(`Not checked: the AI ${res.postponed === "budget" ? "budget" : "allowance"} is used up.`);
  else if (!res.checked) console.log("Not checked: fewer than two answered misses on this topic.");
  else console.log(res.found ? `Missing piece opened (${res.pieceId}). The lesson is written, the next exam waits, and the parent has been emailed.` : "No shared mistake found in these misses.");
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "list") await list(args.includes("--pending"));
  else if (command === "invite") await sendInvites(args);
  else if (command === "allowance") await allowance(args);
  else if (command === "announce") await announce(args.includes("--dry-run"));
  else if (command === "missing-piece") await missingPiece(args);
  else {
    console.log("Usage: npm run access -- list [--pending]\n       npm run invite -- <email> [<email> …] | --pending\n       npm run ai:allowance -- <email> [<usd> | default] | list");
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  // The database pool would keep the process alive.
  .finally(() => process.exit(process.exitCode ?? 0));
