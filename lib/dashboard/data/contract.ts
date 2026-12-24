/*
 * The dashboard's wire format: what the backend sends and accepts. Named after
 * docs/database/SCHEMA.md — each field says which column (or RPC argument) it
 * is. The local source (source.ts) maps today's sample bank onto these types,
 * and the backend will fill them from Postgres; the views never see a row.
 *
 * Never on the wire before an attempt: a task's answer, its criteria, CKE's
 * solution, Examax's hints and steps (`task_solutions`, `task_explanations`
 * are locked). They come back only from `submitAttempt`, `getHint` and
 * `finishSession`. Full mapping and examples: docs/backend/DATA-CONTRACT.md.
 */

/** `exams.kind` — the exam a profile prepares for. */
export type ExamCode = "e8" | "matura";
/** `exams.code` — the app's ExamTag: e8, matura podstawowa / rozszerzona / ustna. */
export type ExamTagCode = "e8" | "mp" | "mr" | "mu";
/** `subjects.code`. */
export type SubjectCode = "math" | "polish" | "english";
/** `exams.level`. */
export type LevelCode = "basic" | "extended";
/** `tasks.difficulty` (generated from `tasks.facility`); "advanced" is the sample bank's own extra level. */
export type DifficultyCode = "easy" | "medium" | "hard" | "advanced";
/** The `task_type` enum. The first five are graded in SQL; the open ones are marked later. */
export type TaskType = "closed_single" | "closed_multi" | "true_false" | "match" | "numeric" | "open_short" | "open_long";
/** `session_mode` as the student picks it; "exam" is a simulation sitting. ("review" is a learning session over past mistakes.) */
export type SessionMode = "learning" | "test" | "review" | "exam";

/* ── Curriculum ──────────────────────────────────────────────────────────── */

/** One row of `topics` (kind = chapter | topic), with `topic_exams` folded in. */
/** `topic_task_counts`: published canonical CKE tasks on a topic (its concepts included). The builder greys a topic at 0. */
export type TopicCountDTO = { key: string; published: number };

export type TopicDTO = {
  /** `topics.key` — the app's id, e.g. "math.liczby.procenty". */
  key: string;
  /** `topics.kind`. */
  kind: "chapter" | "topic";
  /** `subjects.code` of `topics.subject_id`. */
  subject: SubjectCode;
  /** `topics.key` of `topics.parent_id`; null for a chapter. */
  parentKey: string | null;
  /** `topics.name`. */
  name: string;
  /** `topics.description`. */
  description: string | null;
  /** `topics.sort_order`. */
  sortOrder: number;
  /** `exams.code` of the topic's `topic_exams` rows (empty for a chapter). */
  exams: ExamTagCode[];
  /** Concept names under the topic (`topics` kind = concept, by sort_order). */
  concepts: string[];
};

/** The student's roadmap for one subject: the curriculum within their exam, with their own marks (`user_node_progress`, proposed) and mastery (`user_topic_mastery`). */
export type RoadmapDTO = {
  subject: SubjectCode;
  topics: Array<{
    /** `topics.key`. */
    key: string;
    /** `user_topic_mastery.score`, 0–100. */
    score: number;
    /** `user_topic_mastery.answered`. */
    answered: number;
    /** `user_topic_mastery.correct`. */
    correct: number;
    /** `user_topic_mastery.last_practiced_at`, ISO. */
    lastPracticedAt: string | null;
    /** `user_node_progress.familiar` ("Już umiem"). */
    familiar: boolean;
    /** `user_node_progress.lesson_done`. */
    lessonDone: boolean;
    /** `user_node_progress.removed` — taken off this student's plan. */
    removed: boolean;
    /** `user_node_progress.added` — put on the plan from outside the exam's scope. */
    added: boolean;
    /** `user_node_progress.priority`: lower first; null keeps the curriculum's order. */
    priority: number | null;
  }>;
};

/* ── Papers and tasks ────────────────────────────────────────────────────── */

