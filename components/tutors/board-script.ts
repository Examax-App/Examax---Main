import type { StudentKey } from "@/components/tutors/data";

/*
 * The three lessons on the board, as data: when things happen in each, and
 * every pen stroke of the first with its author and its moment, laid out for
 * three widths. The strokes were drawn for this page, point by point; `curve`
 * rounds them into a line.
 */

/** Seconds into a lesson: Marta presses Dodaj, the student answers, everything is wiped, the next lesson starts. `finished` is the still picture. */
export type Script = { who: StudentKey; topic: string; about: string; add: number; answer: number; finished: number; wipe: number; end: number };
export const SCRIPTS: Script[] = [
  {
    who: "kacper",
    topic: "Twierdzenie Pitagorasa",
    about: "Marta rysuje trójkąt prostokątny o bokach 3 i 4, Kacper oblicza, że c = 5, a potem odpowiada na pytanie quizu.",
    add: 14.3,
    answer: 17.6,
    finished: 19,
    wipe: 21.2,
    end: 22.4,
  },
  {
    who: "maja",
    topic: "Pan Tadeusz",
    about: "Marta zaznacza w inwokacji apostrofę, Maja podkreśla porównanie, a potem odpowiada na pytanie quizu.",
    add: 9.8,
    answer: 13.4,
    finished: 15,
    wipe: 18.4,
    end: 19.6,
  },
  {
    who: "zuzanna",
    topic: "E-mail",
    about: "Marta zakreśla błąd w e-mailu po angielsku, Zuzanna go poprawia, a potem odpowiada na pytanie quizu.",
    add: 9.8,
    answer: 13.4,
    finished: 15,
    wipe: 18.4,
    end: 19.6,
  },
];
/** After Dodaj: the menu opens, Quiz is picked, its card lands. */
export const MENU_AFTER = 0.1;
export const PICK_AFTER = 1.1;
export const CARD_AFTER = 1.2;

export type Who = "marta" | "student";
export type Stroke = { who: Who; d: string; from: number; to: number };
type Point = readonly [number, number];

/** A line through the points, rounded between them. A point given twice stays a corner. */
export function curve(points: readonly Point[]) {
  const n = (value: number) => Math.round(value * 10) / 10;
  if (points.length < 3) return `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}`;
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let index = 1; index < points.length - 1; index++) {
    const [x, y] = points[index];
    const [nx, ny] = points[index + 1];
    const last = index === points.length - 2;
    d += `Q${n(x)} ${n(y)} ${n(last ? nx : (x + nx) / 2)} ${n(last ? ny : (y + ny) / 2)}`;
  }
  return d;
}

/* One character each in a 10 × 16 box; more than one list when the pen is lifted. */
const HAND: Record<string, Point[][]> = {
  "2": [[[1, 4.4], [2.4, 0.6], [7.6, 0.4], [8, 5.4], [1, 15.6], [1, 15.6], [9.2, 15.1]]],
  "3": [[[1, 2.2], [3.6, -0.2], [8.6, 0.8], [7.8, 6], [3.6, 7.2], [3.6, 7.2], [9.6, 7.6], [9, 15], [4, 16.6], [0.6, 13.8]]],
  "4": [[[6.2, 0], [0.6, 10.4], [0.6, 10.4], [9.8, 9.9]], [[7.2, 5.6], [6.7, 16.2]]],
  "5": [[[8.6, 0.4], [2, 0.8], [2, 0.8], [1.3, 7], [1.3, 7], [6, 4.8], [10, 8.6], [8, 15.4], [3, 16.8], [0.3, 13.9]]],
  "+": [[[1, 8.6], [9, 8.2]], [[5.1, 4.4], [4.8, 12.7]]],
  "=": [[[1, 6.6], [9, 6.1]], [[1, 11], [9, 10.5]]],
  i: [[[5, 6], [4.8, 15.4]], [[5, 1.6], [5.2, 2.3]]],
  n: [[[2, 6], [1.9, 15.6], [1.9, 15.6], [2.4, 9], [6, 5.4], [8.6, 8.4], [8.4, 15.6]]],
  g: [[[8.4, 7.4], [5.4, 5.2], [1.4, 8], [2, 13.4], [5.6, 14.2], [8.4, 10.6], [8.4, 6.8], [8.4, 6.8], [8.5, 18], [5, 21.6], [1.2, 19.6]]],
  c: [[[8.2, 7.4], [5.6, 4.6], [1.2, 7], [0.8, 13.4], [5, 17], [8.8, 13.6]]],
};

export type Layout = {
  width: number;
  height: number;
  /** The triangle's top, right-angled and far corner. */
  corners: [Point, Point, Point];
  labels: { three: Point; four: Point; c: Point; scale: number };
  sum: Point;
  answer: Point;
  scale: number;
  quiz: Point;
  rest: Record<Who, Point>;
};

