"use client";

import { setupOfFilters } from "@/lib/dashboard/setup";
import { useEffect, useState, useSyncExternalStore } from "react";
import { registerOrder, registerSession, saveTogether, setUnreachedPoints, topicsOf, unreachedPoints } from "@/lib/dashboard/bank/cke";
import { questionOf } from "@/lib/dashboard/bank";
import { DataError, type TaskDTO } from "@/lib/dashboard/data/contract";
import type { MeHistoryPage, MeSession } from "@/lib/dashboard/data/me";
import { dataSource } from "@/lib/dashboard/data/source";
import { practiceAutoTitle, sessionProfile } from "@/lib/dashboard/engine";
import { PAPER_BY_ID } from "@/lib/dashboard/papers";
import { bankSessionOf } from "@/lib/dashboard/answers";
import { getState, restoreSessions, takeSittingAnswers } from "@/lib/dashboard/store";
import { sendUnsentDrafts } from "@/lib/dashboard/progress";
import { changesWaiting, useSyncStatus } from "@/lib/dashboard/sync";
import type { Answer, Difficulty, Practice, PracticeMode, SimulationAttempt } from "@/lib/dashboard/types";

/*
 * The student's past sessions, read back from the server (brief H1, 14 Dec 2026): a new or cleared browser, or another
 * device, gets its history, reports and topic stats. sync.ts reads the newest page after the core snapshot (a second
 * request, so the first paint never waits for it); Historia reads the next one as the list reaches its end. Each
 * session becomes a Practice or a finished SimulationAttempt (store.restoreSessions merges, never duplicates).
 * my_history only gives what was delivered (brief L5): a task never reached comes back as a slot, without content.
 * Reading records nothing on the server: no delivery, no attempt, no limit.
 *
 * Since LOAD (21 Dec 2026) a page is 20 sessions without their solutions (solutions.ts reads those when a report opens),
 * and no number is counted from what is loaded here (answers.ts).
 */

type Paging = { next: string | null; loading: boolean; started: boolean };
let paging: Paging = { next: null, loading: false, started: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Paging>) => {
  paging = { ...paging, ...patch };
  for (const listener of listeners) listener();
};

/** Whether older sessions are still on the server, and whether a page is on its way: Historia's sentinel reads it. */
export function useHistoryPaging() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => paging,
    () => paging,
  );
}

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard", "advanced", "mixed"];

/** Each task's row in its session (a self-mark goes to this session's row). */
const sessionTasksOf = (rows: MeSession["tasks"]) => Object.fromEntries(rows.map((row) => [row.taskId, row.sessionTaskId]));

/** An attempt as the app's answer: the server's grade, waiting for marking, or self-marked. */
function answerOf(row: MeSession["tasks"][number]): Answer | null {
  const attempt = row.attempt;
  if (!attempt || attempt.answerRaw === null) return null;
  return {
    value: attempt.answerRaw,
    correct: !!attempt.correct,
    points: attempt.points ?? 0,
    hints: attempt.hintsUsed ?? 0,
    ai: !!attempt.tutorUsed,
    at: attempt.createdAt,
    ms: attempt.timeMs ?? 0,
    ...(attempt.status === "awaiting_marking" ? { pending: true } : {}),
    ...(attempt.markedBy === "self" ? { self: true } : {}),
  };
}

/**
 * The session's tasks into the registry: delivered ones with their content, the rest as slots. The page has each task's
 * content once, whichever of its sessions delivered it, so a running session's row counts as delivered only when something
 * was done in it: any other is fetched when it is reached (the bank counts it once), or its answer would be refused.
 */
