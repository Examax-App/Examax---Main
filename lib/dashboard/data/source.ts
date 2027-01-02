import { setupRequest, setupWithin } from "@/lib/dashboard/setup";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { checkSession, reportSignedOut } from "@/lib/dashboard/session";
import { connectionDown, onReconnect, reportNetworkFailure } from "@/lib/dashboard/connection";
import { quietFetch } from "@/lib/dashboard/data/quietFetch";
import { getQuestion, questionOf, type Question } from "@/lib/dashboard/bank";
import { findTrainingByCode as findLocalTraining, pickQuestions, practiceLimit, topicStatsMap } from "@/lib/dashboard/engine";
import { refusalFromError, type PracticeRefusal } from "@/lib/dashboard/limits";
import { mistakesOf } from "@/lib/dashboard/mistakes";
import { PAPERS, PAPER_BY_ID, registerBankPapers } from "@/lib/dashboard/papers";
import { subjectLevel } from "@/lib/dashboard/curriculum";
import { activeProfile, dropEmptySittings, finishSimulation, getState, regradeBankAnswers, regradeSimulation, restoreSimulation, setBankPicker } from "@/lib/dashboard/store";
import { addHint, applyReveal, awaitingFetch, bankIdsOf, isCkeTask, registerOrder, registerSession, rowOf, setUnreachedPoints } from "@/lib/dashboard/bank/cke";
import type { ExamProfile, Practice, PracticeConfig, PracticeMode, SubjectId } from "@/lib/dashboard/types";
import type { OralSubject } from "@/lib/dashboard/oral";
import type { MeHistoryPage } from "@/lib/dashboard/data/me";
import { DataError, type AttemptRequest, type AttemptResult, type DifficultyCode, type ExamCode, type FinishResult, type HintRequest, type HintResult, type LevelCode, type OralPromptDTO, type PaperDTO, type QuestionsRequest, type QuestionsResponse, type RoadmapDTO, type SharedTrainingDTO, type PracticeUsageDTO, type ReviewMistakeDTO, type SimulationUsageDTO, type SubjectCode, type TaskDTO, type TopicCountDTO, type TopicDTO } from "@/lib/dashboard/data/contract";
import { attemptResultOf, normalizeAnswer, oralPromptsOf, paperOf, parseSessionTaskId, revealOf, sampleTaskKinds, sampleTaskTotal, sampleTopicCounts, type TaskKindCounts, type TaskPicks, sessionTaskIdOf, taskOf, topicsOf, typesOfKinds } from "@/lib/dashboard/data/map";

/*
 * Where the dashboard's content comes from. Every read and write a view makes
 * of content goes through one `DataSource`; `DATA_SOURCE` picks which.
 *
 *   local  today: the sample bank, curriculum and papers in the repo, and the
 *          browser's store for the student's own records. Async on purpose,
 *          so the loading and error paths are the real ones.
 *   api    the backend: the same calls over the app's routes
 *          (app/api/dashboard/*), which will proxy to the Supabase RPCs.
 *
 * Switching is one line here; the checklist is in
 * docs/backend/DATA-CONTRACT.md ("How to switch to the backend"). The
 * student's own records (practices, chats, settings …) still live in the
 * store (lib/dashboard/store.ts) until their tables exist.
 */

export interface DataSource {
  /** `topics` + `topic_exams` for a subject, within an exam (and level) when given. */
  getTopics(query: { subject: SubjectCode; exam?: ExamCode; level?: LevelCode }): Promise<TopicDTO[]>;
  /** `topic_task_counts`: published tasks per topic for the exam (and level), so the builder can grey an empty topic. */
  getTopicCounts(query: { subject: SubjectCode; exam: ExamCode; level?: LevelCode; difficulty?: DifficultyCode | "mixed" }): Promise<TopicCountDTO[]>;
  /** `topic_task_total`: how many tasks a practice on these topics (none: the whole subject) can draw from, each once. */
  getTaskTotal(query: { subject: SubjectCode; exam: ExamCode; level?: LevelCode; topicKeys: string[]; difficulty?: DifficultyCode | "mixed" } & TaskPicks): Promise<number>;
  /** `topic_task_kinds`: the same count per kind, for the builder's "Zadania" chips. */
  getTaskKinds(query: { subject: SubjectCode; exam: ExamCode; level?: LevelCode; topicKeys: string[]; difficulty?: DifficultyCode | "mixed" } & TaskPicks): Promise<TaskKindCounts>;
  /** `start_session`: a new session and its tasks. */
  getQuestions(request: QuestionsRequest): Promise<QuestionsResponse>;
  /**
   * The task a practice shows now (brief L, 9 Dec 2026): the bank delivers, and counts, a task the first time it is
   * fetched, so only the one on screen is asked for, and only when this browser doesn't hold it yet.
   */
  getTasks(sessionId: string, taskIds: string[]): Promise<TaskDTO[]>;
  /** `submit_attempt`. */
  submitAttempt(request: AttemptRequest): Promise<AttemptResult>;
  /** `get_hint`. */
  getHint(request: HintRequest): Promise<HintResult>;
  /** `finish_session`. */
  finishSession(sessionId: string): Promise<FinishResult>;
  /** Published `papers`, for an exam and subject when given. */
  getPapers(query: { exam?: ExamCode; subject?: SubjectCode; level?: LevelCode }): Promise<PaperDTO[]>;
  /** `simulation_usage()`: the plan's "Arkusze" as the bank counts them; null where the bank isn't the source (the local count stands). */
  getSimulationUsage(): Promise<SimulationUsageDTO | null>;
  /** `practice_usage()`: today's practice as the bank counts it; null where the bank isn't the source (the local count stands). */
  getPracticeUsage(): Promise<PracticeUsageDTO | null>;
  /** `review_mistakes`: the student's verified mistakes on the server, newest first; null where the bank isn't the source. */
  getReviewMistakes(subject?: SubjectCode): Promise<ReviewMistakeDTO[] | null>;
  /** Matura ustna prompts (proposed `oral_prompts`). */
  getOralPrompts(subject: OralSubject): Promise<OralPromptDTO[]>;
  /** The student's roadmap for a subject: mastery and their own marks. */
  getRoadmap(subject: SubjectCode): Promise<RoadmapDTO>;
  /** A training by its share code (proposed `training_share_codes`); null when no training has it. */
  findTrainingByCode(code: string): Promise<SharedTrainingDTO | null>;
}

