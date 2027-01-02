import { ExamIcon, type StepIcon } from "@/components/ExamIcon";
import { rules } from "@/config/rules";
import { TRACK_TYPE, type TrackType } from "@/domain/trackType";
import { PageHeader } from "@/components/PageHeader";
import { SectionIntro } from "./parts";

/**
 * "How each track works" (owner, 2027-01-02): the last section of /how-it-works. Each track type is a line with its stops
 * in the same columns, so the three can be compared; a ring with an arrow is a stop that repeats. What happens at a stop is
 * said once, below. Follows rules §3, §4, §9b, §9c, §9f, §9g and §9h.
 */

/** Who reads it: a parent (and the website), a parent's child, or a learner who sets up their own tracks. */
type Reader = "parent" | "student" | "self";
type StopKey = "learn" | "stick" | "practise" | "endgame" | "goal" | "prep";

const { defaultThreshold: GOOD, defaultRunLength: RUN } = rules.goal;
const LEARN = rules.learnFirst;
const FULL = rules.exam.maxQuestions;
const END = rules.exam.endGame;
const SHORTEST = END.minWeakQuestions + END.strongQuestions;
const PREP = rules.testPrep;

/** `until`: when the stop is done, under its name. `repeats`: it has the ring. */
const STOPS: Record<StopKey, { name: string; column: number; until: string; repeats: boolean; look: string; icon: StepIcon; body: string | ((who: Reader) => string); exams: [StepIcon, string, string][] }> = {
  learn: {
    name: "Learn",
    column: 1,
    until: "until every topic is taught",
    repeats: true,
    look: "bg-piece text-white",
    icon: "lessons",
    body: `Short lessons on up to ${LEARN.topicsPerPart} topics, then a few answers from memory. The next topics follow after the exam.`,
    exams: [["easier", "Easier exam", `${LEARN.questions} questions, or ${LEARN.quick.questions} on Fast + Learner Track`]],
  },
  stick: {
    name: "Make it stick",
    column: 2,
    until: `until ${LEARN.goal.threshold} or more on ${LEARN.goal.exams} days`,
    repeats: true,
    look: "bg-piece text-white",
    icon: "memory",
    body: "Once everything is taught, exams answered mostly from memory, on different days. What is still there on another day has been learned.",
    exams: [["memory", "Exam from memory", `${LEARN.questions} questions, most of them typed`]],
  },
  practise: {
    name: "Practise",
    column: 3,
    until: "until every topic is mastered",
    repeats: true,
    look: "bg-brand text-white",
    icon: "normal",
    body: "Each exam is built from the last result, with more questions on the topics that need work.",
    exams: [
      ["normal", "Normal exam", `${FULL} questions, most of the time`],
      ["checkpoint", "Checkpoint", `${rules.checkpoint.written} written answers, every ${rules.checkpoint.every}th exam`],
      ["level_up", "Level up", `${SHORTEST} to ${SHORTEST + 2} questions, when only a few topics are left`],
      ["piece", "The missing piece", "A short lesson, only when the same mistake keeps coming back"],
    ],
  },
  endgame: {
    name: "End-game",
    column: 4,
    until: `until ${RUN} good exams in a row`,
    repeats: true,
    look: "bg-amber text-ink",
    icon: "end_game",
    body: (who) => `Every topic is mastered and one exam has scored ${GOOD} or more. Now ${who === "parent" ? "the student does" : "you do"} it again, to show it wasn't luck.`,
    exams: [["end_game", "End-game exam", `${FULL} questions. ${GOOD} or more counts; below ${GOOD}, it's back to Practise`]],
  },
  goal: {
    name: "Goal reached",
    column: 5,
    until: "the track stops",
    repeats: false,
    look: "bg-ok text-white",
    icon: "done",
    body: (who) => `The chapter is done, so no more exams are made for it. ${who === "parent" ? "The student moves on, or you add new topics." : who === "student" ? "You move on to your next chapter." : "You move on, or add new topics."}`,
    exams: [],
  },
  prep: {
    name: "Test prep",
    column: 6,
    until: "optional, before the real test",
    repeats: true,
    look: "border-2 border-sidebar bg-white text-sidebar",
    icon: "prep",
    body: `For the days before the real test. Ready from ${GOOD} in the mock test; rounds go on until full marks.`,
    exams: [
      ["round", "Practice round", `${PREP.round.min} to ${PREP.round.max} questions on the weak topics`],
      ["mock", "Mock test", `${PREP.mock.questions} questions on the whole chapter`],
    ],
  },
};

