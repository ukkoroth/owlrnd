import Link from "next/link";
import { retryExam } from "@/app/_actions/tracks";
import { closeTestPrep, retryTestPrep, startNextRound } from "@/app/_actions/testPrep";
import { ExamIcon } from "@/components/ExamIcon";
import { ExamLink } from "@/components/exam/ExamLink";
import { LearnLink } from "@/components/learn/LearnBox";
import { MathText } from "@/components/MathText";
import { PieceButton } from "@/components/missingPiece/PieceButton";
import { TestPrepButton } from "@/components/testPrep/TestPrepButton";
import { StrengthLegend, TopicStrength } from "@/components/TrackBars";
import { coverageOf } from "@/domain/goals";
import { trackTile, type Tile, type TilePlace } from "@/domain/trackTile";
import type { StudentTrack } from "@/server/exams";
import type { DeckCount } from "@/server/flashcards";
import { StartExam } from "./StartExam";
import { TrackTop } from "./TrackPicture";
import { SwitchToFastButton } from "./TypePicker";
import { StateTag, TypeTag } from "./TypeTag";

/** The button a track offers now, on its card and at the top of its page. */
export function TrackAction({ t, tile, studentId, primary = true, from, className = "h-[46px] w-full" }: { t: StudentTrack; tile: Tile; studentId: string; primary?: boolean; from?: "tracks"; className?: string }) {
  const a = tile.action;
  if (!a) return null;
  const look = `${a.do === "exam" && a.kind === "end_game" && !a.quiet ? "btn-end" : primary && !a.quiet ? "btn-primary" : "btn-outline border-brand text-brand"} whitespace-nowrap px-3 ${className}`;
  const prep = t.testPrepState?.prepId ?? "";
  switch (a.do) {
    case "exam":
      return (
        <StartExam trackId={t.id} examId={t.exam!.id} planFirst={t.extras.planFirst && !a.quiet} from={from} className={look} label={`${a.label}: ${t.name}`}>
          <ExamIcon kind={a.kind} />
          {a.label}
        </StartExam>
      );
    case "piece":
      return <PieceButton pieceId={t.piece!.pieceId} from={from} className={`px-3 ${className}`} ariaLabel={`The missing piece: ${t.name}`} />;
    case "lessons":
      return <LearnLink trackId={t.id} trackName={t.name} learn={t.learn!} planFirst={t.extras.planFirst} primary={primary} from={from} className={`px-3 ${className}`} />;
    case "fast":
      return <SwitchToFastButton trackId={t.id} studentId={studentId} trackName={t.name} primary={primary} className={`px-3 ${className}`} />;
    case "prep_page":
      return <TestPrepButton trackId={t.id} trackName={t.name} primary={primary} className={`px-3 ${className}`} />;
    case "retry_exam":
      return (
        <form action={retryExam.bind(null, t.id, studentId)}>
          <button className={look} aria-label={`Try again: ${t.name}`}>
            {a.label}
          </button>
        </form>
      );
    case "prep_paper":
      return (
        <ExamLink href={`/exam/${t.testPrepPaper!.id}`} className={look} aria-label={`${a.label.replace(a.name, `test prep ${a.name}`)}: ${t.name}`}>
          <ExamIcon kind={a.kind} />
          {a.label}
        </ExamLink>
      );
    case "prep_done":
      return <MarkPrepDone trackId={t.id} prepId={prep} trackName={t.name} className={look} icon />;
    case "prep_next":
    case "prep_retry":
      return (
        <form action={(a.do === "prep_retry" ? retryTestPrep : startNextRound).bind(null, t.id, prep)}>
          <button className={look} aria-label={`${a.do === "prep_retry" ? "Try again" : "Start"} test prep ${a.name}: ${t.name}`}>
            {a.do === "prep_next" && <ExamIcon kind={a.kind} />}
            {a.label}
          </button>
        </form>
      );
  }
}

/** "Mark as completed" (owner, 2026-12-11): after full marks it is the card's button; before that, a link on the track's page. */
export function MarkPrepDone({ trackId, prepId, trackName, className, icon = false }: { trackId: string; prepId: string; trackName: string; className: string; icon?: boolean }) {
  return (
    <form action={closeTestPrep.bind(null, trackId, prepId)}>
      <button className={className} aria-label={`Mark test prep as completed: ${trackName}`}>
        {icon && <ExamIcon kind="done" />}
        Mark as completed
      </button>
    </form>
  );
}

/**
 * A track's card (owner, 2027-01-02; rules §9j), the same on a student's Exams and Tracks and on a parent's page. Every row
 * keeps its height, so names, strips, buttons and links line up across the cards. Pressing anywhere but the button or
 * Flashcards opens the track's page: See details covers the card.
 */
