import type { TaskPicks } from "@/lib/dashboard/data/map";
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceDb, studentDb } from "@/lib/dashboard/data/account.server";
import { sharedRead } from "@/lib/dashboard/data/shared.server";
import { API_ERROR_STATUS, type ApiError, type AssetDTO, type AttemptResult, type DifficultyCode, type PaperDTO, type PracticeUsageDTO, type RevealDTO, type ReviewMistakeDTO, type SessionSlotDTO, type SimulationUsageDTO, type TaskDTO, type TaskType, type TopicCountDTO } from "@/lib/dashboard/data/contract";
import type { Database } from "@/lib/supabase/database.types";

/*
 * The dashboard's routes on the bank. Its RPCs need auth.uid(), so they are called as this request's student
 * (account.server.ts studentDb): the signed-in account in production, its examax-dev student under `next dev`.
 *
 * - Files: the student can't read the locked asset tables, so the service role looks up an asset's storage path; the
 *   URL is then signed with the student's own JWT (60 s), so the storage policy decides, and the file route streams it
 *   (openFile).
 */

type Db = SupabaseClient<Database>;

/** A client that acts as this request's student (its JWT on every request): the signed-in account's, or the dev tool student (account.server.ts). */
async function student(): Promise<Db> {
  return (await studentDb()).db;
}

/** A Postgres error from private.fail ("EX404 …") as the routes' ApiError; anything else is a 500. */
export class BankError extends Error {
  constructor(readonly error: ApiError | null, readonly code: string | undefined = error?.code) {
    super(error?.message ?? "bank error");
  }
}
/** The daily limits' DETAIL, `{"resets_at": …}` (private.fail_limit), as an ISO time; anything else is dropped. */
const resetsAtOf = (details?: string | null) => {
  try {
    const at = (JSON.parse(details ?? "") as { resets_at?: unknown }).resets_at;
    return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : undefined;
  } catch {
    return undefined;
  }
};
const asApiError = (error: { code?: string; message: string; details?: string | null }): ApiError | null => {
  const code = [error.code, error.message.match(/\bEX\d{3}\b/)?.[0]].find((candidate) => candidate && candidate in API_ERROR_STATUS);
  if (!code) return null;
  const resetsAt = resetsAtOf(error.details);
  return { code: code as ApiError["code"], message: error.message, ...(resetsAt ? { resetsAt } : {}) };
};

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const db = await student();
  const { data, error } = await (db.rpc as unknown as (fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string; details?: string | null } | null }>)(name, args);
  if (error) throw new BankError(asApiError(error), error.code);
  return data as T;
}

/* ── Rows → DTOs ─────────────────────────────────────────────────────────── */

type Asset = { id: string; position: number; kind: "figure" | "audio"; alt: string; width: number | null; height: number | null };
export type SessionTaskRow = {
  session_task_id: string;
  position: number;
  revealed: boolean;
  id: string;
  number: string;
  type: TaskType;
  content_md: string;
  choices: Array<{ key: string; md: string }> | null;
  answer_spec: TaskDTO["answerSpec"];
  max_points: number;
  difficulty: DifficultyCode | null;
  topic_keys: string[];
  source: { paper_slug: string; source_kind: string; cke_code: string | null; year: number; page: number };
  group: { label: string; intro_md: string; assets: Asset[] } | null;
  assets: Asset[];
};

/**
 * A task file for the page. The page can't load the dev project's storage (the CSP allows the app's own
 * origin and production only, and stays as it is), so the dev route /api/dashboard/files/<id> streams it:
 * the path is looked up for that asset id, a URL is signed for 60 s with the student's own JWT (the
 * storage policy refuses a file outside the student's sessions), and the bytes are passed through.
 */
export async function openFile(assetId: string, range: string | null) {
  const secret = await serviceDb();
  const figure = (await secret.from("task_assets").select("storage_path, kind").eq("id", assetId).maybeSingle()).data;
  const grouped = figure ? null : (await secret.from("task_group_assets").select("storage_path, kind").eq("id", assetId).maybeSingle()).data;
  const row = figure ?? grouped;
  if (!row) return null;
  const bucket = row.kind === "audio" ? "task-audio" : "task-assets";
  const db = await student();
  const { data, error } = await db.storage.from(bucket).createSignedUrl(row.storage_path, 60);
  if (error || !data?.signedUrl) return null;
  return fetch(data.signedUrl, { headers: range ? { range } : undefined, cache: "no-store" });
}