/* ── Local ───────────────────────────────────────────────────────────────── */

/**
 * The dev panel's "Wolne dane" and "Błąd danych" (development only): every local call waits 1.2s, or
 * fails, so skeletons and the retry line can be reviewed. Never in a production build.
 */
async function devConditions() {
  await Promise.resolve();
  if (process.env.NODE_ENV !== "development" || typeof document === "undefined") return;
  const flags = document.documentElement.dataset;
  if (flags.devSlowData === "1") await new Promise((resolve) => setTimeout(resolve, 1200));
  if (flags.devDataError === "1") throw new DataError("NETWORK", "Dev panel: data error on.");
}

const known = (id: string) => {
  const question = getQuestion(id);
  if (!question) throw new DataError("EX404", `Unknown task ${id}.`);
  return question;
};

/** The practice a local session task belongs to, and its question. */
function localTask(sessionTaskId: string) {
  const parsed = parseSessionTaskId(sessionTaskId);
  const practice = parsed ? getState().practices.find((candidate) => candidate.id === parsed.sessionId) : undefined;
  if (!parsed || !practice || !practice.questionIds.includes(parsed.taskId)) throw new DataError("EX403", "Not this student's session task.");
  return { practice, question: known(parsed.taskId) };
}

export const localSource: DataSource = {
  async getTopics({ subject, exam, level }) {
    await devConditions();
    return topicsOf(subject, exam, level);
  },
  async getTopicCounts({ subject }) {
    await devConditions();
    return sampleTopicCounts(subject);
  },
  async getTaskTotal({ subject, topicKeys }) {
    await devConditions();
    return sampleTaskTotal(subject, topicKeys);
  },
  async getTaskKinds({ subject, topicKeys }) {
    await devConditions();
    return sampleTaskKinds(subject, topicKeys);
  },
  async getQuestions(request) {
    await devConditions();
    const state = getState();
    const profile = activeProfile(state);
    const mode: PracticeMode = request.mode === "exam" ? "test" : request.mode;
    // The engine picks, weighing this student's answers and mistakes; the server will do the same in `start_session`.
    const ids = pickQuestions({ title: "", subject: request.subject, topicIds: request.topicKeys, difficulty: request.difficulty ?? "mixed", mode, count: request.count }, profile, state).filter((id) => !request.excludeIds?.includes(id));
    // A local session gets its id when the store creates the practice; this one stands for `training_sessions.id`.
    const sessionId = `local-${Date.now().toString(36)}`;
    return { sessionId, tasks: ids.map((id, index) => taskOf(known(id), sessionTaskIdOf(sessionId, id), index + 1)) };
  },
  async getTasks(sessionId, taskIds) {
    await devConditions();
    return taskIds.map((id, index) => taskOf(known(id), sessionTaskIdOf(sessionId, id), index + 1));
  },
  async submitAttempt({ sessionTaskId, answerRaw }) {
    await devConditions();
    const { practice, question } = localTask(sessionTaskId);
    if (practice.status === "completed") throw new DataError("EX410", "The session is finished.");
    return attemptResultOf(question, answerRaw, practice.mode);
  },
  async getHint({ sessionTaskId, n }) {
    await devConditions();
    const { practice, question } = localTask(sessionTaskId);
    if (practice.mode === "test") throw new DataError("EX403", "No hints in test mode.");
    return { n, text: question.hints[n - 1] };
  },
  async finishSession(sessionId) {
    await devConditions();
    const practice = getState().practices.find((candidate) => candidate.id === sessionId);
    if (!practice) throw new DataError("EX403", "Not this student's session.");
    return {
      sessionId,
      results: practice.questionIds.map((id) => {
        const question = known(id);
        const answer = practice.answers[id];
        return {
          sessionTaskId: sessionTaskIdOf(sessionId, id),
          taskId: id,
          status: !answer ? "unanswered" : question.kind === "open" ? "awaiting_marking" : "graded",
          correct: answer && question.kind !== "open" ? answer.correct : null,
          points: answer ? (answer.points ?? null) : null,
          maxPoints: question.points,
          reveal: revealOf(question),
        };
      }),
    };
  },
  async getPapers({ exam, subject }) {
    await devConditions();
    return PAPERS.filter((paper) => (!exam || paper.exam === exam) && (!subject || paper.subject === subject)).map(paperOf);
  },
  getSimulationUsage: async () => null,
  getPracticeUsage: async () => null,
  getReviewMistakes: async () => null,
  async getOralPrompts(subject) {
    await devConditions();
    return oralPromptsOf(subject);
  },
  async getRoadmap(subject) {
    await devConditions();
    const state = getState();
    const profile = activeProfile(state);
    const stats = topicStatsMap(state, profile);
    const prefs = state.topicPrefs[profile.id] ?? {};
    const keys = topicsOf(subject, profile.exam === "exploring" ? undefined : profile.exam, subjectLevel(profile, subject)).filter((topic) => topic.kind === "topic").map((topic) => topic.key);
    return {
      subject,
      topics: keys.map((key) => ({
        key,
        score: stats[key]?.progress ?? 0,
        answered: stats[key]?.answered ?? 0,
        correct: stats[key]?.correct ?? 0,
        lastPracticedAt: stats[key]?.lastAt ?? null,
        familiar: !!prefs[key]?.familiar,
        lessonDone: !!prefs[key]?.lessonDone,
        removed: !!prefs[key]?.removed,
        added: !!prefs[key]?.added,
        priority: prefs[key]?.priority ?? null,
      })),
    };
  },
  async findTrainingByCode(code) {
    await devConditions();
    const training = findLocalTraining(getState(), code);
    return training ? { code: training.shareCode ?? code, title: training.title, subject: training.subject, topicKeys: training.topicIds, difficulty: training.difficulty, mode: training.mode, count: training.count } : null;
  },
};

