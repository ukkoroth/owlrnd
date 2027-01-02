import Link from "next/link";
import { rules } from "@/config/rules";
import { SparkleIcon, Swash } from "./icons";
import { btnWhite, CTA, Points, SectionIntro, Shot, SHOTS } from "./parts";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import { TrackMap } from "./TrackMap";

/**
 * How it works (/how-it-works; owner, 2026-12-30): the exam method, ready in as few exams as possible, and the research
 * behind it. Every claim about owlrnd follows docs/05-rules.md; every study is linked in EVIDENCE.
 */

/** The method (rules §3, §4, §9e, §9g). */
const METHOD = [
  ["Learn it first, if it's new", "Chapter not taught yet? Short lessons teach the key ideas a few topics at a time, with an easier exam after each part."],
  ["One paper to find the gaps", `The first exam is up to ${rules.exam.maxQuestions} questions spread across the chapter. It shows where to work, so nobody starts by revising everything.`],
  ["Every paper is built from the last", "Most questions go to topics that are weak or untested. A question answered right isn't asked again. One that was missed comes back in new words."],
  ["Prove it, don't guess it", "A topic counts as mastered only after the student has recalled it, applied it and explained it. One lucky tick isn't enough."],
  ["Level up, then the end-game", "With only a few topics left, papers shrink to those. Once every topic is mastered, a few good exams in a row finish the track, and the student moves on."],
];

const FEWER = [
  ["No exam is wasted", "Time goes to what will change the result, not to pages of questions the student can already do."],
  ["Papers get shorter", "The last few topics get a paper of 6 to 8 questions instead of another full one."],
  ["There is a finish line", "Every track has a goal, such as 8 out of 10 in three exams in a row with every topic mastered. Reach it and it's done."],
];

/** Topics mastered after some exams of a 12-topic track: an illustration, labelled as an example. */
const EXAMPLE_TRACK = [
  { exam: "Exam 1", mastered: 0, note: "finds the gaps" },
  { exam: "Exam 4", mastered: 4, note: "works on 8" },
  { exam: "Exam 8", mastered: 9, note: "works on 3" },
  { exam: "Level up", mastered: 11, note: "1 left, 6 questions" },
  { exam: "Goal", mastered: 12, note: "the track stops" },
];

/**
 * The research behind the method. Figures checked 2026-12-30 against the papers' abstracts, the university's summary
 * (Roediger & Karpicke) and the US Institute of Education Sciences' summary (Rohrer et al.).
 */
const EVIDENCE: { title: string; found: string; does: string; source: string; href: string; bars?: [string, number][] }[] = [
  {
    title: "Testing beats rereading",
    found: "A week after learning a passage, students who had practised recalling it remembered far more than those who had reread it.",
    bars: [["Practised recall", 61], ["Reread", 40]],
    does: "Practice is exams and flashcards: the student has to bring the answer to mind.",
    source: "Roediger & Karpicke, 2006, Psychological Science",
    href: "https://source.washu.edu/2006/03/repeated-testtaking-better-for-retention-than-repeated-studying/",
  },
  {
    title: "Mixing topics beats blocks",
    found: "In 54 grade 7 maths classes, students whose practice mixed topics scored much higher on a surprise test.",
    bars: [["Mixed practice", 61], ["One topic at a time", 38]],
    does: "Every paper mixes topics, so the student also practises spotting which idea a question needs.",
    source: "Rohrer, Dedrick, Hartwig & Cheung, 2020, Journal of Educational Psychology",
    href: "https://ies.ed.gov/use-work/awards/efficacy-study-interleaved-mathematics-practice",
  },
  {
    title: "More of the same adds little",
    found: "Extra maths practice on something students could already do made no difference to their scores 1 or 4 weeks later. Spreading practice out helped after 4 weeks.",
    does: "Tracks stop at the goal instead of piling on more papers.",
    source: "Rohrer & Taylor, 2006, Applied Cognitive Psychology",
    href: "https://digitalcommons.usf.edu/psy_facpub/1770/",
  },
  {
    title: "Coming back later makes it last",
    found: "A review of 317 experiments looked at spacing out study. The longer you need to remember something, the longer the best gap between sessions.",
    does: "Flashcards the student knows return after longer and longer gaps, and strong topics reappear in later papers.",
    source: "Cepeda, Pashler, Vul, Wixted & Rohrer, 2006, Psychological Bulletin",
    href: "https://pubmed.ncbi.nlm.nih.gov/16719566/",
  },
  {
    title: "Feedback stops wrong ideas sticking",
    found: "Multiple-choice tests help memory, but wrong options can mislead. Giving feedback increases the benefit and reduces the harm.",
    does: "Every miss shows the right answer and why, with a picture where one helps.",
    source: "Butler & Roediger, 2008, Memory & Cognition",
    href: "https://pubmed.ncbi.nlm.nih.gov/18491500/",
  },
  {
    title: "Master it before moving on",
    found: "Across 108 controlled evaluations, courses that ask students to master each unit before the next raised exam results.",
    does: "Topics are tracked one by one, and the goal needs every one of them mastered.",
    source: "Kulik, Kulik & Bangert-Drowns, 1990, Review of Educational Research",
    href: "https://doi.org/10.3102/00346543060002265",
  },
];

