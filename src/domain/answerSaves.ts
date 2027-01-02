/**
 * Which copy of an answer is the newest (rules §5). Saves can arrive out of order: one sent before a reload may land
 * after a later one. Each save therefore says when it was typed and in which browser tab. Times are compared only
 * within one tab, since two devices' clocks can differ; across tabs the save that arrives last wins.
 */
export type AnswerEdit = { /** When it was typed, in the browser's clock (ms). */ at: number; /** The browser tab it was typed in. */ tab: string };
export type ServerCopy = { savedAt: number; editedAt: number | null; editedIn: string | null };

/** The time for a new edit: later than the last one even if the device's clock was put back. */
export function nextEditAt(now: number, last: number | undefined): number {
  return last === undefined ? now : Math.max(now, last + 1);
}

/** On opening the paper: does the copy kept in this tab replace the server's? */
export function localIsNewer(local: AnswerEdit, server: ServerCopy | undefined): boolean {
  if (!server) return true;
  if (server.editedIn === local.tab && server.editedAt !== null) return local.at > server.editedAt;
  return local.at > server.savedAt;
}

/** An edit as sent by a browser, or null when it isn't a valid one. */
export function readEdit(v: unknown): AnswerEdit | null {
  const e = v as Partial<AnswerEdit> | null | undefined;
  return e && Number.isSafeInteger(e.at) && e.at! >= 0 && typeof e.tab === "string" && /^[\w-]{1,64}$/.test(e.tab) ? { at: e.at!, tab: e.tab } : null;
}
