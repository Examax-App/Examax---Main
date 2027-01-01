import { topicIdFor } from "@/lib/dashboard/curriculum";
import { bankIdsOf, ckeQuestion, isCkeTask } from "@/lib/dashboard/bank/cke";
import { ENGLISH_TEMPLATES } from "@/lib/dashboard/bank/english";
import { MATH_TEMPLATES } from "@/lib/dashboard/bank/math";
import { POLISH_TEMPLATES } from "@/lib/dashboard/bank/polish";
import { rngFor, type FormulaId, type Question, type QuestionTemplate } from "@/lib/dashboard/bank/types";
import type { Difficulty, SubjectId } from "@/lib/dashboard/types";

export type { FormulaId, GraphSpec, Question } from "@/lib/dashboard/bank/types";

/*
 * The question bank: every template, a lookup that turns an id into a
 * question (a variant's id carries its seed, so it is rebuilt rather than
 * stored), grading, and the formula sheet the practice and simulation
 * panels open (§20, "Formula Panel").
 */

export const TEMPLATES: QuestionTemplate[] = [...MATH_TEMPLATES, ...POLISH_TEMPLATES, ...ENGLISH_TEMPLATES];

const BY_ID: Record<string, QuestionTemplate> = Object.fromEntries(TEMPLATES.map((template) => [template.id, template]));

const CACHE = new Map<string, Question>();

/** A question by its id — `m-vertex` for the first, `m-vertex~3` for a variant. */
export function getQuestion(id: string): Question | null {
  const fromBank = ckeQuestion(id);
  if (fromBank) return fromBank;
  // Official CKE tasks only: in production a sample task's id is an unknown task, whoever asks.
  return process.env.NODE_ENV === "production" ? null : sampleQuestion(id);
}

/**
 * A question of a known practice or exam, as its own session has it: its hints and its solution, never another session's.
 * While it runs, a task only another session holds is not here yet (null: it is fetched). Once it is over, a task
 * this browser no longer has for it is drawn from any session; one never reached in it stays without its text.
 */
export function questionOf(owner: { bankSessionId?: string; status: string }, id: string): Question | null {
  if (!owner.bankSessionId || !isCkeTask(id)) return getQuestion(id);
  return ckeQuestion(id, owner.bankSessionId) ?? (owner.status === "in_progress" || bankIdsOf(id, owner.bankSessionId) ? null : getQuestion(id));
}

function sampleQuestion(id: string): Question | null {
  const cached = CACHE.get(id);
  if (cached) return cached;
  const [base, seedPart] = id.split("~");
  const template = BY_ID[base];
  if (!template) return null;
  const seed = seedPart ? Number(seedPart) : 0;
  const body = template.make(rngFor(base, seed));
  const { make: _make, topic, ...meta } = template;
  void _make;
  const question: Question = { ...meta, ...body, topicId: topicIdFor(template.subject, topic), topicName: topic, seed, base, id };
  CACHE.set(id, question);
  return question;
}

/** How far past a question's own seed its worked example is drawn, so the two never share numbers. */
const EXAMPLE_SEED = 7919;

/**
 * The explanation's "Podobny przykład": the question's own `example` when it was written by hand, or —
 * for a template that draws its numbers — the same task with other numbers and its worked steps.
 * Null where neither exists (most Polish and English tasks).
 */
export function exampleFor(question: Question): { prompt: string; steps: string[] } | null {
  if (question.example) return question.example;
  const template = BY_ID[question.base];
  if (!template?.variable) return null;
  for (let tries = 0; tries < 6; tries++) {
    const body = template.make(rngFor(question.base, question.seed + EXAMPLE_SEED + tries));
    if (body.prompt === question.prompt || !body.solution.length) continue;
    // A choice task's stem stops before its options ("… jest równa"); the steps carry the answer.
    const open = !/[.?!:]$/.test(body.prompt.trim());
    const graph = body.graph ? ` (${body.graph.label})` : "";
    return { prompt: `${body.prompt.trim()}${graph}${open ? " …" : ""}`, steps: body.solution };
  }
  return null;
}

/** Every first-seed question, for building practices and stats. */
export function allQuestions(): Question[] {
  return TEMPLATES.map((template) => sampleQuestion(template.id)!);
}

export function questionsFor(subject: SubjectId): Question[] {
  return allQuestions().filter((question) => question.subject === subject);
}

