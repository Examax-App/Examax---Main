import { readSetup, sessionSettings } from "@/lib/dashboard/setup";
import { LETTERS } from "@/lib/dashboard/bank/types";
import { getQuestion, grade, parseNumber, questionsFor, type Question } from "@/lib/dashboard/bank";
import type { QuestionKind } from "@/lib/dashboard/bank/types";
import { CHAPTERS } from "@/lib/dashboard/curriculum";
import { ORAL_CRITERIA, ORAL_PREP_SECONDS, ORAL_SPEAK_SECONDS, ORAL_TASKS, type OralSubject } from "@/lib/dashboard/oral";
import { paperQuestionIds, type Paper } from "@/lib/dashboard/papers";
import { PRACTICE_MAX } from "@/lib/dashboard/plans";
import type { ApiError, AttemptRequest, AttemptResult, DifficultyCode, ExamCode, ExamTagCode, HintRequest, LevelCode, OralPromptDTO, PaperDTO, QuestionsRequest, RevealDTO, SessionMode, SubjectCode, TaskDTO, TaskType, TopicCountDTO, TopicDTO } from "@/lib/dashboard/data/contract";

/*
 * Pure mappings between today's sample content and the wire format
 * (contract.ts), and the checks every endpoint runs on its input. No state,
 * no browser: the local source (source.ts) and the dev routes
 * (app/api/dashboard/*) both use them, so the two can't drift.
 */

/* ── Content → DTO ───────────────────────────────────────────────────────── */

/** The bank's kinds as `task_type`s. "text" (a word or phrase from a list of accepted forms) has no SQL grader yet: see DATA-CONTRACT.md, "Backend needs". */
export const KIND_TO_TYPE: Record<QuestionKind, TaskType> = { choice: "closed_single", numeric: "numeric", text: "open_short", open: "open_long" };
const TYPE_TO_KIND: Partial<Record<TaskType, QuestionKind>> = { closed_single: "choice", closed_multi: "choice", true_false: "choice", match: "choice", numeric: "numeric", open_short: "text", open_long: "open" };

/** The builder's four kinds as the bank's task types, the split topic_task_kinds counts by (20261129140000). */
export const KIND_TYPES: Record<QuestionKind, TaskType[]> = { choice: ["closed_single", "closed_multi", "true_false", "match"], text: ["open_short"], numeric: ["numeric"], open: ["open_long"] };
export const typesOfKinds = (kinds: QuestionKind[]) => [...new Set(kinds.flatMap((kind) => KIND_TYPES[kind]))];

/** A question as a task the student may see: prompt, choices and the printed form only — never the answer, hints or solution. */
export function taskOf(question: Question, sessionTaskId: string | null = null, position = 1): TaskDTO {
  return {
    id: question.id,
    sessionTaskId,
    // A sample task has no printed number: its place in the session stands in.
    number: String(position),
    type: KIND_TO_TYPE[question.kind],
    contentMd: [question.prompt, ...(question.data ?? [])].join("\n\n"),
    choices: question.choices ? question.choices.map((md, index) => ({ key: LETTERS[index], md })) : null,
    answerSpec: question.unit ? { unit: question.unit } : null,
    maxPoints: question.points,
    difficulty: question.difficulty === "mixed" ? null : question.difficulty,
    topicKeys: [question.topicId],
    // Sample tasks have no paper; a CKE task names its paper and page once papers are rows.
    source: null,
    group: null,
    assets: [],
    // No transcript before an attempt (F3), as the bank: it comes with the reveal.
    ...(question.listening ? { listening: { transcript: null, audioUrl: null, lang: question.listening.lang } } : {}),
  };
}

/** What a question reveals once its answer is final (`task_solutions` + `task_explanations`). */
export function revealOf(question: Question): RevealDTO {
  return {
    answer: solutionOf(question),
    criteria: question.criteria?.map(({ name, points, miss }) => ({ name, points, description: miss })) ?? null,
    officialSolutionMd: null,
    steps: question.solution,
    mistakes: question.mistakes,
    explanationMd: null,
    ...(question.listening ? { transcriptMd: question.listening.transcript } : {}),
  };
}

/** `task_solutions.answer` in SCHEMA.md's shapes. */
function solutionOf(question: Question): Record<string, unknown> {
  if (question.kind === "choice") return { choice: question.answer };
  if (question.kind === "numeric") return { values: question.answer.split(";").map((value) => parseNumber(value)), ordered: false };
  if (question.kind === "text") return { accepted: question.answer.split("|") };
  return { model: question.answer };
}