const fileUrl = (id: string) => `/api/dashboard/files/${id}`;

const assetDto = (a: Asset): AssetDTO => ({ id: a.id, position: a.position, alt: a.alt, width: a.width ?? 0, height: a.height ?? 0, url: fileUrl(a.id) });

/** get_session_tasks for one of the student's sessions, as TaskDTOs with their files' dev-route URLs. Never a key or a transcript. */
export async function sessionTasks(sessionId: string): Promise<TaskDTO[]> {
  const rows = await rpc<SessionTaskRow[]>("get_session_tasks", { p_session_id: sessionId });
  return rows.map((row) => taskDtoOf(row, row.session_task_id));
}

/**
 * A session's rows in order (task id, session task, position), read as the student: nothing is delivered (brief L,
 * 9 Dec 2026). Own sessions only (RLS); an unknown or someone else's session has no rows.
 */
export async function sessionOrder(sessionId: string): Promise<SessionSlotDTO[]> {
  const db = await student();
  const { data, error } = await db.from("session_tasks").select("id, task_id, position").eq("session_id", sessionId).order("position");
  if (error) throw new BankError(asApiError(error), error.code);
  if (!data.length) throw new BankError({ code: "EX404", message: "unknown_session" });
  return data.map((row) => ({ id: row.task_id, sessionTaskId: row.id, position: row.position }));
}

/**
 * One task of the student's session (get_session_task), delivered and counted the first time it is fetched. Asked by
 * its session task, whose position is looked up now: "Daj inny przykład" moves the rows after it.
 */
export async function sessionTask(sessionId: string, sessionTaskId: string, order?: SessionSlotDTO[]): Promise<TaskDTO> {
  const slot = (order ?? (await sessionOrder(sessionId))).find((row) => row.sessionTaskId === sessionTaskId);
  if (!slot) throw new BankError({ code: "EX404", message: "unknown_position" });
  const row = await rpc<SessionTaskRow>("get_session_task", { p_session_id: sessionId, p_position: slot.position });
  return taskDtoOf(row, row.session_task_id);
}

/** A started practice: its whole order, and only the first task delivered (the rest as the student reaches them). */
async function startedPractice(sessionId: string) {
  const order = await sessionOrder(sessionId);
  return { sessionId, tasks: [await sessionTask(sessionId, order[0].sessionTaskId, order)], order };
}

/** A task row (get_session_tasks, my_history's `tasks`) as the contract's TaskDTO, in one of the student's sessions. */
export function taskDtoOf(row: Omit<SessionTaskRow, "session_task_id" | "position" | "revealed">, sessionTaskId: string): TaskDTO {
    const audio = row.group?.assets.find((a) => a.kind === "audio");
    return {
      id: row.id,
      sessionTaskId,
      number: row.number,
      type: row.type,
      contentMd: row.content_md,
      choices: row.choices,
      answerSpec: row.answer_spec,
      maxPoints: row.max_points,
      difficulty: row.difficulty,
      topicKeys: row.topic_keys,
      source: { paperSlug: row.source.paper_slug, page: row.source.page, kind: row.source.source_kind, ckeCode: row.source.cke_code, year: row.source.year },
      group: row.group ? { label: row.group.label, introMd: row.group.intro_md, assets: row.group.assets.filter((a) => a.kind === "figure").map(assetDto) } : null,
      assets: row.assets.filter((a) => a.kind === "figure").map(assetDto),
      ...(audio ? { listening: { transcript: null, audioUrl: fileUrl(audio.id), lang: "en-GB" as const } } : {}),
    };
}

export type Solution = {
  answer: Record<string, unknown>;
  criteria: RevealDTO["criteria"];
  official_solution_md: string | null;
  explanation: { hints: string[]; steps: string[]; mistakes: string[]; option_mistakes?: Record<string, string>; explanation_md: string | null; why_md: string | null; next_time_md: string | null } | null;
  transcript_md: string | null;
  also: Array<{ paper_slug: string; source_kind: string; cke_code: string | null; year: number; number: string }>;
  documents?: Record<string, string> | null;
};