function register(session: MeSession, tasks: MeHistoryPage["tasks"]) {
  const rows = [...session.tasks].sort((a, b) => a.position - b.position);
  const reached = (row: MeSession["tasks"][number]) => (session.status === "in_progress" ? !!row.attempt || row.hintsUsed > 0 || !!row.draftText : row.maxPoints == null);
  const delivered = rows.filter((row) => tasks[row.taskId] && reached(row));
  const undelivered = rows.filter((row) => !delivered.includes(row));
  registerSession(session.id, session.subject, delivered.map((row) => ({ ...tasks[row.taskId], sessionTaskId: row.sessionTaskId }) as TaskDTO), { keep: true });
  if (undelivered.length) {
    registerOrder(session.id, session.subject, undelivered.map((row) => ({ id: row.taskId, sessionTaskId: row.sessionTaskId })), { keep: true });
    for (const row of undelivered) if (row.maxPoints != null) setUnreachedPoints(row.taskId, session.id, row.maxPoints);
  }
  return rows;
}

/** The profile a session belongs to here: its own exam profile (ids are the server's after rekeyIds), else the first, as the numbers have it (engine). */
const profileOf = (session: MeSession) => sessionProfile(getState(), session.examProfileId);

function practiceOf(session: MeSession, rows: MeSession["tasks"]): Practice {
  const filters = session.filters as { topic_keys?: unknown; difficulty?: unknown };
  const topicIds = Array.isArray(filters.topic_keys) ? topicsOf(filters.topic_keys.filter((key): key is string => typeof key === "string")).map((topic) => topic.id) : [];
  const setup = setupOfFilters(session.filters, topicIds.length);
  const answers: Record<string, Answer> = {};
  const drafts: Record<string, string> = {};
  for (const row of rows) {
    const answer = answerOf(row);
    if (answer) answers[row.taskId] = answer;
    else if (row.draftText) drafts[row.taskId] = row.draftText;
  }
  const questionIds = rows.map((row) => row.taskId);
  const finished = session.status !== "in_progress";
  // Running: it opens on the first task without an answer, as the app's own "Dokończ" does.
  const firstOpen = questionIds.findIndex((id) => !answers[id]);
  const mode: PracticeMode = session.mode === "exam" ? "test" : session.mode;
  return {
    // Old sessions were started without their name (H1 item 4): the builder's own name for the same settings.
    title: session.title ?? practiceAutoTitle(session.subject, topicIds),
    subject: session.subject,
    // A diagnostic's topics are its whole roadmap, in the order it was picked by; it isn't a practice of each of them.
    topicIds: session.origin === "diagnostic" ? [] : topicIds,
    ...(session.origin === "diagnostic" ? { pickOrder: topicIds } : {}),
    difficulty: DIFFICULTIES.includes(filters.difficulty as Difficulty) ? (filters.difficulty as Difficulty) : "mixed",
    mode,
    count: questionIds.length,
    ...(setup ? { setup } : {}),
    ...(setup?.help ? { assist: { explain: setup.help.explain !== "off", hints: setup.help.hints !== "off", similar: setup.help.similar === "on" } } : {}),
    id: session.id,
    bankSessionId: session.id,
    sessionTasks: sessionTasksOf(rows),
    profileId: profileOf(session),
    origin: session.origin,
    questionIds,
    answers,
    current: finished || firstOpen < 0 ? 0 : firstOpen,
    status: finished ? "completed" : "in_progress",
    createdAt: session.startedAt,
    updatedAt: session.finishedAt ?? session.startedAt,
    ...(finished ? { completedAt: session.finishedAt ?? session.startedAt } : {}),
    elapsedMs: session.elapsedMs ?? 0,
    ...(session.templateId ? { templateId: session.templateId } : {}),
    ...(session.reason ? { reason: session.reason } : {}),
    ...(Object.keys(drafts).length ? { drafts, draftsSent: { ...drafts } } : {}),
    ...(rows.some((row) => row.added) ? { added: rows.filter((row) => row.added).length } : {}),
  };
}

