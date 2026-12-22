import "server-only";
import type { CatalogueChapter } from "@/domain/catalogue";
import type { SubjectKey } from "@/domain/appApi";
import maths1 from "@/content/catalogue/cbse-8-mathematics-1.json";
import maths2 from "@/content/catalogue/cbse-8-mathematics-2.json";
import maths3 from "@/content/catalogue/cbse-8-mathematics-3.json";
import science1 from "@/content/catalogue/cbse-8-science-1.json";
import science2 from "@/content/catalogue/cbse-8-science-2.json";
import science3 from "@/content/catalogue/cbse-8-science-3.json";
import social1 from "@/content/catalogue/cbse-8-social_science-1.json";
import social2 from "@/content/catalogue/cbse-8-social_science-2.json";
import social3 from "@/content/catalogue/cbse-8-social_science-3.json";

/** The question bank, loaded with the server. The app never receives it: only papers, without their answers. */
const chapters = [science1, science2, science3, maths1, maths2, maths3, social1, social2, social3] as unknown as CatalogueChapter[];

export const SUBJECTS: { key: SubjectKey; name: string }[] = [
  { key: "science", name: "Science" },
  { key: "mathematics", name: "Mathematics" },
  { key: "social_science", name: "Social Science" },
];

export const chapterById = (id: string) => chapters.find((c) => c.id === id) ?? null;
export const chaptersOf = (board: string, classLevel: number, subject?: string) =>
  chapters.filter((c) => c.board === board && c.classLevel === classLevel && (!subject || c.subject === subject)).sort((a, b) => a.number - b.number);
export const classesWithChapters = (board: string) => [...new Set(chapters.filter((c) => c.board === board).map((c) => c.classLevel))].sort((a, b) => a - b);
export const allChapters = () => chapters;