const LINES: { type: TrackType; when: string; stops: StopKey[] }[] = [
  { type: "fast", when: "The chapter has been taught. Exams only.", stops: ["practise", "endgame", "goal", "prep"] },
  { type: "learner", when: "Not taught yet, with time before the test. Lessons and exams, a little each day.", stops: ["learn", "stick", "practise", "endgame", "goal", "prep"] },
  { type: "fast_learner", when: "Not taught yet, and the test is today or tomorrow. Lessons and exams in one sitting.", stops: ["learn", "practise", "endgame", "goal", "prep"] },
];

const INTRO = "There are three ways to start, depending on whether the chapter has been taught and how soon the test is. All three finish at the same goal.";

/** The website's section, the last one of /how-it-works. */
export function TrackMap() {
  return (
    <section id="tracks" className="scroll-mt-4 border-t border-line bg-white px-6 py-20">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-10">
        <SectionIntro eyebrow="The tracks" title="How each track works.">
          {INTRO}
        </SectionIntro>
        <TrackLines reader="parent" />
      </div>
    </section>
  );
}

/** The same map as a page in the app's menu, for parents and students (owner, 2027-01-02). */
export function GuidePage({ reader }: { reader: Reader }) {
  return (
    <>
      <PageHeader title="How it works" subtitle={INTRO} />
      {/* White boxes: the app's own background is the boxes' colour on the website. */}
      <div className="flex flex-col gap-10 [&_.map-box]:bg-card">
        <h2 className="sr-only">How each track works</h2>
        <TrackLines reader={reader} />
      </div>
    </>
  );
}