/** One row of `papers` (published only). */
export type PaperDTO = {
  /** `papers.slug`, e.g. "matura-2025-05-mat-pp". */
  slug: string;
  /** `exams.kind` of `papers.exam_id`. */
  exam: ExamCode;
  /** `exams.level` of `papers.exam_id`; null for E8. */
  level: LevelCode | null;
  /** `subjects.code`. */
  subject: SubjectCode;
  /** `papers.year`. */
  year: number;
  /** `papers.session`. */
  session: "main" | "additional" | "resit";
  /** `papers.held_on`, ISO day. */
  heldOn: string | null;
  /** `papers.cke_code`; null for Examax's sample papers. */
  ckeCode: string | null;
  /** `papers.minutes`. */
  minutes: number;
  /** `papers.formula_sheet`. */
  formulaSheet: boolean;
  /** `papers.calculator`. */
  calculator: boolean;
  /** `papers.points_total`. */
  pointsTotal: number;
  /** `papers.pdf_url` (cke.gov.pl); null for a sample paper. */
  pdfUrl: string | null;
  /** Whether it is an original CKE paper or an Examax sample set. */
  source: "cke" | "sample";
  /** Published tasks on the paper (`tasks` with status published). */
  taskCount: number;
  /** Whether it can be sat as a simulation: an exam paper (`source_kind` 'exam') with every task published. Otherwise it is training-only. */
  simulation: boolean;
};

/** `simulation_usage()`: the plan's "Arkusze" as the bank counts them (a sitting counts when it is opened). */
export type SimulationUsageDTO = {
  /** Sittings opened in the window: ever on Free, this Warsaw month on Pro and Max. */
  used: number;
  /** The plan's sittings in the window; null when unlimited (Max). */
  limit: number | null;
  per: "total" | "month";
  /** When the monthly count starts again (ISO); null on Free. */
  resetsAt: string | null;
  /** The student's plan (`user_plans`), the one these limits are counted for. */
  plan: "free" | "pro" | "max";
};

/** `practice_usage()`: today's practice as the daily limits count it (Europe/Warsaw), with the student's plan limits. */
/** `review_mistakes(p_subject)`: one of the student's verified mistakes, newest first (brief L, 9 Dec 2026). */
export type ReviewMistakeDTO = { taskId: string; subject: SubjectCode };

export type PracticeUsageDTO = {
  /** Practices started today that delivered a task. */
  quizzes: number;
  /** Tasks delivered today, as the daily question limit counts them (a review of mistakes doesn't). */
  questions: number;
  perQuiz: number;
  quizzesDaily: number;
  questionsDaily: number;
  /** The next Warsaw midnight (ISO). */
  resetsAt: string;
  /** The student's plan (`user_plans`), the one these limits are counted for. */
  plan: "free" | "pro" | "max";
  /** This Warsaw month's trainings made by Korepetytor AI, in every exam profile, and the plan's number (null: no limit). */
  aiTrainings: number;
  aiTrainingsMonthly: number | null;
};

/** A figure of a task or its group (`task_assets` / `task_group_assets`), served by `GET /api/figures/<id>`. */
export type AssetDTO = {
  /** `task_assets.id` — the figure route's id. */
  id: string;
  /** `task_assets.position` — `asset:N` in the Markdown. */
  position: number;
  /** `task_assets.alt`, Polish. */
  alt: string;
  /** `task_assets.width` / `height`. */
  width: number;
  height: number;
  /** A short-lived signed URL (60–300 s) minted with the student's own session; absent in the sample bank. */
  url?: string;
};

/** One task as the student may see it before answering: public content only. */
export type TaskDTO = {
  /** `tasks.id` (uuid); the sample bank's question id until then. */
  id: string;
  /** `session_tasks.id` once the task is in a session (what submit/hint take); null outside one. */
  sessionTaskId: string | null;
  /** `tasks.number`, as printed: "7", "13.1". */
  number: string;
  /** `tasks.type`. */
  type: TaskType;
  /** `tasks.content_md` — Markdown + inline LaTeX, figures as `![alt](asset:N)`. */
  contentMd: string;
  /** `tasks.choices` — `[{ key: "A", md }]`; null for open and numeric tasks. */
  choices: Array<{ key: string; md: string }> | null;
  /** `tasks.answer_spec` — the answer form as printed (a unit, labelled boxes, the options per gap); never the answer. */
  answerSpec: { form?: string; unit?: string; boxes?: string[]; labels?: string[]; blanks?: Array<{ label: string | null }>; gaps?: Array<{ label: string | null; options: string[] }> } | null;
  /** `tasks.max_points`. */
  maxPoints: number;
  /** `tasks.difficulty`; null when CKE gives no facility. */
  difficulty: DifficultyCode | null;
  /** `topics.key` of the task's `task_topics`, primary first. */
  topicKeys: string[];
  /** The paper and page it comes from (`papers.slug`, `tasks.source_page`, and for a CKE task `papers.source_kind`, `cke_code`, `year`); null for a sample task. */
  source: { paperSlug: string; page: number; kind?: string; ckeCode?: string | null; year?: number } | null;
  /** `task_groups.label` and `intro_md` when the task shares an introduction, with the group's figures. */
  group: { label: string; introMd: string; assets?: AssetDTO[] } | null;
  /** `task_assets` of the task. */
  assets: AssetDTO[];
  /** Rozumienie ze słuchu: the recording (Storage, proposed) or, in the preview, its script read by the browser. */
  listening?: { transcript: string | null; audioUrl: string | null; lang: "en-GB" | "pl-PL" };
};