/** Topics the bank can build practice for, by subject. */
export function coveredTopics(subject?: SubjectId): Set<string> {
  return new Set(allQuestions().filter((question) => !subject || question.subject === subject).map((question) => question.topicId));
}

const DIFFICULTY_RANK: Record<Exclude<Difficulty, "mixed">, number> = { easy: 0, medium: 1, hard: 2, advanced: 3 };

/** How far apart two levels are; "mixed" is as close to every level as any other. */
export function difficultyDistance(a: Difficulty, b: Difficulty) {
  if (a === "mixed" || b === "mixed") return 0;
  return Math.abs(DIFFICULTY_RANK[a] - DIFFICULTY_RANK[b]);
}

/**
 * "Daj inny przykład" (§24): the same concept at the same difficulty with
 * different numbers when the template can draw them; otherwise another
 * question on the same topic the student has not had in this session.
 */
export function similarQuestion(question: Question, used: string[]): Question | null {
  // A CKE task never gets an invented sample-bank sibling; the bank's own pick isn't wired yet.
  if (question.cke) return null;
  const template = BY_ID[question.base];
  if (template?.variable) {
    for (let seed = question.seed + 1; seed < question.seed + 40; seed++) {
      const id = `${question.base}~${seed}`;
      if (!used.includes(id)) return getQuestion(id);
    }
  }
  const sibling = allQuestions().find((candidate) => candidate.topicId === question.topicId && candidate.base !== question.base && !used.some((id) => id.split("~")[0] === candidate.base));
  return sibling ?? null;
}

/* ── Grading ─────────────────────────────────────────────────────────────── */