/* ── API ─────────────────────────────────────────────────────────────────── */

/** One call to the app's routes: JSON in and out, an `ApiError` body turned into a `DataError`. */
/** A DataError's message when the request never reached the server (no answer), as opposed to an error answer. */
const UNREACHED = "The request did not reach the server.";
export const unreached = (error: unknown) => error instanceof DataError && error.code === "NETWORK" && error.message === UNREACHED;

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown; /** Give up on a POST after this long. */ timeoutMs?: number }): Promise<T> {
  let response: Response;
  try {
    const method = init?.method ?? "GET";
    const request = (): RequestInit => ({
      method,
      headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      ...(init?.timeoutMs ? { signal: AbortSignal.timeout(init.timeoutMs) } : {}),
    });
    response = method === "GET" ? await quietFetch(path, request) : await fetch(path, request());
  } catch (error) {
    // No answer at all: the connection decides (two probes) whether the dashboard is offline (E8).
    reportNetworkFailure(error);
    throw new DataError("NETWORK", UNREACHED);
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data as { code?: string; message?: string; resetsAt?: unknown } | null;
    // Signed out or deleted under this tab (E4): the tab leaves; the answer being sent stays in the store.
    if (response.status === 401 && error?.code === "EX401") reportSignedOut(error.message);
    // An empty 404 is what a signed-out request gets (E4): the session route tells whether that's what happened.
    else if (response.status === 404 && !error?.code) checkSession();
    const resetsAt = typeof error?.resetsAt === "string" && !Number.isNaN(Date.parse(error.resetsAt)) ? error.resetsAt : undefined;
    throw new DataError(error?.code && /^EX\d{3}$/.test(error.code) ? (error.code as DataError["code"]) : "NETWORK", error?.message ?? `HTTP ${response.status}`, resetsAt);
  }
  return data as T;
}


/** A start with no answer by then is a failed one: "Nowy trening" can't be closed while it waits. Tried again, it goes under the same id. */
const START_TIMEOUT_MS = 15_000;

/** Starts whose answer never came: the same start tried again within ten minutes goes under the same id, so it's one session and counts once. */
const unanswered = new Map<string, { id: string; at: number }>();
async function once<T>(key: string, start: (id: string) => Promise<T>): Promise<T> {
  const kept = unanswered.get(key);
  const id = kept && Date.now() - kept.at < 600_000 ? kept.id : crypto.randomUUID();
  unanswered.delete(key);
  try {
    return await start(id);
  } catch (error) {
    if (error instanceof DataError && error.code === "NETWORK") unanswered.set(key, { id, at: Date.now() });
    throw error;
  }
}

const practiceById = (id: string) => getState().practices.find((candidate) => candidate.id === id);

/** The bank's row behind a "practice:task" id (or an exam's), by that practice's own session; null for a sample-bank task. */
function bankTask(sessionTaskId: string) {
  const parsed = parseSessionTaskId(sessionTaskId);
  const owner = parsed ? (practiceById(parsed.sessionId) ?? getState().simulations.find((candidate) => candidate.id === parsed.sessionId)) : undefined;
  const ids = parsed && owner ? rowOf(owner, parsed.taskId) : null;
  return parsed && ids ? { taskId: parsed.taskId, ...ids } : null;
}

/**
 * A practice whose rows this browser doesn't hold (storage cleared or full, or kept before 24 Dec 2026, when a newer
 * session took a shared task over): from the practice's own record of them, else from the server, by its session's id.
 */
async function recallRows(practiceId: string) {
  const practice = practiceById(practiceId);
  if (!practice?.bankSessionId) return;
  const { bankSessionId, sessionTasks } = practice;
  const lost = practice.questionIds.filter((id) => !bankIdsOf(id, bankSessionId));
  if (!lost.length) return;
  if (lost.every((id) => sessionTasks?.[id])) return registerOrder(bankSessionId, practice.subject, lost.map((id) => ({ id, sessionTaskId: sessionTasks![id] })), { keep: true });
  await (await import("@/lib/dashboard/history")).rereadSession(bankSessionId);
}

/** The bank says this practice is over (handed in elsewhere): its true state is read, so the screen shows it and not a retry. */
async function settle(practiceId: string | undefined, error: unknown) {
  const session = practiceId ? practiceById(practiceId)?.bankSessionId : undefined;
  if (session && error instanceof DataError && error.code === "EX410") await (await import("@/lib/dashboard/history")).rereadSession(session).catch(() => undefined);
}
/** `run`, with that check on the way out. */
async function settling<T>(practiceId: string | undefined, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    await settle(practiceId, error);
    throw error;
  }
}

