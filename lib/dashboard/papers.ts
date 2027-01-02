import { allQuestions, getQuestion } from "@/lib/dashboard/bank";
import type { PaperDTO } from "@/lib/dashboard/data/contract";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import type { SimulationAttempt, SubjectId } from "@/lib/dashboard/types";

/*
 * The papers a simulation can be sat on (fullPlatform.md §48–51), and what
 * each one holds. The session, subject, level and time follow CKE's own
 * papers; the time is the official one, and the timer keeps to it.
 *
 * PLACEHOLDER: until the platform serves the original CKE papers, a sitting
 * is assembled from the dashboard's sample questions (lib/dashboard/bank) —
 * one per topic the paper's exam covers, numbered differently for each
 * session — and the UI marks it as a sample. The points total is the sample
 * set's, not CKE's.
 */

export type Paper = {
  id: string;
  exam: "matura" | "e8";
  subject: SubjectId;
  level: "basic" | "extended" | null;
  session: string;
  minutes: number;
  /** Whether CKE allows the formula sheet ("Wybrane wzory matematyczne"). */
  formulaSheet: boolean;
  /** Whether CKE allows a simple calculator ("kalkulator prosty"): the matura's maths papers. */
  calculator: boolean;
  /** Distinguishes the sample sets of two sessions of the same paper. */
  seed: number;
  /**
   * Where the tasks come from. "sample": Examax's own sample tasks — the
   * paper is an "Arkusz próbny" with an Examax code and is never titled or
   * coded like a real CKE session. "cke": an original CKE paper, shown
   * with its real title and code and a source line on every task.
   */
  source: "sample" | "cke";
  /** A paper from the bank (`list_papers`): its published tasks and points. Its tasks come from the session it starts. */
  bank?: { taskCount: number; points: number; simulation: boolean };
  /** CKE's own code of a bank paper (`papers.cke_code`, "OMAP-100-2605"), printed as stored and never made up. */
  code?: string | null;
};

export const PAPERS: Paper[] = [
  { id: "mat-pp-2025", source: "sample", exam: "matura", subject: "math", level: "basic", session: "Maj 2025", minutes: 180, formulaSheet: true, calculator: true, seed: 0 },
  { id: "mat-pp-2024", source: "sample", exam: "matura", subject: "math", level: "basic", session: "Maj 2024", minutes: 180, formulaSheet: true, calculator: true, seed: 1 },
  { id: "mat-pp-2023", source: "sample", exam: "matura", subject: "math", level: "basic", session: "Maj 2023", minutes: 180, formulaSheet: true, calculator: true, seed: 2 },
  { id: "mat-pr-2025", source: "sample", exam: "matura", subject: "math", level: "extended", session: "Maj 2025", minutes: 180, formulaSheet: true, calculator: true, seed: 3 },
  { id: "pol-pp-2025", source: "sample", exam: "matura", subject: "polish", level: "basic", session: "Maj 2025", minutes: 240, formulaSheet: false, calculator: false, seed: 0 },
  { id: "ang-pp-2025", source: "sample", exam: "matura", subject: "english", level: "basic", session: "Maj 2025", minutes: 120, formulaSheet: false, calculator: false, seed: 0 },
  { id: "e8-mat-2025", source: "sample", exam: "e8", subject: "math", level: null, session: "Maj 2025", minutes: 125, formulaSheet: false, calculator: false, seed: 0 },
  { id: "e8-mat-2024", source: "sample", exam: "e8", subject: "math", level: null, session: "Maj 2024", minutes: 125, formulaSheet: false, calculator: false, seed: 1 },
  { id: "e8-pol-2025", source: "sample", exam: "e8", subject: "polish", level: null, session: "Maj 2025", minutes: 120, formulaSheet: false, calculator: false, seed: 0 },
  { id: "e8-ang-2025", source: "sample", exam: "e8", subject: "english", level: null, session: "Maj 2025", minutes: 90, formulaSheet: false, calculator: false, seed: 0 },
];

export const PAPER_BY_ID: Record<string, Paper> = Object.fromEntries(PAPERS.map((paper) => [paper.id, paper]));

/* ── Papers from the bank ────────────────────────────────────────────────── */

const MONTHS = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
const BANK_KEY = "examax:bank-papers:v1";
let bankLoaded = false;

/** A bank paper as the views' Paper: CKE's session ("Maj 2023"), its time and tools, its counts. */
export function paperFromDTO(dto: PaperDTO): Paper {
  const month = dto.heldOn ? MONTHS[Number(dto.heldOn.slice(5, 7)) - 1] : "Maj";
  return { id: dto.slug, source: "cke", exam: dto.exam, subject: dto.subject, level: dto.level, session: `${month ?? "Maj"} ${dto.year}`, minutes: dto.minutes, formulaSheet: dto.formulaSheet, calculator: dto.calculator, seed: 0, bank: { taskCount: dto.taskCount, points: dto.pointsTotal, simulation: dto.simulation }, code: dto.ckeCode };
}