export function TrackTile({ t, place, selfManaged, studentId, studentName, timeZone, href, deck, primary = true, heading: H = "h2" }: {
  t: StudentTrack;
  place: TilePlace;
  selfManaged: boolean;
  studentId: string;
  /** For a parent's words. */
  studentName?: string;
  timeZone: string;
  href: string;
  /** The track's flashcards, for the learner's link. */
  deck?: DeckCount;
  /** Only the first card's button is filled on Exams. */
  primary?: boolean;
  heading?: "h2" | "h3";
}) {
  const tile = trackTile(t, { place, selfManaged, studentName, timeZone });
  const coverage = coverageOf(t);
  const cards = place !== "parent" && t.status !== "paused" && deck && (deck.practise ? `/practise/${t.id}${place === "tracks" ? "?from=tracks" : ""}` : deck.total ? `/tracks/${t.id}/flashcards` : null);
  return (
    <article aria-labelledby={`track-${t.id}`} className={`relative flex h-full flex-col overflow-hidden rounded border bg-card hover:border-brand ${tile.waiting ? "border-dashed border-line-input" : "border-line"} ${tile.stamp !== null ? "card-ready" : ""}`}>
      <TrackTop name={t.name} colorIndex={t.colorIndex} cover={t.cover} score={t.extras.expected?.percent ?? null} stamp={tile.stamp} />
      <div className="tile-rows">
        <div className="flex items-center justify-between gap-1.5 whitespace-nowrap text-[13px] text-ink-muted">
          {place === "exams" ? <TypeTag type={t.extras.type} /> : <span>{tile.status}</span>}
          {tile.tag ? <StateTag tone={tile.tag.tone}>{tile.tag.text}</StateTag> : place !== "exams" && <TypeTag type={t.extras.type} />}
        </div>
        <H id={`track-${t.id}`} className="line-clamp-2 self-start text-[20px] leading-[26px]" title={t.name}>
          {t.name}
        </H>
        {tile.cleared ? <ClearedStrip {...tile.cleared} /> : tile.run ? <RunStrip {...tile.run} /> : <TopicStrength topics={t.topics} compact mastery={coverage === "all_mastered"} />}
        <div className={`flex items-center rounded px-3 text-sm leading-5 ${tile.note ? "border-l-[3px] border-note-line bg-note-fill" : "bg-page"}`} role={tile.waiting ? "status" : undefined}>
          <p className="line-clamp-2">
            {tile.note ? (
              <MathText text={tile.note} />
            ) : (
              <>
                <strong>Next:</strong> {tile.next}
              </>
            )}
          </p>
        </div>
        {/* Above the link that covers the card. */}
        <div className="relative z-10 empty:z-0">
          <TrackAction t={t} tile={tile} studentId={studentId} primary={primary} from={place === "tracks" ? "tracks" : undefined} />
        </div>
        <div className="-mt-1.5 flex items-center justify-between gap-3 text-[15px]">
          {cards ? (
            <Link href={cards} className="link relative z-10 flex min-h-touch items-center font-semibold" aria-label={`Flashcards: ${t.name}`}>
              Flashcards
            </Link>
          ) : (
            <span />
          )}
          <Link href={href} className="link flex min-h-touch items-center font-semibold after:absolute after:inset-0" aria-label={`See details: ${t.name}`}>
            See details
          </Link>
        </div>
      </div>
    </article>
  );
}

/** Test prep's strip: one rectangle per weak topic, filled once cleared. */
function ClearedStrip({ cleared, weak }: { cleared: number; weak: number }) {
  return (
    <div>
      <p className="text-sm font-semibold">
        {cleared} of {weak} weak {weak === 1 ? "topic" : "topics"} cleared
      </p>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {Array.from({ length: weak }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded ${i < cleared ? "bg-brand" : "border border-danger bg-danger-fill"}`} />
        ))}
      </div>
    </div>
  );
}

/** The end-game's strip (owner, 2027-01-02): one rectangle per good exam the goal needs; the one to win now has a blue edge. */
function RunStrip({ good, needed }: { good: number; needed: number }) {
  return (
    <div>
      <p className="flex justify-between gap-2 text-sm font-semibold">
        <span>
          Goal: {good} of {needed} good exams
        </span>
        <span className="text-brand">{needed - good === 1 ? "1 to go!" : `${needed - good} to go`}</span>
      </p>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {Array.from({ length: needed }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded ${i < good ? "bg-brand" : i === good ? "border-2 border-brand bg-card" : "bg-pale"}`} />
        ))}
      </div>
    </div>
  );
}

/** As many cards side by side as fit, each wide enough for its tags. */
export const TILE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-4";

/** What the cards' colours and ring mean, once below them. */
export function TileKey({ tracks }: { tracks: StudentTrack[] }) {
  return (
    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
      <StrengthLegend mastery={tracks.some((t) => coverageOf(t) === "all_mastered")} />
      {tracks.some((t) => t.extras.expected) && <p>Ring: expected score out of 100</p>}
    </div>
  );
}