const LESSON_POINTS = [
  [`About ${rules.learnFirst.minutesPerPart} minutes a part`, `Up to ${rules.learnFirst.topicsPerPart} topics at a time: the main idea, an everyday example and three things to remember.`],
  ["Checks, then from memory", "A miss in the quick checks brings a simpler explanation. Then short answers from memory: a miss comes back until it is right twice, and again on later days."],
  ["Then an easier exam", "Only on what has been taught so far. The aim is a basic understanding, ready for when class gets there."],
];

export function HowItWorksPage() {
  return (
    <div id="landing" className="bg-page text-ink">
      <SiteHeader />
      <main>
        <section className="landing-hero px-6 py-[4.5rem] text-white">
          <div className="mx-auto flex max-w-[1180px] flex-col items-center gap-7 text-center">
            <span className="inline-flex min-h-[34px] items-center gap-2 rounded border border-[#7AA2FF] bg-[#2A4DBF] px-3.5 py-1 text-sm font-semibold">
              <SparkleIcon className="shrink-0 text-amber" />
              Built on learning research
            </span>
            <h1 className="m-0 max-w-[15ch] text-balance text-[clamp(2.5rem,6vw,4.25rem)] font-bold leading-[1.02] tracking-[-0.03em]">
              Exam-ready, in{" "}
              <span className="relative inline-block text-amber">
                fewer exams.
                <Swash />
              </span>
            </h1>
            <p className="m-0 max-w-[40rem] text-pretty text-[clamp(1.0625rem,2vw,1.25rem)] leading-[1.55] text-[#EAF1FF]">
              Most practice repeats what a student already knows. owlrnd finds the gaps, teaches what&apos;s missing, builds each
              short exam from the last result, and stops when every topic is mastered.
            </p>
          </div>
        </section>
        <Method />
        <Science />
        <LearnFirst />
        <TrackMap />
        <section className="bg-sidebar px-6 py-20 text-white">
          <div className="mx-auto flex max-w-[760px] flex-col items-center gap-[22px] text-center">
            <h2 className="m-0 text-balance text-[clamp(2rem,4.5vw,3rem)] font-bold leading-[1.1] tracking-[-0.02em]">Start with one chapter tonight.</h2>
            <p className="m-0 text-lg leading-[1.55] text-[#EAF1FF]">
              Create your account, attach the pages, and the first lesson or exam is ready in a few minutes.
            </p>
            <Link href={CTA.href} className={`${btnWhite} h-14 px-[30px]`}>
              {CTA.label}
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Method() {
  return (
    <section id="how" className="scroll-mt-4 px-6 py-20">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-12">
        <SectionIntro eyebrow="The method" title="Every exam has a job to do.">
          The aim isn&apos;t more practice. It&apos;s the least practice that gets a student ready, so each paper is planned from
          everything they have answered so far.
        </SectionIntro>
        <div className="flex flex-wrap items-start gap-x-14 gap-y-10">
          <ol className="m-0 flex min-w-0 flex-[1_1_400px] list-none flex-col gap-7 p-0">
            {METHOD.map(([title, body], i) => (
              <li key={title} className="flex items-start gap-[18px]">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sidebar text-lg font-bold text-white"
                >
                  {i + 1}
                </span>
                <div className="flex flex-col gap-1.5">
                  <h3 className="m-0 text-[21px] font-semibold">{title}</h3>
                  <p className="m-0 text-base leading-[1.55] text-ink-muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <ShrinkingTrack />
        </div>
        <div className="flex flex-col gap-6 border-t border-line pt-10">
          <h3 className="m-0 text-2xl font-semibold">Why that means fewer exams</h3>
          <Points items={FEWER} />
        </div>
      </div>
    </section>
  );
}

/** An example track: what is left to work on shrinks until the track stops. */
function ShrinkingTrack() {
  return (
    <figure className="m-0 min-w-0 flex-[1_1_400px] rounded border-2 border-brand bg-white p-6">
      <figcaption className="mb-5">
        <span className="block text-sm font-semibold text-sidebar">Example</span>
        <span className="block text-[21px] font-semibold">A chapter with 12 topics</span>
      </figcaption>
      <ol className="m-0 flex list-none flex-col gap-[18px] p-0">
        {EXAMPLE_TRACK.map((row) => (
          <li key={row.exam}>
            <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-[15px]">
              <span className="font-semibold">{row.exam}</span>
              <span className="text-ink-muted">
                {row.mastered} of 12 mastered · {row.note}
              </span>
            </div>
            <div aria-hidden="true" className="grid grid-cols-12 gap-1">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i} className={`h-4 ${i < row.mastered ? "bg-ok" : "border border-line-input bg-pale-2"}`} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      <p className="m-0 mt-5 text-sm text-ink-muted">How many exams it takes depends on the student and the chapter.</p>
    </figure>
  );
}

function Science() {
  return (
    <section id="science" className="scroll-mt-4 border-y border-line bg-white px-6 py-20">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-9">
        <SectionIntro eyebrow="The science" title="Why it works.">
          The method puts well-known findings about memory and practice to work together. Here is what researchers found, and
          what owlrnd does with it.
        </SectionIntro>
        <ul className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 md:grid-cols-2 lg:grid-cols-3">
          {EVIDENCE.map((e) => (
            <li key={e.title} className="flex flex-col gap-3 rounded border border-line bg-page p-5">
              <h3 className="m-0 text-xl font-semibold">{e.title}</h3>
              <p className="m-0 text-[15px] leading-[1.55]">{e.found}</p>
              {e.bars && (
                <dl className="m-0 flex flex-col gap-2 text-sm">
                  {e.bars.map(([label, value], i) => (
                    <div key={label}>
                      <div className="flex justify-between gap-3">
                        <dt>{label}</dt>
                        <dd className="m-0 font-semibold">{value}%</dd>
                      </div>
                      <div aria-hidden="true" className="mt-1 h-2.5 bg-pale-2">
                        <div className={`h-full ${i === 0 ? "bg-brand" : "bg-[#A9C4FF]"}`} style={{ width: `${value}%` }} />
                      </div>
                    </div>
                  ))}
                </dl>
              )}
              <p className="m-0 text-[15px] leading-[1.55]">
                <span className="font-bold">In owlrnd: </span>
                {e.does}
              </p>
              <a href={e.href} className="link mt-auto inline-flex min-h-touch items-center text-sm" rel="noopener">
                {e.source}
              </a>
            </li>
          ))}
        </ul>
        <p className="m-0 max-w-[52rem] text-[15px] leading-[1.55] text-ink-muted">
          These studies tested the learning methods, not owlrnd itself, and results vary from student to student.
        </p>
      </div>
    </section>
  );
}

function LearnFirst() {
  return (
    <section id="learn-first" className="scroll-mt-4 px-6 py-20">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-9">
        <SectionIntro eyebrow="Learn first" title="Not taught in class yet? Start here.">
          An exam on a chapter nobody has explained only shows that nobody has explained it. Learner Track teaches the
          key ideas from the student&apos;s own textbook before the first question is asked, a little each day. Test tomorrow?
          Fast + Learner Track does it in one sitting. Both end with the same exams as Fast Track, for chapters already taught.
        </SectionIntro>
        <Shot shot={SHOTS.lesson} />
        <Points items={LESSON_POINTS} />
      </div>
    </section>
  );
}