/** A link to a CKE document, only on cke.gov.pl over https; anything else is dropped. */
const ckeLink = (url: unknown) => {
  if (typeof url !== "string") return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "cke.gov.pl" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
};

/** reveal_payload as the contract's RevealDTO. */
export function revealOf(solution: Solution | null): RevealDTO | null {
  if (!solution) return null;
  const e = solution.explanation;
  return {
    answer: solution.answer,
    criteria: solution.criteria,
    officialSolutionMd: solution.official_solution_md,
    steps: e?.steps ?? [],
    mistakes: e?.mistakes ?? [],
    optionMistakes: e?.option_mistakes ?? {},
    explanationMd: e?.explanation_md ?? null,
    hints: e?.hints ?? [],
    whyMd: e?.why_md ?? null,
    nextTimeMd: e?.next_time_md ?? null,
    transcriptMd: solution.transcript_md,
    also: (solution.also ?? []).map((a) => ({ paperSlug: a.paper_slug, kind: a.source_kind, ckeCode: a.cke_code, year: a.year, number: a.number })),
    documents: { zasady: ckeLink(solution.documents?.zasady), transkrypcja: ckeLink(solution.documents?.transkrypcja), arkusz: ckeLink(solution.documents?.arkusz) },
  };
}

/** start_session (practice: picked from the filters, or exactly the given tasks) and its tasks. */
export async function startSession(input: { mode: string; subject: string; filters: Record<string, unknown>; taskIds?: string[]; examProfileId?: string }) {
  const args = { p_kind: "practice", p_mode: input.mode, p_subject: input.subject, p_filters: input.filters, ...(input.taskIds ? { p_task_ids: input.taskIds } : {}) };
  return startedPractice(await startForProfile(args, input.examProfileId));
}

/**
 * start_session for one of the student's exam profiles: the app's profile id as the server's (me.server.ts serverId).
 * A profile not on the server yet (its write still in the outbox) is refused as not the student's (EX403): the session
 * still starts, without it.
 */
async function startForProfile(args: Record<string, unknown>, examProfileId?: string): Promise<string> {
  if (!examProfileId) return rpc<string>("start_session", args);
  const { userId } = await studentDb();
  const { serverId } = await import("@/lib/dashboard/data/me.server");
  try {
    return await rpc<string>("start_session", { ...args, p_exam_profile_id: serverId(userId, examProfileId) });
  } catch (error) {
    if (!(error instanceof BankError && error.error?.code === "EX403")) throw error;
    return rpc<string>("start_session", args);
  }
}

/* ── Papers ─────────────────────────────────────────────────────────────── */

type PaperRow = {
  id: string;
  slug: string;
  exam: "e8" | "matura";
  level: "basic" | "extended" | null;
  subject: PaperDTO["subject"];
  year: number;
  session: PaperDTO["session"];
  held_on: string | null;
  cke_code: string | null;
  minutes: number | null;
  formula_sheet: boolean;
  calculator: boolean;
  points_total: number | null;
  source_kind: string;
  task_count: number;
  points: number;
  simulation: boolean;
  complete: boolean;
};

/** The same for every student: shared (shared.server.ts). Starting a paper still asks the database, which decides. */
const paperRows = (exam?: string, subject?: string) => sharedRead(`papers:${exam ?? ""}:${subject ?? ""}`, () => rpc<PaperRow[]>("list_papers", { p_exam: exam ?? null, p_subject: subject ?? null }));

/** list_papers as the contract's PaperDTOs. A simulation is the whole paper: an exam paper with every task published. */
export async function listPapers(exam?: string, subject?: string): Promise<PaperDTO[]> {
  return (await paperRows(exam, subject)).map((row) => ({
    slug: row.slug,
    exam: row.exam,
    level: row.level,
    subject: row.subject,
    year: row.year,
    session: row.session,
    heldOn: row.held_on,
    ckeCode: row.cke_code,
    minutes: row.minutes ?? 0,
    formulaSheet: row.formula_sheet,
    calculator: row.calculator,
    pointsTotal: row.points,
    pdfUrl: null,
    source: "cke",
    taskCount: row.task_count,
    simulation: row.simulation && row.complete,
  }));
}