export const WIDE: Layout = {
  width: 1080,
  height: 552,
  corners: [[190, 92], [188, 372], [560, 374]],
  labels: { three: [140, 212], four: [352, 398], c: [394, 180], scale: 2.3 },
  sum: [640, 92],
  answer: [640, 186],
  scale: 3,
  quiz: [640, 296],
  rest: { marta: [470, 210], student: [900, 200] },
};
export const MID: Layout = {
  width: 700,
  height: 540,
  corners: [[150, 54], [149, 262], [425, 263]],
  labels: { three: [108, 142], four: [270, 282], c: [304, 116], scale: 1.8 },
  sum: [452, 64],
  answer: [452, 136],
  scale: 2.1,
  quiz: [360, 316],
  rest: { marta: [380, 150], student: [620, 200] },
};
export const TALL: Layout = {
  width: 358,
  height: 456,
  corners: [[74, 22], [73, 160], [257, 161]],
  labels: { three: [44, 80], four: [154, 172], c: [176, 62], scale: 1.45 },
  sum: [26, 218],
  answer: [238, 218],
  scale: 1.7,
  quiz: [20, 268],
  rest: { marta: [200, 60], student: [290, 96] },
};

/** A word written by hand, each letter in its own 11 × 24 box beside the last. */
export function writeWord(word: string, from: number, seconds: number) {
  const parts = [...word].flatMap((letter, index) => HAND[letter].map((part) => part.map(([x, y]) => [x + index * 11, y] as const)));
  const each = seconds / parts.length;
  return parts.map((part, index) => ({ d: curve(part), from: from + index * each, to: from + (index + 0.8) * each }));
}

export function writeLesson(layout: Layout): Stroke[] {
  const strokes: Stroke[] = [];
  let clock = 0;
  const pull = (who: Who, points: readonly Point[], seconds: number, pause = 0.12) => {
    strokes.push({ who, d: curve(points), from: clock, to: clock + seconds });
    clock += seconds + pause;
  };
  const sign = (who: Who, name: string, [x, y]: Point, scale: number, seconds = 0.34) => {
    const parts = HAND[name];
    for (const part of parts) pull(who, part.map(([px, py]) => [x + px * scale, y + py * scale] as const), seconds / parts.length, 0.07);
  };

  const [top, corner, far] = layout.corners;
  const { labels, scale } = layout;
  clock = 0.8;
  const bow = (a: Point, b: Point, by: number): Point => [(a[0] + b[0]) / 2 + by, (a[1] + b[1]) / 2 + by];
  pull("marta", [top, bow(top, corner, 1.5), corner, corner, bow(corner, far, -1.5), far, far, bow(far, top, 2), [top[0] - 1, top[1] - 2]], 2.4, 0.3);
  const square = scale * 8;
  pull("marta", [[corner[0], corner[1] - square], [corner[0] + square, corner[1] - square], [corner[0] + square, corner[1] - square], [corner[0] + square, corner[1]]], 0.45, 0.4);
  sign("marta", "3", labels.three, labels.scale, 0.42);
  clock += 0.35;
  sign("marta", "4", labels.four, labels.scale, 0.46);
  clock += 0.35;
  sign("marta", "c", labels.c, labels.scale, 0.3);

  clock += 0.5;
  let x = layout.sum[0];
  for (const name of ["3", "^", "+", "4", "^", "=", "c", "^"]) {
    if (name === "^") {
      sign("student", "2", [x, layout.sum[1] - 6 * scale], scale * 0.55, 0.22);
      x += 9.5 * scale;
    } else {
      sign("student", name, [x, layout.sum[1]], scale, 0.32);
      x += (name === "+" || name === "=" ? 14.5 : 11.5) * scale;
    }
  }
  clock += 0.4;
  x = layout.answer[0];
  for (const name of ["c", "=", "5"]) {
    sign("student", name, [x, layout.answer[1]], scale, 0.36);
    if (name !== "5") x += (name === "=" ? 19 : 14.5) * scale;
  }

  clock += 0.35;
  const middle: Point = [x + 5 * scale, layout.answer[1] + 8 * scale];
  const ring = Array.from({ length: 17 }, (_, index): Point => {
    const turn = -1.9 + (index / 15) * Math.PI * 2;
    const wide = 1 + index * 0.006;
    return [middle[0] + Math.cos(turn) * 12.5 * scale * wide, middle[1] + Math.sin(turn) * 13.5 * scale * wide];
  });
  pull("marta", ring, 0.85);
  return strokes;
}

/** A hand's pace along one stroke: it sets off, slows in the bends and settles. */
export function pace(t: number) {
  const p = Math.min(1, Math.max(0, t));
  return p * p * (3 - 2 * p) * 0.55 + p * 0.45 + Math.sin(p * Math.PI * 4) * 0.022 * Math.sin(p * Math.PI);
}
