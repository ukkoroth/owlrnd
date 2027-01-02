import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ExpectedScore } from "@/components/tracks/ExpectedScore";
import { SwitchToFastButton } from "@/components/tracks/TypePicker";
import { learnerWords } from "@/domain/trackView";
import { requireShell } from "@/server/auth/current";
import { getPaper } from "@/server/exams";
import { getResult } from "@/server/results";
import type { TopicTally } from "@/domain/topicStrength";
import { inSentence } from "@/domain/examMix";
import { keepStrongWords, strongRuleWords } from "@/domain/topicStrength";
import { examLabel } from "@/domain/testPrep";
import { rules } from "@/config/rules";

export const metadata: Metadata = { title: "Exam result · owlrnd" };
export const dynamic = "force-dynamic";

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "You got A and B right. C needs more work." (templated, not AI). About this exam only: whether a topic is strong
 * for the track goes by its last 5 answers (rules §4), so this sentence never calls a topic strong. */
function summary(strengths: TopicTally[], needsWork: TopicTally[]) {
  const s = strengths.map((t) => inSentence(t.name));
  const n = needsWork.map((t) => inSentence(t.name));
  const parts: string[] = [];
  if (s.length) parts.push(`You got ${list(s)} right.`);
  if (n.length) parts.push(`${list(n)} ${n.length === 1 ? "needs" : "need"} more work.`);
  return parts.map((p) => p.replace(/^./, (c) => c.toUpperCase())).join(" ");
}

function TopicBar({ t, weak, strong }: { t: TopicTally; weak: boolean; strong: boolean }) {
  return (
    <li>
      <div className="flex justify-between gap-3 text-[16px]">
        <span>
          {t.name}
          {strong && <span className="ml-2 whitespace-nowrap rounded bg-pale-2 px-1.5 py-0.5 text-[13px] font-semibold text-brand">Strong</span>}
        </span>
        <span className="font-semibold">
          {t.right} of {t.total}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 rounded bg-pale-2" aria-hidden="true">
        <div className={`h-1.5 rounded ${weak ? "bg-danger" : "bg-brand"}`} style={{ width: `${(t.right / t.total) * 100}%` }} />
      </div>
    </li>
  );
}