/** The dev test student's simulation allowance (`simulation_usage`), the same count the limit trigger enforces. */
export async function simulationUsage(): Promise<SimulationUsageDTO> {
  const db = await student();
  const [row, plan] = await Promise.all([
    rpc<{ used: number; limit: number | null; per: "total" | "month"; resets_at: string | null }>("simulation_usage", {}),
    db.from("user_plans").select("plan").maybeSingle(),
  ]);
  if (plan.error) throw new BankError(asApiError(plan.error), plan.error.code);
  return { used: row.used, limit: row.limit, per: row.per, resetsAt: row.resets_at, plan: (plan.data?.plan as SimulationUsageDTO["plan"] | undefined) ?? "free" };
}

/** The dev test student's practice today (`practice_usage`), the count the daily limits enforce. */
export async function practiceUsage(): Promise<PracticeUsageDTO> {
  const row = await rpc<{ quizzes: number; questions: number; per_quiz: number; quizzes_daily: number; questions_daily: number; resets_at: string; plan: PracticeUsageDTO["plan"]; ai_trainings: number; ai_trainings_monthly: number | null }>("practice_usage", {});
  return { quizzes: row.quizzes, questions: row.questions, perQuiz: row.per_quiz, quizzesDaily: row.quizzes_daily, questionsDaily: row.questions_daily, resetsAt: row.resets_at, plan: row.plan, aiTrainings: row.ai_trainings, aiTrainingsMonthly: row.ai_trainings_monthly };
}

/** The dev test student's verified mistakes (`review_mistakes`), newest first: what "Powtórz błędy" reviews. */
export async function reviewMistakes(subject?: string): Promise<ReviewMistakeDTO[]> {
  const rows = await rpc<Array<{ task_id: string; subject: ReviewMistakeDTO["subject"] }>>("review_mistakes", { p_subject: subject ?? null });
  return rows.map((row) => ({ taskId: row.task_id, subject: row.subject }));
}

/**
 * A paper started as a simulation (start_session, kind simulation, mode exam: the paper's clock, no hints, the key at
 * hand-in) or as a training ("Arkusz jako trening": practice in test mode, no clock). The slug is looked up in
 * list_papers, so only a paper the student can see starts; a training-only paper never starts as a simulation.
 */
export async function startPaper(slug: string, as: "simulation" | "training", examProfileId?: string) {
  const paper = (await paperRows()).find((row) => row.slug === slug);
  if (!paper) throw new BankError({ code: "EX404", message: "unknown_paper" });
  if (as === "simulation" && !(paper.simulation && paper.complete)) throw new BankError({ code: "EX409", message: "paper_incomplete" });
  const sessionId = await startForProfile(as === "simulation" ? { p_kind: "simulation", p_mode: "exam", p_subject: paper.subject, p_paper_id: paper.id } : { p_kind: "practice", p_mode: "test", p_subject: paper.subject, p_paper_id: paper.id }, examProfileId);
  // A sitting is the whole sheet at once (it never counts); a paper as a training is fetched a task at a time.
  return as === "simulation" ? { sessionId, tasks: await sessionTasks(sessionId) } : startedPractice(sessionId);
}

/**
 * "Daj inny przykład" (add_session_task): a canonical task on the same concept, then the same topic, put right
 * after the given session task. Null when the bank has none left; the new task as a TaskDTO otherwise.
 */
export async function addSimilarTask(sessionId: string, sessionTaskId: string): Promise<TaskDTO | null> {
  // Found by position without delivering the rest (brief L); the added task is delivered as any other, through get_session_task.
  const at = (await sessionOrder(sessionId)).find((row) => row.sessionTaskId === sessionTaskId);
  if (!at) throw new BankError({ code: "EX404", message: "unknown_session_task" });
  const added = await rpc<string | null>("add_session_task", { p_session_id: sessionId, p_after_position: at.position });
  if (!added) return null;
  return sessionTask(sessionId, added);
}

