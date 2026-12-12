import { rules } from "@/config/rules";

/**
 * Sign-up bot check (owner, 2026-12-12): a hidden "website" field people never see or fill in, and the time the page
 * was opened (set by the server). A filled-in hidden field, or a form sent faster than a person could, is a bot.
 */
export function looksLikeBot(fields: { website: string; openedAt: string }, now = Date.now(), minSeconds = signUpMinSeconds()): boolean {
  if (fields.website.trim()) return true;
  const opened = Number(fields.openedAt);
  if (!Number.isFinite(opened) || opened <= 0) return true;
  return now - opened < minSeconds * 1000;
}

/** OWLRND_SIGNUP_FILL_TIME=off turns the fill-time part off for the browser tests, which fill forms in under a second. */
function signUpMinSeconds() {
  return process.env.OWLRND_SIGNUP_FILL_TIME === "off" ? 0 : rules.access.signUpMinSeconds;
}
