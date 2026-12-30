import Image from "next/image";
import type { ReactNode } from "react";
import { rules } from "@/config/rules";
import chatImg from "./img/chat.png";
import dashImg from "./img/dash.png";
import flashcardsImg from "./img/flashcards.png";
import lessonImg from "./img/lesson.png";
import paperImg from "./img/paper.png";
import parentImg from "./img/parent.png";
import picturesImg from "./img/pictures.png";

/** Pieces shared by the public pages: the landing page and How it works. */

// Imported, so each file gets a content-hashed URL (a swapped screenshot shows up at once) and its own size.
export const SHOTS = {
  dash: { src: dashImg, alt: "A learner's owlrnd dashboard with three suggested JEE practice tests, each with a Practise flashcards button" },
  flashcards: { src: flashcardsImg, alt: "An owlrnd flashcard showing a question on Ohm's law, its answer and a one-line explanation, with Not yet and Got it buttons" },
  chat: { src: chatImg, alt: "A learner creating a JEE Physics track by chatting with the owlrnd AI: the panel lists the topics and goal, and asks whether they have been taught already" },
  lesson: { src: lessonImg, alt: "A short owlrnd lesson on covalent bonding in carbon, with a step-by-step picture of methane" },
  paper: { src: paperImg, alt: "An owlrnd exam paper with numbered multiple-choice questions" },
  parent: { src: parentImg, alt: "The parent's view of two children's practice activity" },
  pictures: { src: picturesImg, alt: "An owlrnd marked paper where two wrong answers on mirrors each show a diagram with numbered steps: the angle measured from the normal, and sunlight meeting at the focus" },
};

/** While sign-up is invite-only, the calls to action ask for access instead (rules.access.inviteOnly). */
export const CTA = rules.access.inviteOnly ? { href: "/get-access", label: "Get access" } : { href: "/sign-up", label: "Create your account" };

export const btnOnBlue = "flex items-center justify-center rounded text-[17px] font-semibold no-underline focus-visible:outline-white";
export const btnWhite = `${btnOnBlue} bg-white text-sidebar hover:bg-[#EAF1FF]`;

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="text-sm font-bold uppercase tracking-[0.06em] text-brand">{children}</span>;
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="m-0 text-balance text-[clamp(2rem,4vw,2.75rem)] font-bold leading-[1.1] tracking-[-0.02em]">{children}</h2>;
}

export function Shot({ shot, border = "border-line", sizes = "(min-width: 1228px) 1180px, 100vw" }: { shot: (typeof SHOTS)[keyof typeof SHOTS]; border?: string; sizes?: string }) {
  return (
    <div className={`overflow-hidden rounded border bg-white ${border}`}>
      <Image {...shot} alt={shot.alt} sizes={sizes} className="block h-auto w-full" />
    </div>
  );
}

export function Points({ items }: { items: string[][] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-x-10 gap-y-6 p-0 md:grid-cols-3">
      {items.map(([title, body]) => (
        <li key={title} className="flex flex-col gap-1.5">
          <h3 className="m-0 text-lg font-semibold">{title}</h3>
          <p className="m-0 text-[15px] leading-[1.55] text-ink-muted">{body}</p>
        </li>
      ))}
    </ul>
  );
}

/** Heading on the left, paragraph on the right; stacked on narrow screens. */
export function SectionIntro({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
        <Eyebrow>{eyebrow}</Eyebrow>
        <H2>{title}</H2>
      </div>
      <p className="m-0 min-w-0 flex-[1_1_380px] text-[17px] leading-[1.55] text-ink-muted">{children}</p>
    </div>
  );
}