/** The three lines, then what happens at each stop. They lie flat when their own space is wide enough (`wide`). */
function TrackLines({ reader }: { reader: Reader }) {
  return (
    <>
      <div className="[container-type:inline-size]">
          <p className="m-0 mb-4 flex items-center gap-2.5 text-[15px] text-ink-muted">
            <span className="relative block h-7 w-7 shrink-0 text-note-line">
              <Ring />
            </span>
            A ring means the stop repeats until it is done.
          </p>
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {LINES.map((l) => (
              <Line key={l.type} {...l} />
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-6 border-t border-line pt-10">
          <h3 className="m-0 text-2xl font-semibold">What happens at each stop</h3>
          <ul className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 md:grid-cols-2 xl:grid-cols-3">
            {Object.values(STOPS).map((s) => (
              <li key={s.name} className="flex flex-col gap-3 rounded border border-line map-box bg-page p-5">
                <div className="flex items-center gap-3">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${s.look}`}><ExamIcon kind={s.icon} size={24} /></span>
                  <h4 className="m-0 text-xl font-semibold">{s.name}</h4>
                </div>
                <p className="m-0 text-[15px] leading-[1.55]">{typeof s.body === "string" ? s.body : s.body(reader)}</p>
                {s.exams.length > 0 && (
                  <dl className="m-0 border-t border-line text-[15px] leading-[1.45]">
                    {s.exams.map(([kind, name, what]) => (
                      <div key={name} className="border-b border-line py-2.5 last:border-b-0 last:pb-0">
                        <dt className="flex items-center gap-2 font-semibold"><ExamIcon kind={kind} /> {name}</dt>
                        <dd className="m-0 pl-[26px] text-ink-muted">{what}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            ))}
          </ul>
      </div>
    </>
  );
}

/** One track: its stops along a line, left to right on a wide screen and downwards on a narrow one. */
function Line({ type, when, stops }: (typeof LINES)[number]) {
  const first = STOPS[stops[0]!].column;
  return (
    <li className="rounded border border-line map-box bg-page p-5 sm:p-6 wide:grid wide:grid-cols-[200px_1fr] wide:items-center wide:gap-6">
      <div className="mb-6 wide:mb-0">
        <h3 className="m-0 text-[21px] font-semibold leading-[1.25]">
          <span aria-hidden="true">{TRACK_TYPE[type].icon} </span>
          {TRACK_TYPE[type].name}
        </h3>
        <p className="m-0 mt-2 text-[15px] leading-[1.5] text-ink-muted">{when}</p>
      </div>
      <ol className="m-0 flex list-none flex-col p-0 wide:grid wide:grid-cols-6">
        {stops.map((key, i) => {
          const s = STOPS[key];
          const next = stops[i + 1] && STOPS[stops[i + 1]!];
          const optional = key === "goal";
          return (
            <li key={key} className={`relative flex gap-4 ${next ? "pb-7" : ""} wide:flex-col wide:items-center wide:gap-2 wide:pb-0 wide:pt-[58px] wide:text-center ${COLUMN[s.column]}`}>
              {next && (
                <>
                  <span aria-hidden="true" className={`absolute left-[34px] top-9 h-full border-l-[3px] wide:hidden ${optional ? "border-dashed border-line-input" : "border-brand"}`} />
                  <span
                    aria-hidden="true"
                    className={`absolute left-1/2 top-[92px] hidden border-t-[3px] wide:block ${optional ? "border-dashed border-line-input" : "border-brand"}`}
                    style={{ width: `${(next.column - s.column) * 100}%` }}
                  />
                </>
              )}
              {key === "endgame" && <BackArrow />}
              <span className="relative z-10 flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full map-box bg-page text-note-line">
                {s.repeats && <Ring />}
                <span className={`flex h-[50px] w-[50px] items-center justify-center rounded-full ${s.look}`}><ExamIcon kind={s.icon} size={24} /></span>
              </span>
              <span className="relative flex flex-col justify-center wide:justify-start wide:px-1">
                <span className="text-[17px] font-semibold leading-[1.3]">{s.name}</span>
                <span className="text-sm leading-[1.4] text-ink-muted">{s.until}</span>
                {key === "endgame" && <span className="mt-1 text-sm font-semibold text-note-text wide:hidden">↑ Below {GOOD}: back to Practise</span>}
              </span>
            </li>
          );
        })}
        {first > 1 && (
          <li aria-hidden="true" className="hidden items-center pt-[58px] text-sm leading-[1.4] text-ink-muted wide:col-span-2 wide:col-start-1 wide:row-start-1 wide:flex wide:h-[130px]">
            <span className="w-full border-y border-dashed border-line-input py-2 text-center">No lessons needed</span>
          </li>
        )}
      </ol>
    </li>
  );
}

const COLUMN: Record<number, string> = { 1: "wide:col-start-1", 2: "wide:col-start-2", 3: "wide:col-start-3", 4: "wide:col-start-4", 5: "wide:col-start-5", 6: "wide:col-start-6" };

/** Below the goal's score the end-game goes back to Practise, the column before it. Wide screens only. */
function BackArrow() {
  return (
    <span className="absolute left-[-50%] right-1/2 top-[26px] hidden h-[28px] border-x-2 border-t-2 border-note-line wide:block">
      <span className="absolute inset-x-0 bottom-full mb-1 whitespace-nowrap text-center text-sm font-semibold text-note-text">Below {GOOD}: back to Practise</span>
      <svg aria-hidden="true" width="14" height="10" viewBox="0 0 14 10" className="absolute -left-2 top-full -mt-1 fill-note-line">
        <path d="M0 0h14L7 10z" />
      </svg>
    </span>
  );
}

/** An arrow running round a stop. */
function Ring() {
  return (
    <svg aria-hidden="true" viewBox="0 0 72 72" className="absolute inset-0 h-full w-full rotate-[135deg]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <path d="M57.2 13.2A31 31 0 1 1 38 5" />
      <path d="M36 -1.5l9 6.8-9 6.2z" fill="currentColor" stroke="none" />
    </svg>
  );
}