/** A number from what a student typed: "1,5", "−3", "3/4", "12 cm". */
export function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/[−–]/g, "-").replace(/\s+/g, "").replace(/[a-ząćęłńóśźż°²³%]+$/i, "").replace(",", ".");
  if (!cleaned) return null;
  const fraction = cleaned.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if (fraction) {
    const bottom = Number(fraction[2]);
    return bottom === 0 ? null : Number(fraction[1]) / bottom;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function normalizeText(raw: string) {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[.,!?;:„”"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 + Math.abs(b) * 1e-4;

export type Grade = { correct: boolean; points: number; /** For open answers: how many of the expected ideas were found. */ matched?: number; of?: number; /** A CKE open answer: recorded, waiting for CKE's marking, never scored here. */ pending?: boolean };

export function grade(question: Question, value: string): Grade {
  const max = question.points;
  // A CKE open answer is never graded here: it waits for CKE's marking (no keywords, no points).
  if (question.cke && question.kind === "open") return { correct: false, points: 0, pending: true };
  if (question.parts) {
    // Per part, as the bank grades true/false and matching: all right is full marks; CKE's partial rule otherwise.
    const given = value.split(";");
    const expected = question.answer.split(";");
    const right = expected.filter((letter, index) => letter && given[index] === letter).length;
    if (expected.length && right === expected.length) return { correct: true, points: max };
    const partial = (question.cke?.partial ?? []).filter((rule) => right >= rule.min_correct).reduce((best, rule) => Math.max(best, rule.points), 0);
    return { correct: false, points: Math.min(partial, max) };
  }
  if (question.multi) {
    const given = [...new Set(value)];
    const expected = [...new Set(question.answer)];
    const right = given.filter((letter) => expected.includes(letter)).length;
    if (right === expected.length && given.length === expected.length) return { correct: true, points: max };
    // CKE's partial rule, as the bank grades it: never for more letters than the task asks for.
    const partial = given.length > expected.length ? 0 : (question.cke?.partial ?? []).filter((rule) => right >= rule.min_correct).reduce((best, rule) => Math.max(best, rule.points), 0);
    return { correct: false, points: Math.min(partial, max) };
  }
  if (question.kind === "choice") {
    const correct = value === question.answer;
    return { correct, points: correct ? max : 0 };
  }
  if (question.kind === "numeric") {
    const expected = question.answer.split(";").map((part) => parseNumber(part)!);
    const given = value
      .split(/;|\bi\b|\boraz\b/)
      .map((part) => parseNumber(part))
      .filter((part): part is number => part !== null);
    if (given.length !== expected.length) return { correct: false, points: 0 };
    const remaining = [...expected];
    for (const number of given) {
      const index = remaining.findIndex((candidate) => close(number, candidate));
      if (index === -1) return { correct: false, points: 0 };
      remaining.splice(index, 1);
    }
    return { correct: true, points: max };
  }
  if (question.kind === "text") {
    const correct = question.answer.split("|").some((form) => normalizeText(form) === normalizeText(value));
    return { correct, points: correct ? max : 0 };
  }
  // Open answers: the ideas the model answer expects, found by their stems — each worth its criterion's points when the task has a marking scheme.
  const text = value.toLowerCase();
  const groups = question.keywords ?? [];
  const found = groups.map((stems) => stems.some((stem) => text.includes(stem)));
  const matched = found.filter(Boolean).length;
  const ratio = groups.length ? matched / groups.length : 0;
  const long = value.trim().length >= 15;
  const scheme = question.criteria?.length === groups.length;
  const earned = scheme ? found.reduce((sum, hit, index) => sum + (hit ? question.criteria![index].points : 0), 0) : Math.round(ratio * max);
  // Under a marking scheme an answer is right only with every criterion met; less is "Częściowo", as CKE's key would have it.
  return { correct: long && (scheme ? earned >= max : ratio >= 0.66), points: long ? earned : 0, matched, of: groups.length };
}

/** One criterion of an open answer's marking, as the "Ocena" card shows it. */
export type CriterionMark = { name: string; points: number; max: number; /** The student's own words that earned it. */ quote: string | null; miss: string };

/**
 * An open answer held against the task's marking scheme, criterion by
 * criterion: whether it earned each one, and the words of the answer that
 * did — the phrase around the stem that matched — or what it lacks.
 * PLACEHOLDER for the model's marking; the stems are the same `grade` reads.
 */
export function assess(question: Question, value: string): CriterionMark[] {
  const text = value.toLowerCase();
  const long = value.trim().length >= 15;
  const groups = question.keywords ?? [];
  return groups.map((stems, index) => {
    const criterion = question.criteria?.[index];
    const max = criterion?.points ?? Math.max(1, Math.round(question.points / Math.max(groups.length, 1)));
    const stem = long ? stems.find((candidate) => text.includes(candidate)) : undefined;
    let quote: string | null = null;
    if (stem) {
      const at = text.indexOf(stem);
      // The words the stem sits in, from the start of the first to the end of the last: enough to recognise, short enough for one line.
      const start = Math.max(0, value.lastIndexOf(" ", at) + 1);
      const end = value.indexOf(" ", at + stem.length);
      quote = value.slice(start, end === -1 ? value.length : end).replace(/[.,;:!?]+$/, "").trim();
    }
    return { name: criterion?.name ?? `Kryterium ${index + 1}`, points: stem ? max : 0, max, quote, miss: criterion?.miss ?? "" };
  });
}

/** Whether an answer field holds something worth submitting. */
export function canSubmit(question: Question, value: string) {
  // Every part answered.
  if (question.parts) return value.split(";").length === question.parts.length && value.split(";").every(Boolean);
  if (question.kind === "choice") return value.length > 0;
  if (question.kind === "numeric") return value.split(";").every((part) => parseNumber(part) !== null) && value.trim().length > 0;
  return value.trim().length > 0;
}

/** The expected answer as a student should read it. */
export function displayAnswer(question: Question): string {
  // "1: P, 2: F" / "1.1: E, 1.2: D" — a label's own dot dropped, so the line never reads as a numbered list.
  if (question.parts) return question.answer.split(";").map((letter, index) => `${(question.parts![index]?.label ?? `${index + 1}`).replace(/\.$/, "")}: ${letter}`).join(", ");
  if (question.multi) return question.answer.split("").join(", ");
  if (question.kind === "choice" && question.cke) return `${question.answer}. ${question.choices?.["ABCDEFGH".indexOf(question.answer)] ?? ""}`;
  if (question.kind === "choice") return `${question.answer}. ${question.choices?.["ABCD".indexOf(question.answer)] ?? ""}`;
  if (question.kind === "numeric") return question.answer.split(";").join(" i ") + (question.unit ? ` ${question.unit}` : "");
  if (question.kind === "text") return question.answer.split("|")[0];
  return question.answer;
}

/* ── Formula sheet ───────────────────────────────────────────────────────── */

export const FORMULAS: Record<FormulaId, { title: string; lines: string[] }> = {
  percent: { title: "Procenty", lines: ["p% liczby a = p/100 · a", "Podwyżka o p%: a · (1 + p/100)", "Obniżka o p%: a · (1 − p/100)"] },
  powers: { title: "Potęgi", lines: ["aᵐ · aⁿ = aᵐ⁺ⁿ", "aᵐ : aⁿ = aᵐ⁻ⁿ", "(aᵐ)ⁿ = aᵐⁿ", "√(a · b) = √a · √b"] },
  short_mult: { title: "Wzory skróconego mnożenia", lines: ["(a + b)² = a² + 2ab + b²", "(a − b)² = a² − 2ab + b²", "a² − b² = (a − b)(a + b)"] },
  log: { title: "Logarytmy", lines: ["logₐ b = c ⇔ aᶜ = b", "logₐ x + logₐ y = logₐ (x · y)", "logₐ x − logₐ y = logₐ (x / y)", "logₐ xⁿ = n · logₐ x"] },
  delta: { title: "Wyróżnik", lines: ["Δ = b² − 4ac", "Δ > 0: dwa pierwiastki", "Δ = 0: jeden pierwiastek", "Δ < 0: brak pierwiastków"] },
  roots: { title: "Pierwiastki trójmianu", lines: ["x₁ = (−b − √Δ) / 2a", "x₂ = (−b + √Δ) / 2a", "x₁ + x₂ = −b/a, x₁ · x₂ = c/a"] },
  vertex: { title: "Wierzchołek paraboli", lines: ["W = (p, q)", "p = −b / 2a", "q = −Δ / 4a"] },
  canonical: { title: "Postać kanoniczna", lines: ["f(x) = a(x − p)² + q"] },
  linear: { title: "Funkcja liniowa", lines: ["y = ax + b", "a = (y₂ − y₁) / (x₂ − x₁)", "Równoległe: a₁ = a₂", "Prostopadłe: a₁ · a₂ = −1"] },
  arith: { title: "Ciąg arytmetyczny", lines: ["aₙ = a₁ + (n − 1)r", "Sₙ = (a₁ + aₙ) / 2 · n"] },
  geo: { title: "Ciąg geometryczny", lines: ["aₙ = a₁ · qⁿ⁻¹", "Sₙ = a₁ · (1 − qⁿ) / (1 − q), q ≠ 1"] },
  trig: { title: "Trygonometria", lines: ["sin α = a / c", "cos α = b / c", "tg α = a / b", "sin² α + cos² α = 1"] },
  trig_values: { title: "Wartości funkcji", lines: ["sin 30° = 1/2, cos 30° = √3/2", "sin 45° = cos 45° = √2/2", "sin 60° = √3/2, cos 60° = 1/2", "tg 30° = √3/3, tg 45° = 1, tg 60° = √3"] },
  pythagoras: { title: "Twierdzenie Pitagorasa", lines: ["a² + b² = c²", "Przekątna prostokąta: d = √(a² + b²)"] },
  areas: { title: "Pola figur", lines: ["Trójkąt: P = a · h / 2", "Prostokąt: P = a · b", "Trapez: P = (a + b) · h / 2"] },
  circle: { title: "Koło i okrąg", lines: ["Pole: P = πr²", "Obwód: L = 2πr"] },
  coords: { title: "Układ współrzędnych", lines: ["Środek odcinka: ((x₁ + x₂)/2, (y₁ + y₂)/2)", "|AB| = √((x₂ − x₁)² + (y₂ − y₁)²)"] },
  solids: { title: "Bryły", lines: ["Graniastosłup: V = Pp · H", "Sześcian: V = a³, P = 6a²", "Ostrosłup: V = 1/3 · Pp · H"] },
  stats: { title: "Statystyka", lines: ["Średnia: suma wartości / ich liczba", "Mediana: środkowa wartość po uporządkowaniu", "Dominanta: wartość występująca najczęściej"] },
  prob: { title: "Prawdopodobieństwo", lines: ["P(A) = |A| / |Ω|", "P(A′) = 1 − P(A)", "0 ≤ P(A) ≤ 1"] },
  derivative: { title: "Pochodna", lines: ["(xⁿ)′ = n · xⁿ⁻¹", "(c · f)′ = c · f′", "Styczna w x₀: y = f′(x₀)(x − x₀) + f(x₀)"] },
};

/** The formula sheet sections a set of questions needs, in sheet order. */
export function formulasFor(questions: Question[]): FormulaId[] {
  const wanted = new Set(questions.flatMap((question) => question.formulas ?? []));
  return (Object.keys(FORMULAS) as FormulaId[]).filter((id) => wanted.has(id));
}