/** The bank papers this browser has seen, back in PAPER_BY_ID (a sitting or its report can open before the list loads). */
function loadBankPapers() {
  if (bankLoaded || typeof window === "undefined") return;
  bankLoaded = true;
  try {
    for (const paper of JSON.parse(window.localStorage.getItem(BANK_KEY) ?? "[]") as Paper[]) PAPER_BY_ID[paper.id] ??= paper;
  } catch {
    // Nothing kept: the list brings them back.
  }
}
loadBankPapers();

const registered = new Set<() => void>();

/** Called after bank papers register: the store brings back sittings it kept hidden until their paper was known (SIT). */
export function onBankPapersRegistered(listener: () => void) {
  registered.add(listener);
}

// Papers read in another tab: known here too, or a sitting started there would stay hidden in this one (24 Dec 2026).
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== BANK_KEY || !event.newValue) return;
    bankLoaded = false;
    loadBankPapers();
    for (const listener of registered) listener();
  });
}

/** The bank's papers (`list_papers`), registered for the views and kept in this browser; returned as Papers. */
export function registerBankPapers(dtos: PaperDTO[]): Paper[] {
  loadBankPapers();
  const papers = dtos.map(paperFromDTO);
  for (const paper of papers) PAPER_BY_ID[paper.id] = paper;
  try {
    window.localStorage.setItem(BANK_KEY, JSON.stringify(Object.values(PAPER_BY_ID).filter((paper) => paper.bank)));
  } catch {
    // Kept in memory for this page.
  }
  for (const listener of registered) listener();
  return papers;
}

/** Whether the paper is only ever a training: a bank paper that isn't one of the exam's simulations (a trial, an older session). */
export const trainingOnly = (paper: Paper) => paper.bank?.simulation === false;

/** How many tasks the paper holds: the bank's published tasks, or the sample set's. */
export function paperTaskCount(paper: Paper) {
  return paper.bank ? paper.bank.taskCount : paperQuestionIds(paper).length;
}

/** The points on the paper: the bank's published tasks, or the sample set's. */
export function paperPointsTotal(paper: Paper) {
  return paper.bank ? paper.bank.points : paperQuestionIds(paper).reduce((sum, id) => sum + (getQuestion(id)?.points ?? 0), 0);
}

const SUBJECT_NAME: Record<SubjectId, string> = { math: "Matematyka", polish: "Język polski", english: "Język angielski" };

/** A sample paper's number among the samples of the same exam, subject and level — only for its Examax code (EXM-…-02), never its name. */
export function sampleNumber(paper: Paper) {
  return PAPERS.filter((candidate) => candidate.exam === paper.exam && candidate.subject === paper.subject && candidate.level === paper.level).indexOf(paper) + 1;
}

/**
 * Whether a paper can be shown at all. The sample papers are served only by
 * the local data source, i.e. outside development (lib/dashboard/data/
 * source.ts `DATA_SOURCE`); with the bank on, a sitting of one can only be
 * old sample history, so it stays hidden until real papers replace it.
 */
export function paperShown(paper: Paper | undefined): paper is Paper {
  return !!paper && (paper.source === "cke" || !BANK_MODE);
}

/** The paper's session as the student reads it: CKE's "Maj 2024" for an original paper; a sample paper has none of its own. */
export function paperSession(paper: Paper) {
  return paper.source === "cke" ? paper.session : "Arkusz próbny";
}

/**
 * Every paper's one name, wherever it is shown (the papers, the start sheet,
 * the sitting, history, the report, activity and the tutor's chips):
 * "Matura 2025 · maj · matematyka · poziom podstawowy",
 * "Egzamin ósmoklasisty 2025 · maj · matematyka". A sample paper has no
 * session, so none is made up: "Matura · matematyka · poziom podstawowy".
 */
export function paperName(paper: Paper) {
  const subject = SUBJECT_NAME[paper.subject].toLowerCase();
  const level = paper.exam === "e8" ? null : paper.level === "extended" ? "poziom rozszerzony" : paper.level === "basic" ? "poziom podstawowy" : null;
  if (paper.source === "sample") return [paper.exam === "e8" ? "Egzamin ósmoklasisty" : "Matura", subject, level].filter(Boolean).join(" · ");
  const [month, year] = paper.session.split(" ");
  return [`${paper.exam === "e8" ? "Egzamin ósmoklasisty" : "Matura"} ${year ?? month}`, year ? month.toLowerCase() : null, subject, level].filter(Boolean).join(" · ");
}

/**
 * The name in two parts, for a card that sets it on two lines (B12, 2026-11-20) instead of letting it wrap with a
 * stray "·": the exam and session ("Matura 2025 · maj"), then the subject and level ("matematyka · poziom podstawowy").
 */