/**
 * What answers for a task with no row of the bank: the sample bank, in development only. In production that is a failed
 * read like any other (the error line with "Spróbuj ponownie"), never a sample task, a local grade or a local finish.
 */
function withoutBankRow(): DataSource {
  if (process.env.NODE_ENV === "production") throw new DataError("EX404", "No bank row for this task.");
  return localSource;
}

/**
 * The backend, over the app's routes (app/api/dashboard; under `next dev` they read examax-dev).
 * A session's tasks are registered as the practice's questions (lib/dashboard/bank/cke.ts), and the
 * practice's ids are translated to the bank's session and session tasks. Reads the backend has no route
 * for yet (papers, oral prompts, roadmap, share codes, topics) stay on the local source.
 */
export const apiSource: DataSource = {
  getTopics: (query) => localSource.getTopics(query),
  // At the chosen difficulty, so "Brak zadań" and "Dostępne" say what start_session can deliver (20261125160000).
  getTopicCounts: ({ subject, exam, level, difficulty }) => call<TopicCountDTO[]>(`/api/dashboard/topics/counts?${new URLSearchParams({ subject, exam, ...(level ? { level } : {}), ...(difficulty && difficulty !== "mixed" ? { difficulty } : {}) })}`),
  async getTaskTotal({ subject, exam, level, topicKeys, difficulty, ...picks }) {
    const params = new URLSearchParams({ subject, exam, ...(level ? { level } : {}), ...(topicKeys.length ? { topics: topicKeys.join(",") } : {}), ...(difficulty && difficulty !== "mixed" ? { difficulty } : {}), ...pickParams(picks) });
    return (await call<{ total: number }>(`/api/dashboard/topics/total?${params}`)).total;
  },
  async getTaskKinds({ subject, exam, level, topicKeys, difficulty, ...picks }) {
    const params = new URLSearchParams({ subject, exam, by: "kind", ...(level ? { level } : {}), ...(topicKeys.length ? { topics: topicKeys.join(",") } : {}), ...(difficulty && difficulty !== "mixed" ? { difficulty } : {}), ...pickParams(picks) });
    return (await call<{ kinds: TaskKindCounts }>(`/api/dashboard/topics/total?${params}`)).kinds;
  },
  async getQuestions(request) {
    // Official CKE tasks only: start_session takes what the bank has (fewer tasks than asked is a shorter
    // session), and a refusal (EX404 no tasks, EX429 limits) reaches the caller's error state. Invented
    // sample-bank tasks are never mixed in; the route serves them only while the dev test student isn't set up.
    // Every practice carries the active exam profile, so the server keeps it with the session (5b).
    const body = { ...request, examProfileId: request.examProfileId ?? activeProfile(getState()).id };
    const response = await once(JSON.stringify(body), (startId) => call<QuestionsResponse>("/api/dashboard/questions", { method: "POST", body: { ...body, startId }, timeoutMs: START_TIMEOUT_MS }));
    const bank = response.tasks.filter((task) => task.source?.kind);
    // The whole order first (each task fetched when the student reaches it), then what the start delivered.
    if (response.order) registerOrder(response.sessionId, request.subject, response.order);
    if (bank.length) registerSession(response.sessionId, request.subject, bank);
    return response;
  },
  async getTasks(sessionId, taskIds) {
    await recallRows(sessionId);
    const practice = practiceById(sessionId);
    const rows = practice ? taskIds.map((id) => ({ id, row: rowOf(practice, id) })) : [];
    if (!practice || rows.some(({ row }) => !row)) return withoutBankRow().getTasks(sessionId, taskIds);
    // A refusal (the day's limit with several quizzes open, a lost connection) reaches the view.
    return Promise.all(rows.filter(({ id, row }) => awaitingFetch(id, row!.sessionId)).map(({ row }) => fetchBankTask(row!, practice.subject)));
  },
  async submitAttempt(request) {
    const bank = bankTask(request.sessionTaskId);
    if (!bank) return withoutBankRow().submitAttempt(request);
    const result = await settling(parseSessionTaskId(request.sessionTaskId)?.sessionId, () => call<AttemptResult>("/api/dashboard/attempts", { method: "POST", body: { ...request, sessionTaskId: bank.sessionTaskId } }));
    if (result.status !== "saved") applyReveal(bank.taskId, bank.sessionId, result.reveal);
    return result;
  },
  async getHint(request) {
    const bank = bankTask(request.sessionTaskId);
    if (!bank) return withoutBankRow().getHint(request);
    const result = await settling(parseSessionTaskId(request.sessionTaskId)?.sessionId, () => call<HintResult>("/api/dashboard/hints", { method: "POST", body: { ...request, sessionTaskId: bank.sessionTaskId } }));
    addHint(bank.taskId, bank.sessionId, result.n, result.text);
    return result;
  },
  async finishSession(sessionId) {
    await recallRows(sessionId);
    const practice = practiceById(sessionId);
    // Its own session, never one a shared task is also in: that one would be handed in instead.
    const session = practice?.bankSessionId ?? bankIdsOf(practice?.questionIds[0] ?? "")?.sessionId;
    if (!practice || !session) return withoutBankRow().finishSession(sessionId);
    const result = await settling(sessionId, () => call<FinishResult>(`/api/dashboard/sessions/${encodeURIComponent(session)}/finish`, { method: "POST" }));
    for (const row of result.results) {
      applyReveal(row.taskId, session, row.reveal);
      // A task never reached keeps no content, only its points: the score stays out of the whole quiz (brief L).
      if (awaitingFetch(row.taskId, session)) setUnreachedPoints(row.taskId, session, row.maxPoints);
    }
    regradeBankAnswers(sessionId);
    return { ...result, sessionId };
  },
  async getPapers({ exam, subject, level }) {
    // The bank's published papers: the sample papers never show while the bank is on (the route serves them only
    // while the dev test student isn't set up). Each CKE paper is registered for the views, as a session's tasks are.
    const params = new URLSearchParams();
    // A matura basic student sees the PP papers only; the extended level, both PP and PR (formuła 2023).
    if (exam) params.set("exam", exam === "matura" && level === "basic" ? "mp" : exam);
    if (subject) params.set("subject", subject);
    const papers = await call<PaperDTO[]>(`/api/dashboard/papers${params.size ? `?${params}` : ""}`);
    registerBankPapers(papers.filter((paper) => paper.source === "cke"));
    return papers;
  },
  getSimulationUsage: () => call<SimulationUsageDTO | null>("/api/dashboard/simulations/usage"),
  getPracticeUsage: () => call<PracticeUsageDTO | null>("/api/dashboard/practice/usage"),
  getReviewMistakes: (subject) => call<ReviewMistakeDTO[] | null>(`/api/dashboard/practice/mistakes${subject ? `?${new URLSearchParams({ subject })}` : ""}`),
  getOralPrompts: (subject) => localSource.getOralPrompts(subject),
  getRoadmap: (subject) => localSource.getRoadmap(subject),
  findTrainingByCode: (code) => localSource.findTrainingByCode(code),
};