function simulationOf(session: MeSession, rows: MeSession["tasks"]): SimulationAttempt {
  const answers: Record<string, Answer> = {};
  const timeMs: Record<string, number> = {};
  for (const row of rows) {
    const answer = answerOf(row);
    if (answer) answers[row.taskId] = answer;
    if (row.attempt?.timeMs) timeMs[row.taskId] = row.attempt.timeMs;
  }
  const finishedAt = session.finishedAt ?? session.startedAt;
  return {
    id: session.id,
    bankSessionId: session.id,
    sessionTasks: sessionTasksOf(rows),
    profileId: profileOf(session),
    paperId: session.paperSlug!,
    questionIds: rows.map((row) => row.taskId),
    startedAt: session.startedAt,
    deadline: session.deadline ?? finishedAt,
    status: session.status === "ended" ? "ended" : "completed",
    answers,
    timeMs,
    flagged: rows.filter((row) => row.flagged).map((row) => row.taskId),
    notes: rows.flatMap((row) => row.notes.map((note) => ({ id: note.id, questionId: row.taskId, text: note.text, at: note.createdAt }))),
    current: 0,
    finishedAt,
  };
}

/** One page into the store. A sitting still running is left to restoreRunningSitting (B5); its paper must be known here. */
async function apply(page: MeHistoryPage) {
  const sittings = page.sessions.filter((session) => session.kind === "simulation" && session.status !== "in_progress" && session.paperSlug);
  // A fresh browser knows no bank paper until Symulacje lists them: read them once, so a past sitting has its paper.
  if (sittings.some((session) => !PAPER_BY_ID[session.paperSlug!])) await dataSource.getPapers({}).catch(() => null);
  const practices: Practice[] = [];
  const simulations: SimulationAttempt[] = [];
  saveTogether(() => page.sessions.forEach((session) => {
    if (session.kind === "simulation") {
      if (session.status === "in_progress" || !session.paperSlug || !PAPER_BY_ID[session.paperSlug]) return;
      simulations.push(simulationOf(session, register(session, page.tasks)));
    } else if (session.tasks.length) {
      practices.push(practiceOf(session, register(session, page.tasks)));
    }
  }));
  restoreSessions({ practices, simulations, marks: !changesWaiting() });
  sendUnsentDrafts();
}

async function read(query: string): Promise<MeHistoryPage | null> {
  try {
    const response = await fetch(`/api/dashboard/me?parts=history${query}`, { cache: "no-store" });
    return response.ok ? ((await response.json()) as MeHistoryPage) : null;
  } catch {
    return null;
  }
}

/** The newest page, once per page load, after the core snapshot (sync.ts). A failed read leaves the browser's copy. */
export async function restoreHistory() {
  if (paging.started) return;
  set({ started: true, loading: true });
  const page = await read("");
  if (page) await apply(page);
  set({ loading: false, next: page?.next ?? null });
}

/** The next older page (Historia, as its list reaches the end). */
export async function loadMoreHistory() {
  if (paging.loading || !paging.next) return;
  set({ loading: true });
  const page = await read(`&before=${encodeURIComponent(paging.next)}`);
  if (page) await apply(page);
  set({ loading: false, next: page ? page.next : paging.next });
}

/* ── Sessions behind a list or an address ────────────────────────────────── */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** As many at once as the route takes. */
const AT_ONCE = 20;
/** Asked for this visit: "asking", "none" once it was answered, "failed" when no answer came (the next screen asks again). */
const asked = new Map<string, "asking" | "none" | "failed">();

type Own = Pick<Practice | SimulationAttempt, "id" | "bankSessionId" | "status" | "questionIds">;
/** A finished session whose tasks are no longer kept here (bank/cke.ts keeps the most recent ones): read again when it is shown. */
const emptied = (own: Own) => own.status !== "in_progress" && !!own.bankSessionId && own.questionIds.some((id) => !questionOf(own, id) && unreachedPoints(id) === null);
const ownOf = (id: string): Own | undefined => {
  const state = getState();
  return [...state.practices, ...state.simulations].find((own) => own.id === id || own.bankSessionId === id);
};

