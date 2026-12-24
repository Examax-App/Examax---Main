import type { Difficulty, ExamTag, SubjectId } from "@/lib/dashboard/types";

/*
 * A question, and the template that makes it.
 *
 * PLACEHOLDER CONTENT — the platform will serve original CKE tasks,
 * unchanged and with their source (PRODUCT.md). Until that bank exists the
 * dashboard runs on sample questions written for this preview: each says so
 * where a CKE task would name its paper, and none is presented as CKE's.
 *
 * Maths templates take a seeded random source, so "Daj inny przykład"
 * (fullPlatform.md §24) can make a new question on the same concept at the
 * same difficulty, with different numbers: seed 0 is the question as first
 * shown, every later seed a variant of it.
 */

export type FormulaId =
  | "percent"
  | "powers"
  | "short_mult"
  | "log"
  | "delta"
  | "roots"
  | "vertex"
  | "canonical"
  | "linear"
  | "arith"
  | "geo"
  | "trig"
  | "trig_values"
  | "pythagoras"
  | "areas"
  | "circle"
  | "coords"
  | "solids"
  | "stats"
  | "prob"
  | "derivative";

/** A function the question draws, for the interactive graph (§20). */
export type GraphSpec = {
  fn: (x: number) => number;
  /** The formula as the legend shows it: "f(x) = x² − 4x + 3". */
  label: string;
  domain: [number, number];
  range: [number, number];
  /** Named points: roots, the vertex, an intercept. */
  points?: Array<{ x: number; y: number; label: string }>;
};

export type QuestionKind = "choice" | "numeric" | "text" | "open";

export type QuestionBody = {
  prompt: string;
  /** Rozumienie ze słuchu: the recording's script, read aloud by the browser in the preview ("nagranie przykładowe"), twice at most as in the exam; a CKE task plays CKE's own recording (`audioUrl`) instead. */
  listening?: { transcript: string; lang: "en-GB" | "pl-PL"; audioUrl?: string };
  /** Extra lines under the prompt: a data set, a fragment of text. */
  data?: string[];
  graph?: GraphSpec;
  kind: QuestionKind;
  /** For `choice`, the options in display order. */
  choices?: string[];
  /**
   * For `choice` with several parts (a CKE true/false or matching task): per part its label and statement,
   * then the same option rows. The answer is the parts' letters joined by ";" ("P;F;P").
   */
  parts?: Array<{ label: string; statement?: string; options: Array<{ letter: string; text?: string }> }>;
  /** For `choice`: more than one option may be picked; the answer is the letters in order ("AC"). */
  multi?: boolean;
  /** A CKE task from the bank (lib/dashboard/bank/cke.ts): its source, figures and, once revealed, CKE's key and Examax's explanation. */
  cke?: import("@/lib/dashboard/bank/cke").CkeInfo;
  /**
   * The expected answer. `choice`: the letter. `numeric`: the value, or
   * several separated by ";" when order does not matter. `text`: accepted
   * forms separated by "|". `open`: a model answer, shown after submitting.
   */
  answer: string;
  /** `open`: groups of word stems; every group found earns its criterion's points. */
  keywords?: string[][];
  /**
   * `open`: the marking scheme, as CKE's key sets it — one criterion per
   * keyword group, in the same order, with its points (they add up to the
   * question's) and, for a miss, what the answer lacks.
   */
  criteria?: Array<{ name: string; points: number; miss: string }>;
  unit?: string;
  hints: [string, string, string];
  solution: string[];
  /** Why each step of `solution` holds, one short line per step (same length). Only where written; never invented for a CKE task. */
  why?: string[];
  /** Common mistakes, shown after a miss on an open task as "Częsty błąd" (we can't know which one the student made). */
  mistakes: string[];
  /** A closed task's line per wrong option, keyed by the option's letter: after a miss, only the chosen option's line shows. */
  optionMistakes?: Record<string, string>;
  /** The explanation's "Następnym razem": one concrete approach to use on the next task like this one. */
  nextTime?: string;
  /**
   * The explanation's "Podobny przykład": a parallel task, worked step by step. Written by hand where the
   * template can't make one; a template that draws its own numbers gets it from another seed (bank `exampleFor`).
   */
  example?: { prompt: string; steps: string[] };
  /** Where the task comes from: Examax's own sample ("sample", the default) or an original CKE task, cited under its header. */
  source?: { kind: "sample" } | { kind: "cke"; session: string; task: number; url?: string };
  /** "Wyjaśnij z AI": the same idea said differently, with an example. */
  ai: string;
};