/* ── The switch ──────────────────────────────────────────────────────────── */

/**
 * Which source the dashboard reads: the backend wherever the dashboard is on (lib/dashboard/enabled.ts). Only under
 * `next dev` do its routes fall back to the sample bank, while examax-dev isn't set up. This is the only switch.
 */
const DATA_SOURCE: "local" | "api" = DASHBOARD_ENABLED ? "api" : "local";

export const dataSource: DataSource = DATA_SOURCE === "local" ? localSource : apiSource;

/** Whether practices come from the bank (start_session): every entry point then starts through it, never from the sample bank. */
export const BANK_ON = DATA_SOURCE === "api";

/** The exam (and level) a profile's practices in a subject draw from: E8, or the Matura at that subject's level (D2; none while exploring). */
export function bankExamOf(profile: ExamProfile, subject: SubjectId): { exam: ExamCode; level?: LevelCode } {
  return profile.exam === "e8" ? { exam: "e8" } : { exam: "matura", ...(profile.exam === "matura" ? { level: subjectLevel(profile, subject) } : {}) };
}

/** The level to list a profile's papers at: extended when one subject is sat at the extended level (PP and PR come back), else basic. */
export function papersLevel(profile: ExamProfile): LevelCode {
  return profile.exam === "matura" && profile.level === "extended" && profile.extendedSubject ? "extended" : "basic";
}

/** Whether a paper is for this profile: an extended (PR) paper only in its extended subject (D2); every other paper as before. */
export function paperForProfile(paper: Pick<PaperDTO, "level" | "subject">, profile: ExamProfile) {
  return paper.level !== "extended" || subjectLevel(profile, paper.subject) === "extended";
}

/** A count's kinds, papers, years and "Tylko nowe" in the address (map.ts readTopicTotalQuery). */
function pickParams({ types, papers, years, onlyNew }: TaskPicks): Record<string, string> {
  return { ...(types?.length ? { types: types.join(",") } : {}), ...(papers?.length ? { papers: papers.join(",") } : {}), ...(years?.length ? { years: years.join(",") } : {}), ...(onlyNew ? { new: "1" } : {}) };
}

type Picked = { ids: string[]; config: PracticeConfig } | "no_tasks" | "no_mistakes" | "error" | PracticeRefusal;

/** A "Powtórka": the student's mistakes as they are now, at most the count asked for, never filled up with other tasks. */
async function pickMistakes(config: PracticeConfig): Promise<Picked> {
  const state = getState();
  try {
    const verified = await dataSource.getReviewMistakes(config.subject);
    const mistakes = mistakesOf(state, verified, config);
    if (!mistakes) return "error";
    const taskIds = mistakes.slice(0, Math.min(practiceLimit(state), Math.max(1, config.count)));
    if (!taskIds.length) return "no_mistakes";
    const session = await dataSource.getQuestions({
      subject: config.subject,
      ...bankExamOf(activeProfile(state), config.subject),
      topicKeys: config.topicIds,
      difficulty: "mixed",
      count: taskIds.length,
      mode: "review",
      taskIds,
      ...setupRequest(config, state.plan, true),
    });
    // Without the bank (the sample tasks in development) the route can't be asked for set tasks.
    const ids = verified ? (session.order ?? session.tasks).map((task) => task.id) : taskIds;
    return { ids, config: { ...config, count: ids.length } };
  } catch (error) {
    return refusalFromError(error, state.plan) ?? (error instanceof DataError && error.code === "EX404" && error.message === "no_tasks" ? "no_tasks" : "error");
  }
}

/**
 * A training's tasks from the bank (start_session), with the one fallback chain every start shares: the settings
 * as asked; with no task for them (EX404 no_tasks), the mixed level; then the whole subject. The tasks are
 * registered as questions; the settings that returned them come back with their ids. "no_tasks" when nothing
 * did, "error" on any other failure. The mode "Powtórka" takes the student's own mistakes instead (pickMistakes).
 */