/** submit_attempt, as the contract's AttemptResult. */
export async function submitAttempt(input: { sessionTaskId: string; answer: Record<string, unknown>; answerRaw: string; timeMs: number }): Promise<AttemptResult> {
  const result = await rpc<{ status: string; correct?: boolean; points?: number | null; max_points?: number; solution?: Solution }>("submit_attempt", { p_session_task_id: input.sessionTaskId, p_answer: input.answer, p_answer_raw: input.answerRaw, p_time_ms: input.timeMs });
  if (result.status === "pending") return { status: "saved" };
  if (result.status === "awaiting_marking") return { status: "awaiting_marking", reveal: revealOf(result.solution ?? null) };
  return { status: "graded", correct: !!result.correct, points: result.points ?? 0, maxPoints: result.max_points ?? 0, reveal: revealOf(result.solution ?? null)! };
}

/** get_hint. */
export async function getHint(sessionTaskId: string, n: number) {
  const text = await rpc<string | { text: string }>("get_hint", { p_session_task_id: sessionTaskId, p_n: n });
  return typeof text === "string" ? text : text.text;
}

/** finish_session: every result with its reveal. */
export async function finishSession(sessionId: string) {
  const out = await rpc<{ results?: Array<{ session_task_id: string; task_id: string; status: string; correct: boolean | null; points: number | null; max_points: number; solution: Solution | null }> } | Array<{ session_task_id: string; task_id: string; status: string; correct: boolean | null; points: number | null; max_points: number; solution: Solution | null }>>("finish_session", { p_session_id: sessionId });
  const rows = Array.isArray(out) ? out : (out.results ?? []);
  return rows.map((row) => ({
    sessionTaskId: row.session_task_id,
    taskId: row.task_id,
    status: (row.status === "graded" || row.status === "awaiting_marking" ? row.status : "unanswered") as "graded" | "awaiting_marking" | "unanswered",
    correct: row.correct,
    points: row.points,
    maxPoints: row.max_points,
    reveal: revealOf(row.solution),
  }));
}

/** session_solutions: one session's solutions by task id, only those the student may see; EX404 for a session that isn't theirs. */
export async function sessionSolutions(sessionId: string) {
  const rows = await rpc<Record<string, Solution>>("session_solutions", { p_session: sessionId });
  return Object.fromEntries(Object.entries(rows ?? {}).flatMap(([taskId, solution]) => { const reveal = revealOf(solution); return reveal ? [[taskId, reveal]] : []; }));
}

/** search_tasks. */
/** topic_task_counts over the exam codes (a topic's count across PP and PR is the sum: a task sits on one paper). */
export async function topicCounts(exams: string[], subject: string, difficulty?: string): Promise<TopicCountDTO[]> {
  const counts = new Map<string, number>();
  for (const rows of await Promise.all(exams.map((exam) => sharedRead(`topics:${exam}:${subject}:${difficulty ?? ""}`, () => rpc<Array<{ topic_key: string; published: number }>>("topic_task_counts", { p_exam: exam, p_subject: subject, p_difficulty: difficulty ?? null }))))) {
    for (const row of rows) counts.set(row.topic_key, (counts.get(row.topic_key) ?? 0) + row.published);
  }
  return [...counts].map(([key, published]) => ({ key, published }));
}

/** topic_task_total: what a practice on these topics (or the whole subject) at this difficulty can hold (a reading group once without topics). */
export const taskTotal = (exams: string[], subject: string, topicKeys: string[], difficulty?: string, picks: TaskPicks = {}) => rpc<number>("topic_task_total", { p_exams: exams, p_subject: subject, p_topic_keys: topicKeys, p_difficulty: difficulty ?? null, p_papers: picks.papers ?? null, p_years: picks.years ?? null, p_new_only: !!picks.onlyNew, p_types: picks.types ?? null });
/** topic_task_kinds: the same count, split by the app's four kinds (the builder's "Zadania" chips, round E5). */
export const taskKinds = (exams: string[], subject: string, topicKeys: string[], difficulty?: string, picks: TaskPicks = {}) => rpc<{ choice: number; text: number; numeric: number; open: number }>("topic_task_kinds", { p_exams: exams, p_subject: subject, p_topic_keys: topicKeys, p_difficulty: difficulty ?? null, p_papers: picks.papers ?? null, p_years: picks.years ?? null, p_new_only: !!picks.onlyNew });

export const searchTasks = (q: string, subject?: string, exam?: string) => rpc<unknown[]>("search_tasks", { p_q: q, p_subject: subject ?? null, p_exam: exam ?? null, p_limit: 10 });
