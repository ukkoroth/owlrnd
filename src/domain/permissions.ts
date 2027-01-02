/**
 * The one permission policy (docs/11-editions.md §2.3). Every screen and server call asks `can`; screens hide what it
 * refuses and the server refuses it anyway. Don't add role checks anywhere else.
 */

export type LearnerType = "self_managed" | "parent_managed";

/** Who is signed in. */
export type Actor =
  | { kind: "parent"; parentId: string }
  | {
      kind: "learner";
      studentId: string;
      type: LearnerType;
      parentId: string | null;
      /** An under-18 learner whose parent's consent stops practice for now (editions §2.4, M10). */
      practiseBlocked?: boolean;
    };

/** The learner an action is about. */
export type LearnerRef = { id: string; type: LearnerType; parentId: string | null };

export type Action =
  /** Take exams, see own results and points. */
  | "practise"
  /** Create, edit, pause, archive tracks (and retry a failed exam write). */
  | "manageTracks"
  | "addPackage"
  /** Add topics after a goal is reached. */
  | "addTopics"
  | "changeOwnPassword"
  /** See activity, progress, history and marked papers. */
  | "viewProgress"
  /** Add, edit or remove children; set a child's password. */
  | "manageChildren"
  /** Open the next exam without the missing piece's check (owner, 2026-12-02): a parent only, never the learner. */
  | "unlockMissingPiece"
  /** Learn first (owner, 2026-12-30): ask to be taught the basics, and say the chapter has been taught in class. The learner too. */
  | "learnFirst"
  /** Ask for a mark to be checked again (owner, 2026-12-31): the learner, or their parent. */
  | "recheckMark"
  /** The Activity page (owner, 2027-01-02): what happened on the account's tracks. Never a parent's child. */
  | "viewActivity"
  | "deleteAccount";

/** Actions on the actor's own account rather than on a learner. */
const ACCOUNT_ACTIONS = new Set<Action>(["changeOwnPassword", "manageChildren", "viewActivity", "deleteAccount"]);

/** What each kind of account may do to a learner it is allowed to see. */
const ON_LEARNER: Record<"parent" | LearnerType, ReadonlySet<Action>> = {
  parent: new Set(["manageTracks", "addPackage", "addTopics", "viewProgress", "manageChildren", "unlockMissingPiece", "learnFirst", "recheckMark"]),
  self_managed: new Set(["practise", "manageTracks", "addPackage", "addTopics", "viewProgress", "learnFirst", "recheckMark"]),
  parent_managed: new Set(["practise", "viewProgress", "learnFirst", "recheckMark"]),
};

/** What each kind of account may do to its own account. */
const ON_ACCOUNT: Record<"parent" | LearnerType, ReadonlySet<Action>> = {
  parent: new Set(["changeOwnPassword", "manageChildren", "viewActivity", "deleteAccount"]),
  self_managed: new Set(["changeOwnPassword", "viewActivity", "deleteAccount"]),
  parent_managed: new Set(),
};

const kindOf = (actor: Actor) => (actor.kind === "parent" ? "parent" : actor.type);

/** Whether the learner is the actor's own: themselves, or (for a parent) a child they manage. */
export function isOwnLearner(actor: Actor, learner: LearnerRef): boolean {
  if (actor.kind === "learner") return learner.id === actor.studentId;
  return learner.type === "parent_managed" && learner.parentId === actor.parentId;
}

/**
 * `target` is the learner the action is about. Leave it out for actions on the actor's own account
 * (changeOwnPassword, manageChildren as "add a child", deleteAccount).
 */
export function can(actor: Actor, action: Action, target?: LearnerRef): boolean {
  const kind = kindOf(actor);
  if (action === "practise" && actor.kind === "learner" && actor.practiseBlocked) return false;
  if (!target) return ACCOUNT_ACTIONS.has(action) && ON_ACCOUNT[kind].has(action);
  return isOwnLearner(actor, target) && ON_LEARNER[kind].has(action);
}

/** The learner an actor practises as, if any (the student shell). */
export const practisingLearnerId = (actor: Actor) => (actor.kind === "learner" ? actor.studentId : null);