/** A matura ustna prompt (proposed `oral_prompts`): the task card and its criteria; the recording stays on the device. */
export type OralPromptDTO = {
  id: string;
  subject: "polish" | "english";
  /** The task as printed on the card. */
  text: string;
  /** Self-check criteria, shown after speaking. */
  criteria: string[];
  /** Preparation and speaking time, in seconds. */
  prepSeconds: number;
  speakSeconds: number;
};

/* ── Requests and responses ──────────────────────────────────────────────── */

/** Start a session: what `start_session` gets (`filters` holds topics, difficulty, kinds). */
export type QuestionsRequest = {
  subject: SubjectCode;
  exam: ExamCode;
  level?: LevelCode;
  /** `topics.key`; empty = the whole roadmap, balanced. Max 100. */
  topicKeys: string[];
  /** Omitted or "mixed" = every level, as an exam has. */
  difficulty?: DifficultyCode | "mixed";
  /** Task types to include; omitted = all. */
  kinds?: TaskType[];
  /** The builder's settings (lib/dashboard/setup.ts). Papers (slugs, max 20), years (max 12) and shares are Pro: EX403 on Free. */
  papers?: string[];
  years?: number[];
  split?: { shares: number[]; order: "mixed" | "sequence" };
  /** Omitted = from the easiest. */
  order?: "random" | "paper";
  /** Leaves out the tasks the student has answered. */
  onlyNew?: true;
  /** What the screen follows, kept with the session. */
  settings?: Record<string, string>;
  /** 1–60 (`session_tasks` per session): PRACTICE_MAX, the most one practice holds on every plan. */
  count: number;
  mode: SessionMode;
  /** `tasks.id` already done or in the session ("Daj inny przykład"). Max 200. */
  excludeIds?: string[];
  /**
   * Exactly these bank tasks (`tasks.id`), in this order, instead of a pick: a review of missed CKE tasks, a
   * practice run again. `start_session` checks each is published and of the subject. Max 60.
   */
  taskIds?: string[];
  /** A course's step (AI-TEACH item 3): of `taskIds`, those still published, instead of refusing the whole list. */
  skipMissing?: boolean;
  /**
   * The diagnostic quiz (5b): `topicKeys` is the subject's roadmap in its order, and the server takes one official
   * easy or medium task per topic, a closed one where it has one (private.pick_diagnostic). Test mode only.
   */
  diagnostic?: boolean;
  /** The app's exam profile the practice belongs to (`training_sessions.exam_profile_id`), so it comes back with it. */
  examProfileId?: string;
  /** Made by Korepetytor AI: counted against the plan's month, refused past it (EX429 ai_training_limit). */
  ai?: boolean;
  /** The new session's id, chosen by the app: the same start sent again (its answer was lost) finds the first one. */
  startId?: string;
};

/** The new session (`training_sessions.id`) and its tasks in order (`session_tasks.position`). */
/** A session's rows in order, without their content: what the practice fetches one at a time (brief L, 9 Dec 2026). */
export type SessionSlotDTO = { id: string; sessionTaskId: string; position: number };
/**
 * `tasks`: what was delivered with the start (the bank: the first task only; the sample bank: all of them); `order`:
 * every row of the session, in order (the bank).
 */
export type QuestionsResponse = { sessionId: string; tasks: TaskDTO[]; order?: SessionSlotDTO[] };