// 4.1e
export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: { student } } = await requireShell("learner");
  const { id } = await params;
  const r = await getResult(student.id, id);
  if (!r) {
    const paper = await getPaper(student.id, id);
    if (!paper) notFound();
    redirect(paper.status === "ready" || paper.status === "in_progress" ? `/exam/${id}` : `/exam/${id}/marking`);
  }
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: student.timeZone }).format(r.exam.submittedAt);

  return (
    <>
      <p className="text-sm text-ink-muted">
        {r.exam.overallNumber ? `Your exam ${r.exam.overallNumber} · ` : ""}
        {r.track.name} · {examLabel(r.exam)} · {date}
      </p>
      <h1 className="text-[32px] leading-tight">{r.testPrep ? "Test prep result" : "Exam result"}</h1>

      <div className="mt-5 flex flex-wrap items-start gap-x-12 gap-y-4 border-b border-ink pb-6">
        <div>
          <p className="text-[64px] font-semibold leading-none">
            {r.exam.score} / 10
          </p>
          <p className="mt-1 text-ink-muted">
            {r.questionCount === 10 ? "questions correct" : `${r.right} of ${r.questionCount} questions correct`}
          </p>
        </div>
        <p className="max-w-[640px] pt-3 text-[18px] leading-relaxed">{summary(r.strengths, r.needsWork)}</p>
      </div>

      <ExpectedScore score={r.expected} trackName={r.track.name} colorIndex={r.track.colorIndex} className="card mt-6 max-w-[520px]" />

      {r.points.length > 0 && (
        <section className="card mt-6 grid gap-6 md:grid-cols-[160px_1fr]" aria-label="Points earned">
          <div>
            <p className="text-[40px] font-semibold leading-none text-brand">+{r.pointsEarned}</p>
            <p className="mt-1 text-ink-muted">points earned</p>
            <Link href="/points" className="link mt-3 inline-block font-semibold">
              See your points
            </Link>
          </div>
          <ul className="divide-y divide-line border-b border-line">
            {r.points.map((p, i) => (
              <li key={i} className="flex justify-between py-2 text-[15px]">
                <span>{p.label}</span>
                <span className="font-semibold">+{p.points}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-7 grid gap-8 md:grid-cols-2">
        <section aria-labelledby="strengths-h" role="region">
          <h2 id="strengths-h" className="mb-3 text-[15px] font-bold uppercase tracking-wider">
            Right in this exam
          </h2>
          {r.strengths.length ? (
            <ul className="flex flex-col gap-4">
              {r.strengths.map((t) => (
                <TopicBar key={t.topicId} t={t} weak={false} strong={r.strongIds.includes(t.topicId)} />
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">Keep going: every exam shows where you are improving.</p>
          )}
        </section>
        <section aria-labelledby="needs-h" role="region">
          <h2 id="needs-h" className="mb-3 text-[15px] font-bold uppercase tracking-wider">
            Missed in this exam
          </h2>
          {r.needsWork.length ? (
            <ul className="flex flex-col gap-4">
              {r.needsWork.map((t) => (
                <TopicBar key={t.topicId} t={t} weak strong={r.strongIds.includes(t.topicId)} />
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">Nothing this time. Well done!</p>
          )}
        </section>
      </div>
      {/* The bars are this exam only; "strong" is the track's measure (rules §4), shown here so the two never look
          like they disagree (owner, 2026-11-18). */}
      <p className="mt-5 max-w-[760px] text-[15px] text-ink-muted">
        A topic becomes strong once you get {strongRuleWords()} {keepStrongWords()} {r.strongCount} of the {r.topicCount} topics in this track{" "}
        {r.strongCount === 1 ? "is" : "are"} strong so far.
      </p>

      <section className="mt-8 border-t border-line pt-6" aria-labelledby="next-h">
        {r.testPrep ? (
          // Test prep (owner, 2026-12-10): the next round, if any, is offered on the test prep page.
          <>
            <h2 id="next-h" className="text-[15px] font-bold uppercase tracking-wider">
              Test prep
            </h2>
            <p className="mt-2 max-w-[760px] text-[16px] leading-relaxed">
              {r.testPrep.kind === "mock"
                ? r.right === r.questionCount
                  ? "Full marks on the mock test. You're ready for your test!"
                  : r.exam.score >= r.track.goalThreshold
                    ? `Mock test ${r.exam.score} / 10: you're ready for your test. Practise what you missed, then try another mock test for full marks.`
                    : `Mock test ${r.exam.score} / 10. Practise what you missed, then another mock test. Your goal stays reached whatever you score.`
                : `Next on the test prep page: practice on the topics not cleared yet (each needs ${rules.testPrep.clearStreak} right in a row), then a mock test. Your goal stays reached whatever you score.`}
            </p>
          </>
        ) : r.goalReached ? (
          <>
            <h2 id="next-h" className="text-[15px] font-bold uppercase tracking-wider text-brand">
              Goal reached!
            </h2>
            <p className="mt-2 max-w-[760px] text-[16px] leading-relaxed">
              You scored {r.track.goalThreshold} / 10 or better in {r.track.goalRunLength} {r.track.goalRunLength === 1 ? "exam" : "exams in a row"}. This track stops
              here {learnerWords(student.type === "self_managed").untilTopics}.
            </p>
          </>
        ) : (
          <>
            <h2 id="next-h" className="text-[15px] font-bold uppercase tracking-wider">
              {r.roundDone ? "Well done: these topics are learned" : r.learn?.step === "basics_done" ? "Basics done!" : r.learn ? "What comes next" : "Your next exam in this track"}
            </h2>
            <p className="mt-2 max-w-[760px] text-[16px] leading-relaxed">
              {r.nextFocus}
            </p>
            {r.learn?.step === "basics_done" && r.track.status === "active" && (
              <div className="mt-4 flex flex-col items-start gap-2">
                <SwitchToFastButton trackId={r.track.id} studentId={student.id} trackName={r.track.name} toToday />
              </div>
            )}
          </>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          {r.testPrep ? (
            <>
              <Link href={`/tracks/${r.track.id}/test-prep`} className="btn-primary">
                Back to test prep
              </Link>
              <a href={`/exam/${r.exam.id}/marked`} className="link font-semibold">
                See marked paper
              </a>
            </>
          ) : (
            <>
              <a href={`/exam/${r.exam.id}/marked`} className="btn-primary">
                See marked paper
              </a>
              <Link href="/tracks" className="link font-semibold">
                Back to your tracks
              </Link>
            </>
          )}
        </div>
      </section>
    </>
  );
}
