import { minutesWords, type TrackType } from "./trackType";

/** What is said before a track's type is switched (owner, 2027-01-02; rules §9h). Nothing changes until it is confirmed. */
export type SwitchInput = {
  to: TrackType;
  finishFirst: number | null;
  learning: boolean;
  allTaught: boolean;
  choice: { kind: "resume" | "weak" | "whole" | "none"; topics: string[]; more: number; whole: boolean; begun: boolean } | null;
  minutesLeft: number;
};
export type SwitchMessage = { text: string; topics: string[]; after: string; /** False: there is nothing to switch to now. */ confirm: boolean; whole: boolean };

export function switchMessage(i: SwitchInput, childName?: string): SwitchMessage {
  const say = (text: string, more: Partial<SwitchMessage> = {}): SwitchMessage => ({ text, topics: [], after: "", confirm: true, whole: false, ...more });
  const [your, you] = childName ? [`${childName}'s`, childName] : ["Your", "You"];
  if (i.finishFirst !== null) return say(`Finish exam ${i.finishFirst} first. Then you can switch track.`, { confirm: false, ...(childName ? { text: `${childName} has started exam ${i.finishFirst}. You can switch track once it is finished.` } : {}) });
  if (i.to === "fast") return say(i.learning ? `The lessons stop and exams start now, on the whole chapter. ${your} scores stay, and you can switch back.` : `The lessons are done, so the exams go on as they are. ${your} scores stay.`);
  if (i.choice?.kind === "weak") {
    const n = i.choice.topics.length;
    return say(`Lessons on ${childName ? your : "your"} ${n === 1 ? "weakest topic" : `${n} weakest topics`} first:`, { topics: i.choice.topics, after: `${your} scores stay.`, whole: i.choice.whole });
  }
  if (i.to === "fast_learner") {
    if (i.allTaught || i.choice?.kind === "none") return say(`The lessons are done, so only exams are left: about ${minutesWords(i.minutesLeft)} in one sitting, with breaks when ${childName ? "needed" : "you like"}. Best when ${childName ? "the" : "your"} test is today or tomorrow.`);
    return say(`The lessons and exams left take about ${minutesWords(i.minutesLeft)} in one sitting, with breaks when ${childName ? "needed" : "you like"}. Best when ${childName ? "the" : "your"} test is today or tomorrow.`);
  }
  if (i.choice?.kind === "none") return say("No topic is weak now, and the whole chapter has been taught. Exams are the best practice from here.", { confirm: false });
  return say(`${you} ${childName ? "keeps everything done so far" : "keep everything you've done"}. Lessons go at a daily pace, with good exams on 2 different days before the Fast Track exams.`);
}