/** What the student typed, normalised by the app's one parser before it is sent (SCHEMA.md §9). */
export function normalizeAnswer(question: Pick<Question, "kind" | "cke" | "parts" | "multi">, raw: string): Record<string, unknown> {
  const value = raw.trim();
  // A CKE task in the bank's own shapes (private.valid_answer).
  if (question.cke) {
    const type = question.cke.type;
    if (type === "true_false") return { statements: value.split(";").map((letter) => letter === "P") };
    if (type === "match") return { gaps: value.split(";") };
    if (type === "closed_multi") return { choices: value.split("") };
    if (type === "open_short" || type === "open_long") return { text: raw };
  }
  if (question.kind === "choice") return { choice: value.toUpperCase() };
  if (question.kind === "numeric") return { values: value.split(";").map((part) => parseNumber(part)), ordered: false };
  if (question.kind === "text") return { text: value };
  return { model: value };
}

/** `submit_attempt`'s answer for one task: saved in test and exam mode, graded with its reveal otherwise, open answers waiting for marking. */
export function attemptResultOf(question: Question, raw: string, mode: SessionMode): AttemptResult {
  if (mode === "test" || mode === "exam") return { status: "saved" };
  if (question.kind === "open") return { status: "awaiting_marking", reveal: revealOf(question) };
  const result = grade(question, raw);
  return { status: "graded", correct: result.correct, points: result.points, maxPoints: question.points, reveal: revealOf(question) };
}

/** The curriculum of a subject as `topics` rows: chapters first, then their topics, within the exam when one is given. */
export function topicsOf(subject: SubjectCode, exam?: ExamCode, level?: LevelCode): TopicDTO[] {
  const tags = exam ? examTagsFor(exam, level) : null;
  const out: TopicDTO[] = [];
  let order = 0;
  for (const chapter of CHAPTERS.filter((candidate) => candidate.subject === subject)) {
    const topics = chapter.topics.filter((topic) => !tags || topic.exams.some((tag) => tags.includes(tag)));
    if (!topics.length) continue;
    out.push({ key: chapter.id, kind: "chapter", subject, parentKey: null, name: chapter.name, description: null, sortOrder: order++, exams: [], concepts: [] });
    for (const topic of topics) out.push({ key: topic.id, kind: "topic", subject, parentKey: chapter.id, name: topic.name, description: topic.description || null, sortOrder: order++, exams: topic.exams, concepts: topic.concepts });
  }
  return out;
}

/** The exam tags a request covers: E8; the basic matura; the extended matura with the basic under it; or both levels when none is given. The oral matura has its own prompts. */
export function examTagsFor(exam: ExamCode, level?: LevelCode): ExamTagCode[] {
  if (exam === "e8") return ["e8"];
  return level === "basic" ? ["mp"] : ["mp", "mr"];
}

/** A paper as a `papers` row. Sample papers have no CKE code, PDF or date. */
export function paperOf(paper: Paper): PaperDTO {
  const year = Number(paper.session.match(/\d{4}/)?.[0] ?? 0);
  const ids = paperQuestionIds(paper);
  const pointsTotal = ids.reduce((sum, id) => sum + (getQuestion(id)?.points ?? 0), 0);
  return { slug: paper.id, exam: paper.exam, level: paper.level, subject: paper.subject, year, session: "main", heldOn: null, ckeCode: null, minutes: paper.minutes, formulaSheet: paper.formulaSheet, calculator: paper.calculator, pointsTotal, pdfUrl: null, source: paper.source, taskCount: ids.length, simulation: true };
}

/** Matura ustna task cards as prompts. */
export function oralPromptsOf(subject: OralSubject): OralPromptDTO[] {
  return ORAL_TASKS[subject].map((text, index) => ({ id: `${subject}-oral-${index + 1}`, subject, text, criteria: ORAL_CRITERIA[subject], prepSeconds: ORAL_PREP_SECONDS, speakSeconds: ORAL_SPEAK_SECONDS }));
}

/**
 * Tasks for a request, without a student's history (the dev route has none): within the subject and
 * exam, the topics asked for, the level, the kinds, minus the excluded, in random order. The client's
 * local source picks with the engine instead, which also weighs the student's mistakes.
 */