export async function pickBankTasks(config: PracticeConfig, ai = false): Promise<Picked> {
  if (config.mode === "review") return pickMistakes(config);
  const state = getState();
  const profile = activeProfile(state);
  // What the student chose task by task (kinds, papers, years, shares, "Tylko nowe") is asked as it is: a wider set would be another training.
  const { papers, years, split, onlyNew } = setupWithin(config.setup, state.plan) ?? {};
  const exact = !!(config.kinds?.length || papers || years || split || onlyNew);
  const tries: PracticeConfig[] = exact ? [config] : [config, { ...config, difficulty: "mixed" }, { ...config, difficulty: "mixed", topicIds: [] }];
  for (const attempt of tries) {
    try {
      const session = await dataSource.getQuestions({
        subject: attempt.subject,
        ...(attempt.level && profile.exam === "matura" ? { exam: "matura" as const, level: attempt.level } : bankExamOf(profile, attempt.subject)),
        topicKeys: attempt.topicIds,
        difficulty: attempt.difficulty,
        count: Math.min(practiceLimit(state), Math.max(1, attempt.count)),
        mode: attempt.mode,
        ...(attempt.kinds?.length ? { kinds: typesOfKinds(attempt.kinds) } : {}),
        ...setupRequest(attempt, state.plan),
        ...(ai ? { ai } : {}),
      });
      return { ids: (session.order ?? session.tasks).map((task) => task.id), config: attempt };
    } catch (error) {
      // The plan's limits: a fallback with other settings would be refused the same way.
      const refusal = refusalFromError(error, state.plan);
      if (refusal) return refusal;
      if (!(error instanceof DataError && error.code === "EX404" && error.message === "no_tasks")) return "error";
    }
  }
  return "no_tasks";
}

// The store's routines start through the bank too (it can't import this module without a cycle).
if (BANK_ON) setBankPicker(async (config) => {
  const picked = await pickBankTasks(config);
  return typeof picked === "string" || !("ids" in picked) ? null : picked.ids;
});

/**
 * "Daj inny przykład" for a CKE task: the bank's next task on the same concept or topic, added to its session
 * right after this one (add_session_task). The new task's id and row, registered as a question, or null when none is left.
 */
export async function addBankSimilar(practice: Practice, questionId: string): Promise<{ id: string; sessionTaskId?: string } | null> {
  const bank = rowOf(practice, questionId);
  const { subject } = practice;
  if (!BANK_ON || !bank) return null;
  const { task } = await settling(practice.id, () => call<{ task: TaskDTO | null }>(`/api/dashboard/sessions/${encodeURIComponent(bank.sessionId)}/similar`, { method: "POST", body: { sessionTaskId: bank.sessionTaskId } }));
  if (!task) return null;
  registerSession(bank.sessionId, subject, [task]);
  return { id: task.id, sessionTaskId: task.sessionTaskId ?? undefined };
}

/** A task being fetched, once: the view reaching a task while its fetch is still on the way joins it. */
const inFlight = new Map<string, Promise<TaskDTO>>();

/** One task of its bank session (get_session_task: delivered, and counted, the first time), registered as a question. */
function fetchBankTask(bank: { sessionId: string; sessionTaskId: string }, subject: SubjectId): Promise<TaskDTO> {
  const running = inFlight.get(bank.sessionTaskId);
  if (running) return running;
  const read = call<TaskDTO[]>(`/api/dashboard/sessions/${encodeURIComponent(bank.sessionId)}/tasks?task=${encodeURIComponent(bank.sessionTaskId)}`).then(([task]) => {
    registerSession(bank.sessionId, subject, [task]);
    return task;
  });
  inFlight.set(bank.sessionTaskId, read);
  const clear = () => inFlight.delete(bank.sessionTaskId);
  read.then(clear, clear);
  return read;
}

/**
 * The next task, fetched once the student has answered the one before it (the director's rule, 12 Dec 2026): never
 * on show, so a task opened and left pulls nothing in. A refusal here waits for the student to reach that task.
 */
export async function fetchAfterAnswer(practice: Practice, questionId: string | undefined) {
  const row = BANK_ON && questionId ? rowOf(practice, questionId) : null;
  if (!row || !awaitingFetch(questionId!, row.sessionId)) return;
  await fetchBankTask(row, practice.subject).catch(() => undefined);
}

/* ── Papers from the bank: a training from the paper, and a simulation ──── */

/**
 * A bank paper started as a simulation (exam mode: the paper's own time, no hints, the key at hand-in) or as a
 * training from the paper (no clock). Its tasks are registered as questions; their ids, in the paper's order.
 */
export async function startBankPaper(slug: string, subject: SubjectId, as: "simulation" | "training"): Promise<string[]> {
  const response = await call<QuestionsResponse>(`/api/dashboard/papers/${encodeURIComponent(slug)}/start`, { method: "POST", body: { as, examProfileId: activeProfile(getState()).id } });
  // A training's order (fetched a task at a time); a sitting's whole sheet.
  if (response.order) registerOrder(response.sessionId, subject, response.order);
  registerSession(response.sessionId, subject, response.tasks);
  return (response.order ?? response.tasks).map((task) => task.id);
}

/** The student's sitting still open on the bank, whole and without solutions (`/me?parts=sitting`): one session or none. */
const openSitting = async () => {
  const page = await call<MeHistoryPage>("/api/dashboard/me?parts=sitting");
  const session = page.sessions.find((candidate) => candidate.paperSlug);
  return session ? { session, tasks: page.tasks } : null;
};

/** A sitting still running on the bank (another tab or device). */
export type RunningSitting = { sessionId: string; paperSlug: string; startedAt: string; deadline: string | null };

