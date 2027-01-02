import type { Cover } from "@/domain/trackCover";

/** Drawings made by hand (owner, 2027-01-02): examples for the AI, and the sample track's own. */
export const sampleCovers: { track: string; cover: Cover }[] = [
  {
    track: "Maths: Linear equations and inequalities",
    cover: {
      shapes: [
        { t: "line", x1: 80, y1: 16, x2: 80, y2: 104, stroke: "dark", sw: 4 },
        { t: "line", x1: 58, y1: 104, x2: 102, y2: 104, stroke: "dark", sw: 5 },
        { t: "line", x1: 28, y1: 27, x2: 132, y2: 27, stroke: "dark", sw: 4 },
        { t: "path", d: "M28 27L12 68M28 27L44 68M132 27L116 68M132 27L148 68", stroke: "dark", sw: 2 },
        { t: "rect", x: 17, y: 47, w: 22, h: 21, round: 2, fill: "dark" },
        { t: "text", x: 28, y: 63, s: "x", size: 17, fill: "white", italic: true },
        { t: "circle", x: 124, y: 62, r: 6, fill: "soft", stroke: "dark", sw: 1.5 },
        { t: "circle", x: 140, y: 62, r: 6, fill: "soft", stroke: "dark", sw: 1.5 },
        { t: "circle", x: 132, y: 51, r: 6, fill: "soft", stroke: "dark", sw: 1.5 },
        { t: "path", d: "M6 68H50Q46 83 28 83T6 68Z", fill: "main" },
        { t: "path", d: "M110 68H154Q150 83 132 83T110 68Z", fill: "main" },
      ],
    },
  },
  {
    track: "Maths: Operations on sets",
    cover: {
      shapes: [
        { t: "circle", x: 57, y: 60, r: 42, fill: "soft" },
        { t: "circle", x: 103, y: 60, r: 42, fill: "soft" },
        { t: "path", d: "M80 24.9A42 42 0 0 1 80 95.1A42 42 0 0 1 80 24.9Z", fill: "main" },
        { t: "circle", x: 57, y: 60, r: 42, stroke: "dark", sw: 3 },
        { t: "circle", x: 103, y: 60, r: 42, stroke: "dark", sw: 3 },
        { t: "text", x: 37, y: 67, s: "A", size: 22, fill: "dark" },
        { t: "text", x: 123, y: 67, s: "B", size: 22, fill: "dark" },
      ],
    },
  },
  {
    track: "Hindi: a story about an illness",
    cover: {
      shapes: [
        { t: "path", d: "M80 98C60 82 36 86 14 92V28C38 20 62 22 80 36C98 22 122 20 146 28V92C124 86 100 82 80 98Z", fill: "white", stroke: "dark", sw: 4 },
        { t: "line", x1: 80, y1: 36, x2: 80, y2: 98, stroke: "dark", sw: 3 },
        { t: "text", x: 47, y: 68, s: "अ", size: 34, fill: "dark" },
        { t: "path", d: "M104 76L119 46Q122 34 113 34T107 46L122 76", stroke: "main", sw: 7 },
      ],
    },
  },
  {
    track: "History: The Industrial Revolution",
    cover: {
      shapes: [
        { t: "circle", x: 50, y: 20, r: 9, fill: "soft" },
        { t: "circle", x: 68, y: 15, r: 7, fill: "soft" },
        { t: "path", d: "M30 32H48L45 52H33Z", fill: "dark" },
        { t: "rect", x: 22, y: 50, w: 76, h: 30, round: 8, fill: "main", stroke: "dark", sw: 4 },
        { t: "rect", x: 92, y: 28, w: 46, h: 58, fill: "main", stroke: "dark", sw: 4 },
        { t: "rect", x: 102, y: 38, w: 26, h: 18, round: 2, fill: "white", stroke: "dark", sw: 3 },
        { t: "line", x1: 86, y1: 27, x2: 144, y2: 27, stroke: "dark", sw: 6 },
        { t: "path", d: "M22 82L8 98H30Z", fill: "dark" },
        { t: "line", x1: 24, y1: 84, x2: 138, y2: 84, stroke: "dark", sw: 5 },
        { t: "circle", x: 44, y: 94, r: 12, fill: "soft", stroke: "dark", sw: 4 },
        { t: "circle", x: 74, y: 94, r: 12, fill: "soft", stroke: "dark", sw: 4 },
        { t: "circle", x: 116, y: 89, r: 17, fill: "soft", stroke: "dark", sw: 4 },
        { t: "line", x1: 44, y1: 94, x2: 116, y2: 94, stroke: "dark", sw: 4 },
        { t: "line", x1: 6, y1: 109, x2: 152, y2: 109, stroke: "dark", sw: 4 },
      ],
    },
  },
  {
    track: "Civics: How we vote",
    cover: {
      shapes: [
        { t: "path", d: "M58 10H102V58H58Z", fill: "white", stroke: "dark", sw: 4 },
        { t: "path", d: "M69 32L77 41L92 21", stroke: "main", sw: 6 },
        { t: "path", d: "M34 52H126L138 66H22Z", fill: "soft", stroke: "dark", sw: 4 },
        { t: "rect", x: 52, y: 55, w: 56, h: 6, round: 3, fill: "dark" },
        { t: "rect", x: 22, y: 66, w: 116, h: 46, fill: "main", stroke: "dark", sw: 4 },
      ],
    },
  },
];

/** The sample track: the sun, three orbits, and planets, one with a ring. */
export const solarSystemCover: Cover = {
  shapes: [
    { t: "circle", x: 27, y: 60, r: 23, fill: "yellow" },
    { t: "path", d: "M50 8Q76 60 50 112", stroke: "soft", sw: 2.5 },
    { t: "path", d: "M80 8Q106 60 80 112", stroke: "soft", sw: 2.5 },
    { t: "path", d: "M116 8Q142 60 116 112", stroke: "soft", sw: 2.5 },
    { t: "circle", x: 61, y: 40, r: 7, fill: "dark" },
    { t: "circle", x: 90, y: 80, r: 11, fill: "main", stroke: "dark", sw: 2.5 },
    { t: "circle", x: 128, y: 50, r: 16, fill: "main", stroke: "dark", sw: 2.5 },
    { t: "path", d: "M113 55C98 65 104 68 128 59C152 50 158 41 143 44", stroke: "dark", sw: 4 },
  ],
};