export function pickForRequest(request: QuestionsRequest): Question[] {
  const tags = examTagsFor(request.exam, request.level);
  const kinds = request.kinds?.map((type) => TYPE_TO_KIND[type]).filter(Boolean);
  const excluded = new Set(request.excludeIds ?? []);
  const pool = questionsFor(request.subject).filter(
    (question) =>
      question.exams.some((tag) => tags.includes(tag)) &&
      (!request.topicKeys.length || request.topicKeys.includes(question.topicId)) &&
      (!request.difficulty || request.difficulty === "mixed" || question.difficulty === request.difficulty) &&
      (!kinds?.length || kinds.includes(question.kind)) &&
      !excluded.has(question.id),
  );
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  return pool.slice(0, request.count);
}

/** A local session task's id: the session and the task, as `session_tasks.id` will be one uuid. */
export const sessionTaskIdOf = (sessionId: string, taskId: string) => `${sessionId}:${taskId}`;
export function parseSessionTaskId(value: string): { sessionId: string; taskId: string } | null {
  const at = value.lastIndexOf(":");
  return at > 0 && at < value.length - 1 ? { sessionId: value.slice(0, at), taskId: value.slice(at + 1) } : null;
}

/* ── Input checks (the endpoints, and later the RPCs' early checks) ──────── */

const SUBJECTS: SubjectCode[] = ["math", "polish", "english"];
const EXAMS: ExamCode[] = ["e8", "matura"];
const LEVELS: LevelCode[] = ["basic", "extended"];
const DIFFICULTIES: Array<DifficultyCode | "mixed"> = ["easy", "medium", "hard", "advanced", "mixed"];
const TYPES: TaskType[] = ["closed_single", "closed_multi", "true_false", "match", "numeric", "open_short", "open_long"];
const MODES: SessionMode[] = ["learning", "test", "review", "exam"];
const ID = /^[A-Za-z0-9._~:-]{1,120}$/;

type Checked<T> = { ok: true; value: T } | { ok: false; error: ApiError };
const invalid = (message: string): { ok: false; error: ApiError } => ({ ok: false, error: { code: "EX422", message } });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value);
const ids = (value: unknown, max: number) => (Array.isArray(value) && value.length <= max && value.every((id) => typeof id === "string" && ID.test(id)) ? (value as string[]) : null);