/** The student's sitting that is still open on the bank, if any (development: the dev route's snapshot). */
export async function runningBankSitting(): Promise<RunningSitting | null> {
  if (!BANK_ON) return null;
  const latest = (await openSitting())?.session;
  return latest && (!latest.deadline || Date.parse(latest.deadline) > Date.now()) ? { sessionId: latest.id, paperSlug: latest.paperSlug!, startedAt: latest.startedAt, deadline: latest.deadline } : null;
}

/**
 * A running bank sitting taken up in this browser: its tasks registered as questions, in the paper's order, with the
 * answers already saved on the bank (the last one per task).
 */
export async function resumeBankSitting(sessionId: string, subject: SubjectId): Promise<ReturnType<typeof sittingOf>> {
  const open = await openSitting();
  if (open?.session.id !== sessionId) throw new DataError("EX404", "unknown_session");
  return sittingOf(open.tasks, open.session, subject);
}

/** A bank sitting's tasks registered as questions in the paper's order, with the last answer saved per task. */
function sittingOf(content: MeHistoryPage["tasks"], session: MeHistoryPage["sessions"][number], subject: SubjectId) {
  const ordered = [...session.tasks].sort((a, b) => a.position - b.position);
  // A row the bank never delivered comes without content (brief L5): kept in its place as a slot, fetched when reached.
  const undelivered = ordered.filter((row) => !content[row.taskId]);
  if (undelivered.length) registerOrder(session.id, subject, undelivered.map((row) => ({ id: row.taskId, sessionTaskId: row.sessionTaskId })));
  const tasks = ordered.flatMap((row) => (content[row.taskId] ? [{ ...content[row.taskId], sessionTaskId: row.sessionTaskId } as TaskDTO] : []));
  registerSession(session.id, subject, tasks);
  return {
    questionIds: ordered.map((row) => row.taskId),
    answers: ordered.flatMap((row) => (row.attempt?.answerRaw ? [{ questionId: row.taskId, value: row.attempt.answerRaw }] : [])),
    notes: ordered.flatMap((row) => row.notes.map((note) => ({ id: note.id, questionId: row.taskId, text: note.text, at: note.createdAt }))),
    flagged: ordered.filter((row) => row.flagged).map((row) => row.taskId),
  };
}

/** A bank paper's id is its slug ("matura-2026-05-pol-pr", "e8-2025-05-mat"); the sample papers' aren't. */
const BANK_SLUG = /^(matura|e8)-[a-z0-9-]*\d{4}/;
const isBankPaper = (paperId: string) => !!PAPER_BY_ID[paperId]?.bank || BANK_SLUG.test(paperId);

/**
 * Started sittings of bank papers this browser still shows as running, though the bank no longer has them open
 * (handed in or ended on another device, or a broken restore before B5): never shown as running again. One with no
 * tasks is dropped; any other is closed here as ended, its answers kept. The bank's one open sitting, if any, stays.
 */
function settleStaleSittings(openSessionId: string | null) {
  const stale = getState().simulations.filter((attempt) => {
    if (attempt.status !== "in_progress" || attempt.sealed) return false;
    if (!isBankPaper(attempt.paperId)) return false;
    const session = attempt.bankSessionId ?? bankIdsOf(attempt.questionIds[0] ?? "")?.sessionId ?? null;
    return !openSessionId || session !== openSessionId;
  });
  if (!stale.length) return;
  dropEmptySittings();
  for (const attempt of stale) if (attempt.questionIds.length) finishSimulation(attempt.id, "ended");
}

/**
 * The student's sitting still open on the bank, restored in this browser (B5, 2026-11-26): after a reload, in a new
 * or cleared browser, on another device. Its tasks, the answers saved so far, the bank's own start and deadline and
 * its notes come back; a sitting whose time ran out while away is handed in, and `expired` says the report is next.
 * Null when nothing is open (or the bank is off).
 */
export async function restoreRunningSitting(): Promise<{ attemptId: string; expired: boolean } | null> {
  if (!BANK_ON) return null;
  const sitting = await openSitting();
  const open = sitting?.session;
  const paper = open?.paperSlug ? PAPER_BY_ID[open.paperSlug] : undefined;
  settleStaleSittings(open?.id ?? null);
  if (!sitting || !open || !paper) return null;
  const deadline = open.deadline ?? new Date(Date.parse(open.startedAt) + paper.minutes * 60_000).toISOString();
  const expired = Date.parse(deadline) <= Date.now();
  const here = getState().simulations.find((attempt) => attempt.bankSessionId === open.id && attempt.status === "in_progress");
  if (here && !here.sealed && here.questionIds.length && here.questionIds.every((id) => questionOf(here, id)) && !expired) return { attemptId: here.id, expired: false };
  const { questionIds, answers, notes, flagged } = sittingOf(sitting.tasks, open, paper.subject);
  const attemptId = restoreSimulation({ sessionId: open.id, paperId: paper.id, questionIds, startedAt: open.startedAt, deadline, answers, notes, flagged });
  if (!attemptId) return null;
  if (expired) {
    await handInBankSitting(attemptId);
    finishSimulation(attemptId, "completed");
  }
  return { attemptId, expired };
}

/** Ends a sitting running on the bank (finish_session), so a new one can start. */
export async function endBankSitting(sessionId: string) {
  await call<FinishResult>(`/api/dashboard/sessions/${encodeURIComponent(sessionId)}/finish`, { method: "POST" });
}

/** A sitting's answers waiting to be saved (submit_attempt keeps the last one, ungraded, until hand-in). */
const sittingSaves = new Map<string, { timer?: ReturnType<typeof setTimeout>; run: () => Promise<void> }>();
const SAVE_DELAY = 700;