/** Reads the sessions this browser doesn't hold yet, each once: an older one, not reached by the pages. */
async function holdSessions(ids: string[], texts = true) {
  const lacking = ids.flatMap((id) => {
    const own = ownOf(id);
    return !own ? [id] : texts && emptied(own) ? [own.bankSessionId!] : [];
  });
  const wanted = [...new Set(lacking)].filter((id) => UUID.test(id) && asked.get(id) !== "asking" && asked.get(id) !== "none").slice(0, AT_ONCE);
  if (!wanted.length) return;
  for (const id of wanted) asked.set(id, "asking");
  const page = await read(`&ids=${wanted.join(",")}`);
  if (page) await apply(page);
  for (const id of wanted) asked.set(id, page ? "none" : "failed");
  set({});
}

/** One session read again: its tasks, its rows and its true state (handed in elsewhere: closed here too). False when the server has none; no answer at all is an error. */
export async function rereadSession(id: string): Promise<boolean> {
  const page = await read(`&ids=${encodeURIComponent(id)}`);
  if (!page) throw new DataError("NETWORK", "The session wasn't read.");
  if (!page.sessions.some((session) => session.id === id)) return false;
  await apply(page);
  return true;
}

/** The sessions the rows on screen point at (a list of answers shows each task's own text; one of names needs no `texts`). */
export function useHeldSessions(ids: string[], texts = true) {
  const key = [...new Set(ids)].join(",");
  useEffect(() => {
    if (key) void holdSessions(key.split(","), texts);
  }, [key, texts]);
}

/**
 * A practice or a sitting opened by its address: `here` when this browser holds it, by its own id or the bank's; read
 * from the server otherwise, "loading" until that has answered.
 */
export function useSessionById<T extends Own>(id: string, own: T[]): { here: T | undefined; loading: boolean } {
  useHistoryPaging();
  const sync = useSyncStatus();
  const here = own.find((entry) => entry.id === id) ?? own.find((entry) => entry.bankSessionId === id);
  const session = here?.bankSessionId ?? id;
  // One whose tasks didn't come is still shown, with its result.
  const held = !!here && (asked.get(session) === "failed" || !emptied(here));
  useEffect(() => {
    if (!held && sync === "server") void holdSessions([id]);
  }, [held, sync, id]);
  return { here, loading: !held && UUID.test(session) && (sync === "loading" || (sync === "server" && asked.get(session) !== "none")) };
}

/** A handed-in sitting's tasks and results, read back into this browser's own copy of it. False when they didn't come. */
export async function takeSitting(attemptId: string, sessionId: string): Promise<boolean> {
  const page = await read(`&ids=${encodeURIComponent(sessionId)}`);
  const session = page?.sessions.find((candidate) => candidate.id === sessionId);
  if (!page || !session || session.status === "in_progress") return false;
  const rows = register(session, page.tasks);
  const answers: Record<string, Answer> = {};
  for (const row of rows) {
    const answer = answerOf(row);
    if (answer) answers[row.taskId] = answer;
  }
  takeSittingAnswers(attemptId, answers);
  return true;
}

/** A report's tasks when this browser no longer holds them: read first, so no result is counted out of 0 points. */
export function useSittingTasks(attempt: SimulationAttempt | undefined): { status: "ready" | "loading" | "failed"; retry: () => void } {
  const [came, setCame] = useState<{ session: string; ok: boolean } | null>(null);
  const id = attempt?.id;
  const session = attempt ? bankSessionOf(attempt) : null;
  const lacking = !!attempt && attempt.status !== "in_progress" && attempt.questionIds.some((questionId) => !questionOf(attempt, questionId) && unreachedPoints(questionId) === null);
  const here = came && came.session === session ? came : null;
  const asking = lacking && !here;
  useEffect(() => {
    if (!asking || !id || !session) return;
    let live = true;
    void takeSitting(id, session).then((ok) => live && setCame({ session, ok }));
    return () => {
      live = false;
    };
  }, [asking, id, session]);
  return { status: !lacking || here?.ok ? "ready" : !session || here ? "failed" : "loading", retry: () => setCame(null) };
}