export function readQuestionsRequest(body: unknown): Checked<QuestionsRequest> {
  if (!isObject(body)) return invalid("Expected a JSON object.");
  const { subject, exam, level, topicKeys = [], difficulty, kinds, count, mode, excludeIds, taskIds, skipMissing, diagnostic, examProfileId, ai, startId, papers, years, split, order, onlyNew, settings } = body;
  if (!oneOf(SUBJECTS, subject)) return invalid("subject must be math, polish or english.");
  if (!oneOf(EXAMS, exam)) return invalid("exam must be e8 or matura.");
  if (level !== undefined && !oneOf(LEVELS, level)) return invalid("level must be basic or extended.");
  const topics = ids(topicKeys, 100);
  if (!topics) return invalid("topicKeys must be at most 100 topic keys.");
  if (difficulty !== undefined && !oneOf(DIFFICULTIES, difficulty)) return invalid("difficulty is not a known level.");
  if (kinds !== undefined && !(Array.isArray(kinds) && kinds.length <= TYPES.length && kinds.every((kind) => oneOf(TYPES, kind)))) return invalid("kinds must be task types.");
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > PRACTICE_MAX) return invalid(`count must be a whole number from 1 to ${PRACTICE_MAX}.`);
  if (!oneOf(MODES, mode)) return invalid("mode must be learning, test, review or exam.");
  const excluded = excludeIds === undefined ? undefined : ids(excludeIds, 200);
  if (excluded === null) return invalid("excludeIds must be at most 200 task ids.");
  const chosen = taskIds === undefined ? undefined : ids(taskIds, 60);
  if (chosen === null || (chosen && !chosen.length)) return invalid("taskIds must be 1 to 60 task ids.");
  if (skipMissing !== undefined && (typeof skipMissing !== "boolean" || !chosen)) return invalid("skipMissing goes with taskIds.");
  if (diagnostic !== undefined && typeof diagnostic !== "boolean") return invalid("diagnostic must be a boolean.");
  if (diagnostic && (mode !== "test" || !topics.length || topics.length > 50 || chosen)) return invalid("a diagnostic is a test over 1 to 50 roadmap topics.");
  if (examProfileId !== undefined && !(typeof examProfileId === "string" && /^[\w.:-]{1,64}$/.test(examProfileId))) return invalid("examProfileId is not an id.");
  if (ai !== undefined && typeof ai !== "boolean") return invalid("ai must be a boolean.");
  // The builder's settings, by the one reader (lib/dashboard/setup.ts): what it wouldn't keep whole is refused.
  const help = isObject(settings) ? settings : {};
  const asked = { papers, years, split, order, onlyNew };
  const setup = readSetup({ ...asked, formulas: help.formulas, points: help.points, help }, topics.length) ?? {};
  for (const [key, value] of Object.entries(asked)) if (value !== undefined && JSON.stringify(value) !== JSON.stringify(setup[key as keyof typeof asked])) return invalid(`${key} is not a known setting.`);
  const kept = sessionSettings(setup, "learning") ?? {};
  if (settings !== undefined && (!isObject(settings) || Object.keys(settings).some((key) => settings[key] !== kept[key]))) return invalid("settings are not known.");
  if (startId !== undefined && !(typeof startId === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(startId))) return invalid("startId must be a uuid.");
  return { ok: true, value: { subject, exam, ...(level ? { level } : {}), topicKeys: topics, ...(difficulty ? { difficulty } : {}), ...(kinds ? { kinds: kinds as TaskType[] } : {}), count, mode, ...(excluded ? { excludeIds: excluded } : {}), ...(chosen ? { taskIds: chosen } : {}), ...(skipMissing ? { skipMissing: true } : {}), ...(diagnostic ? { diagnostic: true } : {}), ...(examProfileId ? { examProfileId } : {}), ...(ai ? { ai: true } : {}), ...(startId ? { startId } : {}), ...(papers ? { papers: setup.papers } : {}), ...(years ? { years: setup.years } : {}), ...(split ? { split: setup.split } : {}), ...(order ? { order: setup.order } : {}), ...(onlyNew ? { onlyNew: true as const } : {}), ...(Object.keys(kept).length ? { settings: kept } : {}) } };
}

/**
 * The bank's exam codes for an exam and level, one rule for start_session's filters, the builder's counts and the
 * tutor's proposals. Formuła 2023: every maturzysta also sits the basic paper, so the extended level takes PP and PR
 * together; the basic level PP only; no level (a student still exploring) both, as the sample bank does.
 */
export function bankExams(exam: ExamCode, level?: LevelCode | null): string[] {
  return exam === "e8" ? ["e8"] : level === "basic" ? ["mp"] : ["mp", "mr"];
}

/** What narrows a count besides topics and level: kinds, papers, years, "Tylko nowe". */
export type TaskPicks = { types?: TaskType[]; papers?: string[]; years?: number[]; onlyNew?: true };

/** GET ?subject=&exam=&level=&topics=k1,k2 for the topic counts and the total: the topics query, plus up to 50 topic keys. */
export function readTopicTotalQuery(params: URLSearchParams): Checked<TaskPicks & { subject: SubjectCode; exam: ExamCode; level?: LevelCode; topicKeys: string[]; difficulty?: "easy" | "medium" | "hard" }> {
  const base = readTopicsQuery(params);
  if (!base.ok) return base;
  if (!base.value.exam) return invalid("exam must be e8 or matura.");
  // Zadania and "Tylko nowe" (20261223200000_builder_filters), as the start sends them.
  const list = (name: string) => params.get(name)?.split(",").filter(Boolean);
  const types = list("types");
  if (types && !(types.length <= TYPES.length && types.every((type) => oneOf(TYPES, type)))) return invalid("types must be task types.");
  const asked = { ...(list("papers") ? { papers: list("papers") } : {}), ...(list("years") ? { years: list("years")!.map(Number) } : {}) };
  const setup = readSetup(asked, 0) ?? {};
  if (JSON.stringify(asked) !== JSON.stringify({ ...(setup.papers ? { papers: setup.papers } : {}), ...(setup.years ? { years: setup.years } : {}) })) return invalid("papers or years are not known.");
  const picks = { ...(types?.length ? { types: types as TaskType[] } : {}), ...setup, ...(params.get("new") === "1" ? { onlyNew: true as const } : {}) };
  const raw = params.get("topics");
  const topicKeys = ids(raw ? raw.split(",") : [], 50);
  if (!topicKeys) return invalid("topics must be at most 50 topic keys.");
  // A level the practice is picked at (none or "mixed": every level); the sample bank's "advanced" is CKE's "hard".
  const rawDifficulty = params.get("difficulty") ?? undefined;
  if (rawDifficulty !== undefined && !oneOf(DIFFICULTIES, rawDifficulty)) return invalid("difficulty is not a known level.");
  const difficulty = rawDifficulty === "advanced" ? "hard" : rawDifficulty === "mixed" ? undefined : rawDifficulty;
  return { ok: true, value: { subject: base.value.subject, exam: base.value.exam, ...(base.value.level ? { level: base.value.level } : {}), topicKeys, ...(difficulty ? { difficulty } : {}), ...picks } };
}