/** `submit_attempt(session_task_id, answer, answer_raw, time_ms)`. */
export type AttemptRequest = {
  sessionTaskId: string;
  /** Normalised by the app's one parser: `{choice}`, `{choices}`, `{statements}`, `{gaps}`, `{values, ordered}`, `{text}`, `{model}`. ≤ 8 KB. */
  answer: Record<string, unknown>;
  /** What the student typed, ≤ 5000 characters. */
  answerRaw: string;
  timeMs: number;
};

/** What a task reveals once its answer is final: `task_solutions` + `task_explanations`. */
export type RevealDTO = {
  /** `task_solutions.answer`. */
  answer: Record<string, unknown>;
  /** `task_solutions.criteria`. */
  criteria: Array<{ name: string; points: number | null; description: string }> | null;
  /** `task_solutions.official_solution_md` (CKE's, labelled as such). */
  officialSolutionMd: string | null;
  /** `task_explanations.steps` (Examax's). */
  steps: string[];
  /** `task_explanations.mistakes`: an open task's common mistakes ("Częsty błąd"). */
  mistakes: string[];
  /** `task_explanations.option_mistakes`: a closed task's line per wrong option ({"B": "…"}); only the chosen one is shown. */
  optionMistakes?: Record<string, string>;
  /** `task_explanations.explanation_md`. */
  explanationMd: string | null;
  /** `task_explanations.hints`, `why_md`, `next_time_md` (Examax's), the listening transcript and the other papers that printed the task; CKE tasks only. */
  hints?: string[];
  whyMd?: string | null;
  nextTimeMd?: string | null;
  transcriptMd?: string | null;
  also?: Array<{ paperSlug: string; kind: string; ckeCode: string | null; year: number; number: string }>;
  /** The paper's own documents on cke.gov.pl (`paper_documents`), for the sheet's source captions: only https://cke.gov.pl links. */
  documents?: { zasady?: string; transkrypcja?: string; arkusz?: string };
};

/**
 * What `submit_attempt` answers, by mode: a graded result with its reveal (learning, closed/numeric),
 * a stored answer (test/exam: graded at hand-in), or an open answer waiting for marking.
 */
export type AttemptResult =
  | { status: "graded"; correct: boolean; points: number; maxPoints: number; reveal: RevealDTO }
  | { status: "saved" }
  | { status: "awaiting_marking"; reveal: RevealDTO | null };

/** `get_hint(session_task_id, n)`. */
export type HintRequest = { sessionTaskId: string; n: 1 | 2 | 3 };
export type HintResult = { n: 1 | 2 | 3; text: string };

/** `finish_session(session_id)`: every task's result with its reveal. */
export type FinishResult = {
  sessionId: string;
  results: Array<{ sessionTaskId: string; taskId: string; status: "graded" | "awaiting_marking" | "unanswered"; correct: boolean | null; points: number | null; maxPoints: number; reveal: RevealDTO | null }>;
};

/** A training a share code opens (proposed `training_share_codes` → `practice_templates`): its settings only. */
export type SharedTrainingDTO = {
  code: string;
  title: string;
  subject: SubjectCode;
  topicKeys: string[];
  difficulty: DifficultyCode | "mixed";
  mode: SessionMode;
  count: number;
};

/* ── Errors ──────────────────────────────────────────────────────────────── */

/** SCHEMA.md §1's SQLSTATEs, as PostgREST returns them in `code`. EX404 = unknown or unpublished. */
export type ApiErrorCode = "EX401" | "EX403" | "EX404" | "EX409" | "EX410" | "EX413" | "EX422" | "EX429";
/** `resetsAt`: on the daily practice limits (EX429 daily_quiz_limit / daily_question_limit), the next Warsaw midnight, ISO. */
export type ApiError = { code: ApiErrorCode; message: string; resetsAt?: string };

/** The HTTP status each code goes out with from the app's own routes. */
export const API_ERROR_STATUS: Record<ApiErrorCode, number> = { EX401: 401, EX403: 403, EX404: 404, EX409: 409, EX410: 410, EX413: 413, EX422: 422, EX429: 429 };

/** An `ApiError` thrown on the client, so a view can tell "not signed in" from "try again". */
export class DataError extends Error {
  constructor(
    readonly code: ApiErrorCode | "NETWORK",
    message: string,
    /** The daily practice limits' reset time (ISO), from the refusal's `resetsAt`. */
    readonly resetsAt?: string,
  ) {
    super(message);
    this.name = "DataError";
  }
}