export function paperNameParts(paper: Paper): [string, string] {
  const subject = SUBJECT_NAME[paper.subject].toLowerCase();
  const level = paper.exam === "e8" ? null : paper.level === "extended" ? "poziom rozszerzony" : paper.level === "basic" ? "poziom podstawowy" : null;
  const exam = paper.exam === "e8" ? "Egzamin ósmoklasisty" : "Matura";
  const [month, year] = paper.source === "sample" ? [] : paper.session.split(" ");
  const head = month ? [`${exam} ${year ?? month}`, year ? month.toLowerCase() : null].filter(Boolean).join(" · ") : exam;
  return [head, [subject, level].filter(Boolean).join(" · ")];
}

/**
 * The name on one short line, where a row has room for little more (the tutor's "+" › Zadanie): "Matura 2025 ·
 * matematyka PP", "Egzamin ósmoklasisty 2024 · polski". A paper this browser hasn't listed is read from its slug.
 */
export function paperShortName(slug: string, year?: number) {
  const paper = PAPER_BY_ID[slug];
  const exam = paper?.exam ?? (slug.startsWith("e8-") ? "e8" : "matura");
  const subject = paper?.subject ?? (/-mat(-|$)/.test(slug) ? "math" : /-pol(-|$)/.test(slug) ? "polish" : /-ang(-|$)/.test(slug) ? "english" : null);
  const level = exam === "e8" ? null : (paper?.level ?? (/-pr$/.test(slug) ? "extended" : /-pp$/.test(slug) ? "basic" : null));
  const when = paper && paper.source === "cke" ? paper.session.split(" ")[1] : (year ?? /-(\d{4})-/.exec(slug)?.[1]);
  const head = [exam === "e8" ? "Egzamin ósmoklasisty" : "Matura", when].filter(Boolean).join(" ");
  const tail = subject ? [SUBJECT_NAME[subject].toLowerCase(), level === "extended" ? "PR" : level === "basic" ? "PP" : null].filter(Boolean).join(" ") : null;
  return [head, tail].filter(Boolean).join(" · ");
}

/** The same name: kept for the callers that say "title" (activity, the tutor, chips). */
export const paperTitle = paperName;

/** "Poziom podstawowy", "Poziom rozszerzony", or nothing for the eighth-grade exam. */
export function levelLabel(paper: Paper) {
  return paper.level === "extended" ? "Poziom rozszerzony" : paper.level === "basic" ? "Poziom podstawowy" : null;
}

/** The pass mark in percent: 30 on a matura basic paper (CKE); the extended level and the eighth-grade exam have none. */
export function passMark(paper: Paper): number | null {
  return paper.exam === "matura" && paper.level !== "extended" ? 30 : null;
}

export function paperSubtitle(paper: Paper) {
  const level = paper.level === "extended" ? "poziom rozszerzony" : paper.level === "basic" ? "poziom podstawowy" : null;
  return [SUBJECT_NAME[paper.subject], level].filter(Boolean).join(" · ");
}

/**
 * The sitting's questions: one per topic the paper's exam covers, in the
 * curriculum's order. Variable templates are drawn with the paper's seed,
 * so each session has its own numbers.
 */
export function paperQuestionIds(paper: Paper): string[] {
  // A bank paper's tasks are its session's (start_session), never a sample set.
  if (paper.bank) return [];
  const tags = paper.exam === "e8" ? ["e8"] : paper.level === "extended" ? ["mr"] : ["mp"];
  const target = paper.subject === "math" ? 20 : 14;
  const pool = allQuestions().filter((question) => question.subject === paper.subject && question.exams.some((tag) => tags.includes(tag)));
  // One question per topic first, then the rest, until the paper is full.
  const seen = new Set<string>();
  const first = pool.filter((question) => (seen.has(question.topicId) ? false : (seen.add(question.topicId), true)));
  const ordered = [...first, ...pool.filter((question) => !first.includes(question))].slice(0, target);
  return ordered.map((question) => (paper.seed && question.variable ? `${question.base}~${paper.seed * 7}` : question.id));
}

/**
 * One rule for "W toku" everywhere (B5, 2026-11-26): a sitting is running only once started — unsealed, with its
 * tasks — and not finished. A paper opened on its cover but never started, or a started copy whose bank sitting is
 * gone (left by a restore before B5), is never shown as running and is left out of the lists.
 */
export const isRunning = (attempt: SimulationAttempt) => attempt.status === "in_progress" && !attempt.sealed && attempt.questionIds.length > 0;
/** A sitting that belongs in a list: running, or handed in or ended. */
export const isListed = (attempt: SimulationAttempt) => attempt.status !== "in_progress" || isRunning(attempt);