/** The sample bank's counts, as the bank's topic_task_counts and topic_task_total give them (each question once). */
export function sampleTopicCounts(subject: SubjectCode): TopicCountDTO[] {
  const counts = new Map<string, number>();
  for (const question of questionsFor(subject)) counts.set(question.topicId, (counts.get(question.topicId) ?? 0) + 1);
  return [...counts].map(([key, published]) => ({ key, published }));
}
export function sampleTaskTotal(subject: SubjectCode, topicKeys: string[]): number {
  return questionsFor(subject).filter((question) => !topicKeys.length || topicKeys.some((key) => question.topicId === key || question.topicId.startsWith(`${key}.`))).length;
}

/** The sample bank's `sampleTaskTotal`, split by the app's four kinds (the builder's "Zadania" chips). */
export function sampleTaskKinds(subject: SubjectCode, topicKeys: string[]): TaskKindCounts {
  const counts: TaskKindCounts = { choice: 0, text: 0, numeric: 0, open: 0 };
  for (const question of questionsFor(subject)) if (!topicKeys.length || topicKeys.some((key) => question.topicId === key || question.topicId.startsWith(`${key}.`))) counts[question.kind] += 1;
  return counts;
}

/** How many tasks of each kind a practice on these filters can draw from (topic_task_kinds). */
export type TaskKindCounts = Record<QuestionKind, number>;

export function readAttemptRequest(body: unknown): Checked<AttemptRequest> {
  if (!isObject(body)) return invalid("Expected a JSON object.");
  const { sessionTaskId, answer, answerRaw, timeMs } = body;
  if (typeof sessionTaskId !== "string" || !ID.test(sessionTaskId)) return invalid("sessionTaskId is not a session task.");
  if (!isObject(answer)) return invalid("answer must be an object.");
  if (JSON.stringify(answer).length > 8192) return { ok: false, error: { code: "EX413", message: "answer is over 8 KB." } };
  if (typeof answerRaw !== "string") return invalid("answerRaw must be text.");
  if (answerRaw.length > 5000) return { ok: false, error: { code: "EX413", message: "answerRaw is over 5000 characters." } };
  if (typeof timeMs !== "number" || !Number.isFinite(timeMs) || timeMs < 0) return invalid("timeMs must be a non-negative number.");
  return { ok: true, value: { sessionTaskId, answer, answerRaw, timeMs: Math.round(timeMs) } };
}

export function readHintRequest(body: unknown): Checked<HintRequest> {
  if (!isObject(body)) return invalid("Expected a JSON object.");
  const { sessionTaskId, n } = body;
  if (typeof sessionTaskId !== "string" || !ID.test(sessionTaskId)) return invalid("sessionTaskId is not a session task.");
  if (n !== 1 && n !== 2 && n !== 3) return invalid("n must be 1, 2 or 3.");
  return { ok: true, value: { sessionTaskId, n } };
}

export function readTopicsQuery(params: URLSearchParams): Checked<{ subject: SubjectCode; exam?: ExamCode; level?: LevelCode }> {
  const subject = params.get("subject");
  const exam = params.get("exam") ?? undefined;
  const level = params.get("level") ?? undefined;
  if (!oneOf(SUBJECTS, subject)) return invalid("subject must be math, polish or english.");
  if (exam !== undefined && !oneOf(EXAMS, exam)) return invalid("exam must be e8 or matura.");
  if (level !== undefined && !oneOf(LEVELS, level)) return invalid("level must be basic or extended.");
  return { ok: true, value: { subject, ...(exam ? { exam } : {}), ...(level ? { level } : {}) } };
}
