import { bankIdsOf, isCkeTask, topicsOf } from "@/lib/dashboard/bank/cke";
import type { MeAnswers } from "@/lib/dashboard/data/me";
import type { DashboardState, Practice, SimulationAttempt, SubjectId } from "@/lib/dashboard/types";

/*
 * Every answer the student has given, as the server holds them (my_answers, LOAD item 1, 21 Dec 2026): the one source
 * of the numbers (topic stats, readiness, charts, counts), the same in every browser. The past sessions come in pages
 * (history.ts) and are never what a number is counted from.
 *
 * engine.ts reads it through `answersFor(state)`. What this browser did after the read (`fresh`) is added from the
 * store until the next read holds it too; both are matched by bank session and task, so nothing counts twice.
 *
 * It is kept outside the store's state (a change copies the state whole), in memory and under its own key for offline;
 * the state only names the read it goes with (`answersAt`), so another account's or a sample state never meets it.
 */

const KEY = "examax:dashboard:answers:";
const OWNER_KEY = "examax:dashboard:owner";

export type LoggedSession = {
  /** The bank's session id. */
  id: string;
  kind: "practice" | "simulation";
  subject: SubjectId;
  /** Null: started without a profile; it counts for the student's first one. */
  profileId: string | null;
  status: "in_progress" | "completed" | "ended";
  startedAt: string;
  finishedAt: string | null;
  paperId: string | null;
  title: string | null;
  /** A simulation that is over: its points, maximum, time and answers still waiting for marking. */
  score: { points: number; max: number; ms: number; waiting: number } | null;
  /** A training's tasks that counted against the daily limit. */
  counted: number;
};
export type LoggedAnswer = { session: LoggedSession; questionId: string; topicId: string; topicIds: string[]; at: string; correct: boolean; points: number; max: number; ms: number; hints: number; ai: boolean; /** Waiting for its marking: it says nothing yet. */ pending: boolean };
export type AnswerSet = { readAt: string; sessions: Map<string, LoggedSession>; /** Oldest first. */ answers: LoggedAnswer[]; byKey: Map<string, LoggedAnswer> };

export const answerKey = (sessionId: string, questionId: string) => `${sessionId}|${questionId}`;

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const uuidOf = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

function unpack(wire: MeAnswers, readAt: string): AnswerSet {
  const sessions = wire.sessions.map(([id, kind, subject, profileId, state, started, finished, paperId, title, first, max, ms, waiting]): LoggedSession => ({
    id, kind: kind === "simulation" ? "simulation" : "practice", subject, profileId, status: state === 0 ? "in_progress" : state === 2 ? "ended" : "completed", startedAt: iso(started), finishedAt: finished === null ? null : iso(finished), paperId, title,
    score: max === undefined ? null : { points: first ?? 0, max, ms: ms ?? 0, waiting: waiting ?? 0 }, counted: max === undefined ? (first ?? 0) : 0,
  }));
  const tasks = wire.tasks.map(([hex, topics, max]) => {
    const keys = topics.map((at) => wire.topics[at]);
    const topicIds = topicsOf(keys).map((topic) => topic.id);
    return { questionId: uuidOf(hex), topicId: topicIds[0] ?? keys[0] ?? "", topicIds: topicIds.length ? topicIds : [keys[0] ?? ""], max };
  });
  const answers = wire.answers.map(([session, task, seconds, correct, points, ms, hints = 0, ai = 0]): LoggedAnswer => ({
    session: sessions[session], ...tasks[task], at: iso(wire.sessions[session][5] + seconds), correct: !!correct, points: points ?? 0, ms: ms ?? 0, hints, ai: !!ai, pending: correct === null,
  }));
  return { readAt, sessions: new Map(sessions.map((session) => [session.id, session])), answers, byKey: new Map(answers.map((answer) => [answerKey(answer.session.id, answer.questionId), answer])) };
}

let held: AnswerSet | null = null;
/** A read this browser no longer has: looked for once. */
let missing: string | null = null;

/** Takes in a read, made at `readAt` by this browser's clock (its start, so nothing answered meanwhile is missed). */
export function holdAnswers(userId: string, wire: MeAnswers, readAt: string) {
  held = unpack(wire, readAt);
  try {
    window.localStorage.setItem(`${KEY}${userId}`, JSON.stringify({ readAt, wire }));
  } catch {
    // Storage is full: held for this visit; offline later, the numbers are this browser's own.
  }
}

/** The server's answers that go with this state; null before the first read, in the sample account and without the backend. */
export function answersFor(state: Pick<DashboardState, "answersAt">): AnswerSet | null {
  const at = state.answersAt;
  if (!at || typeof window === "undefined") return null;
  if (held?.readAt === at) return held;
  if (missing === at) return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${KEY}${window.localStorage.getItem(OWNER_KEY)}`) ?? "null") as { readAt: string; wire: MeAnswers } | null;
    if (saved?.readAt === at) return (held = unpack(saved.wire, at));
  } catch {
    // Unreadable: as if there were none.
  }
  missing = at;
  return null;
}

type Owner = Pick<Practice, "bankSessionId" | "questionIds" | "completedAt"> | (Pick<SimulationAttempt, "bankSessionId" | "questionIds" | "finishedAt"> & { completedAt?: undefined });
/** The bank session behind a practice or a sitting here; null for the sample bank's. */
export const bankSessionOf = (owner: Owner) => owner.bankSessionId ?? bankIdsOf(owner.questionIds[0] ?? "")?.sessionId ?? null;

const endOf = (owner: Owner) => ("finishedAt" in owner ? owner.finishedAt : owner.completedAt) ?? "";
/** Whether the server's read can't hold this yet: done here after it, or a task the bank doesn't have. */
export const freshAnswer = (set: AnswerSet, owner: Owner, questionId: string, at: string) => at >= set.readAt || endOf(owner) >= set.readAt || !isCkeTask(questionId);
export const freshSession = (set: AnswerSet, owner: Owner) => endOf(owner) >= set.readAt || !owner.questionIds.some(isCkeTask);