/**
 * Saves a sitting's answer on the bank shortly after the student stops changing it. Only a CKE task in a bank sitting;
 * an emptied answer stays as last saved (the bank has no "no answer" once one was given). `onError` hears a failure.
 */
export function saveSittingAnswer(attemptId: string, question: Question, value: string, timeMs: number, onError: () => void) {
  if (!isCkeTask(question.id) || !value.trim()) return;
  const key = `${attemptId}:${question.id}`;
  const previous = sittingSaves.get(key);
  if (previous) clearTimeout(previous.timer);
  const run = async (): Promise<void> => {
    // Offline (E8) the answer stays in the sheet and waits here; it goes when the connection is back.
    if (connectionDown()) return void sittingSaves.set(key, { run });
    sittingSaves.delete(key);
    try {
      await apiSource.submitAttempt({ sessionTaskId: sessionTaskIdOf(attemptId, question.id), answer: normalizeAnswer(question, value), answerRaw: value, timeMs });
    } catch (error) {
      // Lost to the network: kept for the reconnect, no error line (the banner says it). A newer answer replaces it.
      if (unreached(error)) {
        if (!sittingSaves.has(key)) sittingSaves.set(key, { run });
        return;
      }
      // After the official time the bank takes nothing more (EX410): the paper is handed in as it stands.
      if (!(error instanceof DataError && error.code === "EX410")) onError();
    }
  };
  sittingSaves.set(key, { timer: setTimeout(() => void run(), SAVE_DELAY), run });
}

// Back online: the sittings' answers kept offline go first, before anything is handed in.
onReconnect(async () => {
  const waiting = [...sittingSaves.values()];
  for (const save of waiting) clearTimeout(save.timer);
  await Promise.all(waiting.map((save) => save.run()));
});

/** Saves every answer still waiting, now. */
async function flushSittingSaves(attemptId: string) {
  const waiting = [...sittingSaves.entries()].filter(([key]) => key.startsWith(`${attemptId}:`));
  for (const [, save] of waiting) clearTimeout(save.timer);
  await Promise.all(waiting.map(([, save]) => save.run()));
}

/** The hand-ins under way: the clock, the button and another page's check join the same one. */
const handing = new Map<string, Promise<void>>();

/**
 * Hands a bank sitting in: the last answers saved, finish_session (every result with CKE's key and the explanation),
 * then the sitting's answers graded here against those keys. Resolves only once the bank has it; a sample sitting has
 * nothing to hand in there.
 */
export function handInBankSitting(attemptId: string): Promise<void> {
  const running = handing.get(attemptId);
  if (running) return running;
  const run = handIn(attemptId).finally(() => handing.delete(attemptId));
  handing.set(attemptId, run);
  return run;
}

/**
 * The bank's session is the sitting's own (`bankSessionId`), never only what the task cache says: with the cache gone
 * this returned as if handed in, and the exam stayed open on the bank (23 Dec 2026). Without either, the bank is asked
 * for its open sitting of this paper; none is an error.
 */
async function handIn(attemptId: string) {
  const attempt = getState().simulations.find((candidate) => candidate.id === attemptId);
  if (!attempt) return;
  let sessionId = attempt.bankSessionId ?? bankIdsOf(attempt.questionIds[0] ?? "")?.sessionId ?? null;
  if (!sessionId && !isBankPaper(attempt.paperId)) return;
  if (!sessionId || attempt.questionIds.some((id) => !questionOf(attempt, id))) {
    const known = sessionId;
    // The tasks too, so the keys have something to go on; the hand-in itself never waits for them.
    const open = await openSitting().catch((error: unknown) => {
      if (known) return null;
      throw error;
    });
    if (open && (known ? open.session.id === known : open.session.paperSlug === attempt.paperId)) {
      sessionId = open.session.id;
      sittingOf(open.tasks, open.session, open.session.subject);
    }
  }
  if (!sessionId) throw new DataError("EX404", "unknown_session");
  await flushSittingSaves(attemptId);
  try {
    const result = await call<FinishResult>(`/api/dashboard/sessions/${encodeURIComponent(sessionId)}/finish`, { method: "POST" });
    for (const row of result.results) applyReveal(row.taskId, sessionId, row.reveal);
    regradeSimulation(attemptId);
  } catch (error) {
    // Handed in already (another device, or the answer to an earlier try was lost): its results are read back instead.
    if (!(error instanceof DataError && error.code === "EX410" && error.message.endsWith("session_finished"))) throw error;
    const { takeSitting } = await import("@/lib/dashboard/history");
    if (!(await takeSitting(attemptId, sessionId))) throw error;
  }
}

/** Expired sittings the bank didn't take: asked again after half a minute (a page's clock calls every second). */
const refusedAt = new Map<string, number>();

/**
 * Hands in every sitting whose official time ran out while no page was open: a bank sitting on the bank first (its
 * keys come back), then each one here. One the bank didn't take stays open and is tried again. Returns how many were
 * handed in.
 */
export async function handInExpiredSittings(now = Date.now()): Promise<number> {
  const expired = getState().simulations.filter((attempt) => attempt.status === "in_progress" && !attempt.sealed && new Date(attempt.deadline).getTime() <= now && now - (refusedAt.get(attempt.id) ?? 0) > 30_000);
  const handed = await Promise.all(expired.map((attempt) => handInBankSitting(attempt.id).then(() => true, () => false)));
  expired.forEach((attempt, index) => {
    if (handed[index]) finishSimulation(attempt.id, "completed");
    else refusedAt.set(attempt.id, Date.now());
  });
  return handed.filter(Boolean).length;
}