export type QuestionTemplate = {
  /** Stable id; a generated variant is `${id}~${seed}`. */
  id: string;
  subject: SubjectId;
  /** The topic's name as the curriculum lists it. */
  topic: string;
  concept: string;
  difficulty: Difficulty;
  exams: ExamTag[];
  points: number;
  formulas?: FormulaId[];
  make: (rng: Rng) => QuestionBody;
  /** Whether new numbers make a new question (maths); otherwise a sibling is picked. */
  variable?: boolean;
};

export type Question = QuestionBody & Omit<QuestionTemplate, "make" | "topic"> & {
  topicId: string;
  /**
   * Every curriculum topic the task counts for (a CKE task's `task_topics`, the same as the server's mastery);
   * `topicId` is the first. Omitted: `topicId` alone.
   */
  topicIds?: string[];
  topicName: string;
  seed: number;
  /** The template this question was made from. */
  base: string;
};

/* ── Random source ───────────────────────────────────────────────────────── */

export type Rng = {
  int: (min: number, max: number) => number;
  pick: <T>(items: readonly T[]) => T;
  shuffle: <T>(items: readonly T[]) => T[];
  /** Whether this is the question as first shown (seed 0). */
  first: boolean;
};

function hash(value: string) {
  let h = 2166136261;
  for (let index = 0; index < value.length; index++) {
    h ^= value.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 — small, fast and the same in every browser. */
export function rngFor(id: string, seed: number): Rng {
  let state = (hash(id) + seed * 0x9e3779b9) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    shuffle: (items) => {
      const copy = [...items];
      for (let index = copy.length - 1; index > 0; index--) {
        const swap = Math.floor(next() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
      }
      return copy;
    },
    first: seed === 0,
  };
  return rng;
}

/* ── Formatting ──────────────────────────────────────────────────────────── */

const SUPERSCRIPT: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const SUBSCRIPT: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };

export const sup = (value: number | string) => String(value).replace(/[-0-9]/g, (char) => SUPERSCRIPT[char]);
export const sub = (value: number | string) => String(value).replace(/[0-9]/g, (char) => SUBSCRIPT[char]);

/** A number the Polish way: a minus sign, a decimal comma. */
export function num(value: number) {
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded).replace("-", "−").replace(".", ",");
}

/** "+ 3", "− 3" — a signed term after another. */
export function signed(value: number) {
  return value < 0 ? `− ${num(-value)}` : `+ ${num(value)}`;
}

/** A coefficient before x: "", "−", "3", "−3". */
export function coef(value: number) {
  if (value === 1) return "";
  if (value === -1) return "−";
  return num(value);
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

/** A fraction in lowest terms: "3/4", "−1/2", "2". */
export function frac(numerator: number, denominator: number) {
  const divisor = gcd(numerator, denominator) || 1;
  let top = numerator / divisor;
  let bottom = denominator / divisor;
  if (bottom < 0) {
    top = -top;
    bottom = -bottom;
  }
  return bottom === 1 ? num(top) : `${num(top)}/${bottom}`;
}

/** The choice letters, A–D. */
export const LETTERS = ["A", "B", "C", "D"] as const;

/**
 * Lays out a choice question: the correct option and its distractors,
 * shuffled by the question's own seed (so a question always shows the same
 * order), with the letter the correct one landed on.
 */
export function choices(rng: Rng, correct: string, distractors: string[]): { choices: string[]; answer: string } {
  const unique = Array.from(new Set(distractors.filter((option) => option !== correct))).slice(0, 3);
  const options = rng.shuffle([correct, ...unique]);
  return { choices: options, answer: LETTERS[options.indexOf(correct)] };
}
