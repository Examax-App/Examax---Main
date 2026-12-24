import type { OnboardingDraft } from "@/lib/dashboard/onboardingDraft";
import type { RevealDTO, TaskDTO } from "@/lib/dashboard/data/contract";
import type { Course } from "@/lib/ai/course";
import type { ActivityKind, Agent, AiAllowance, ChatAttachment, ExamProfile, MemoryItem, PlanTier, PracticeOrigin, Planned, PracticeTemplate, SimulationNote, SubjectId } from "@/lib/dashboard/types";

/*
 * The student's own data on the server (E2, round 2026-11-21b; DATA-CONTRACT §9.1): what one read brings back, and the
 * writes the browser sends as it changes things. The store is a cache of it: lib/dashboard/sync.ts reads the snapshot
 * into the store when the browser holds nothing newer, and turns each change into the operations below. Ids are the
 * app's own; the server keeps a uuid as it is and turns any other id into the same uuid every time (me.server.ts).
 */

/**
 * One of the student's sessions, with its tasks' own state, as my_history returns it (the content is in `tasks`, only
 * for tasks delivered to the student: a row without content there was never reached; brief L5).
 */
export type MeSession = {
  id: string;
  kind: "practice" | "diagnostic" | "roadmap" | "simulation";
  mode: "learning" | "test" | "review" | "exam";
  subject: "math" | "polish" | "english";
  paperSlug: string | null;
  filters: Record<string, unknown>;
  status: "in_progress" | "completed" | "ended";
  startedAt: string;
  finishedAt: string | null;
  deadline: string | null;
  examProfileId: string | null;
  title: string | null;
  origin: PracticeOrigin;
  reason: string | null;
  currentPosition: number;
  elapsedMs: number;
  templateId: string | null;
  tasks: Array<{
    sessionTaskId: string;
    taskId: string;
    position: number;
    added: boolean;
    revealed: boolean;
    flagged: boolean;
    hintsUsed: number;
    draftText: string | null;
    marks: unknown;
    /** A row never reached, once the session is over: what it was worth (it scores 0 of it); null otherwise (H1). */
    maxPoints?: number | null;
    attempt: { answerRaw: string | null; status: "graded" | "pending" | "awaiting_marking"; correct: boolean | null; points: number | null; timeMs: number | null; hintsUsed: number; tutorUsed: boolean; markedBy: string | null; createdAt: string } | null;
    /** Null in a page (LOAD): the session's solutions come on their own (`SessionSolutions`). */
    reveal: RevealDTO | null;
    notes: Array<{ id: string; text: string; createdAt: string }>;
  }>;
};

/** One page of the student's history (H1, `/me?parts=history`): sessions newest first, and the delivered tasks' content. */
/**
 * Every answer the student has given, for the numbers (`/me?parts=answers`, my_answers): rows of plain values, positions
 * into the lists beside them. Unpacked by lib/dashboard/answers.ts; the columns are described in the migration
 * (20261221160000_reads_in_parts) and SCHEMA.md.
 */
export type MeAnswers = {
  topics: string[];
  tasks: Array<[id: string, topics: number[], max: number]>;
  sessions: Array<[id: string, kind: MeSession["kind"], subject: SubjectId, profileId: string | null, state: 0 | 1 | 2, started: number, finished: number | null, paper: string | null, title: string | null, pointsOrCounted?: number, max?: number, ms?: number, waiting?: number]>;
  answers: Array<[session: number, task: number, seconds: number, correct: 0 | 1 | null, points: number | null, ms: number | null, hints?: number, ai?: 0 | 1]>;
};

/** One session's solutions by task id (`/sessions/[id]/solutions`): only what the student may see (session_solutions). */
export type SessionSolutions = { solutions: Record<string, RevealDTO> };

export type MeHistoryPage = { sessions: MeSession[]; tasks: Record<string, Omit<TaskDTO, "sessionTaskId">>; /** The next page's cursor (the last session's start); null at the end. */ next: string | null };

/**
 * One of the student's conversations in the list, without its messages (CHATS part 2, `/me?parts=chats`). `updatedAt`
 * is its newest message's time, so a rename never moves it; null when nothing has been written in it yet.
 */
export type MeChat = {
  id: string;
  /** null: from before 20 Dec 2026, or its profile wasn't known: shown in every profile. */
  profileId: string | null;
  agentId: string | null;
  title: string;
  purpose: "builder" | null;
  /** The task a "Wyjaśnij z AI" conversation is about. */
  about: { sessionId: string; taskId: string } | null;
  session: { startedAt: string; used: number; closedAt?: string; guarded?: boolean } | null;
  createdAt: string;
  updatedAt: string | null;
};

/** One page of conversations, newest first by their creation. `next`: the next page's cursor, null at the end; `total`: how many the student has. */
export type MeChatPage = { chats: MeChat[]; next: string | null; total: number };

/** A request for permission as the route's "done" line gives it, with the student's answer. */
export type MeChatAsk = { item: string; kind: "history" | "training" | "roadmap" | "memory" | "course" | "simulation"; state: "pending" | "done" | "declined"; proposal?: unknown; text?: string };

/** One conversation with its messages, oldest first (`/me?parts=chat&id=`). */
export type MeChatThread = {
  chat: MeChat;
  messages: Array<{ id: string; role: "user" | "assistant"; text: string; at: string; attachments?: ChatAttachment[]; asks?: MeChatAsk[]; suggestions?: string[]; feedback?: "up" | "down"; reported?: string }>;
};

/** The courses the student allowed, newest first, for Materiały (`/me?parts=courses`): `messageId` is the reply that carries one. */
export type MeCourse = { chatId: string; messageId: string; at: string; course: Course };

export type MeSnapshot = {
  userId: string;
  profile: {
    firstName: string;
    /** The surname (E9b, profiles.last_name); "" when there's none. */ lastName?: string;
    onboarding: "pending" | "done" | "skipped";
    activeExamProfileId: string | null;
    avatar: string | null;
    /** The signed-in account's own address (E4); null when unknown. */ email?: string | null;
    /** An onboarding left mid-way (E4 state 3; lib/dashboard/onboardingDraft.ts); null when there's none. */ onboardingDraft?: OnboardingDraft | null;
  };
  /** user_settings as it is, one column each. */
  settings: Record<string, unknown> | null;
  /** user_plans.plan; null when the read found no row (the browser keeps its last known plan, never Free by default). */
  plan: PlanTier | null;
  examProfiles: ExamProfile[];
  /** The finished diagnostic quizzes (5b): one per exam profile and subject. */
  diagnostics: Array<{ profileId: string; subject: SubjectId }>;
  prefs: Array<{ profileId: string; topicKey: string; familiar: boolean; lessonDone: boolean; removed: boolean; added: boolean; priority: number | null }>;
  templates: PracticeTemplate[];
  agents: Agent[];
  memory: MemoryItem[];
  activity: Array<{ id: string; profileId: string | null; at: string; kind: string; title: string; detail: string | null; href: string | null; subject: "math" | "polish" | "english" | null }>;
  usage: { day: string; sessions: number; week: string; weekSessions: number };
  /** Korepetytor AI's numbers and this student's month as a share (my_ai_usage, SCHEMA.md §4c); null when the read failed. */
  ai: AiAllowance | null;
  sessions: MeSession[];
  /** Each task once, by id, without a session task id (each session's own is in its row). */
  tasks: Record<string, Omit<TaskDTO, "sessionTaskId">>;
};

/** A change to the student's data. Ids are the app's; the server maps them. */
export type MeOp =
  | { op: "settings"; patch: Record<string, unknown> }
  | { op: "profile"; firstName?: string; lastName?: string; onboarding?: "pending" | "done" | "skipped"; activeProfileId?: string }
  | { op: "onboardingDraft"; draft: OnboardingDraft | null }
  | { op: "examProfile.put"; profile: ExamProfile }
  | { op: "examProfile.delete"; id: string }
  | { op: "prefs"; profileId: string; topicKeys: string[]; change: "familiar" | "unfamiliar" | "lesson_done" | "remove" | "restore" | "add" | "prioritize" | "reset" }
  | { op: "template.put"; template: PracticeTemplate }
  /** "Zaplanuj" and "Usuń z planu" (null), apart from template.put: refused on its own (another plan, a time too old), the training stays. */
  | { op: "template.plan"; id: string; planned: Planned | null }
  | { op: "template.delete"; id: string }
  | { op: "agent.create"; agent: Agent }
  | { op: "agent.update"; agent: Agent }
  | { op: "agent.delete"; id: string }
  /** `id` and `messageId` are the server's own (Chat.remoteId, ChatMessage.serverId), never the browser's. No op writes a message: only the tutor route does. */
  | { op: "chat.rename"; id: string; title: string }
  | { op: "chat.delete"; id: string }
  | { op: "chats.clear" }
  | { op: "message.update"; messageId: string; feedback?: "up" | "down" | null; reported?: string | null }
  | { op: "memory.add"; item: MemoryItem & { source: "user" }; profileId: string | null }
  /** E6: one item of the tutor's memory by its own id, new or rewritten (put_memory; Max only, within its cap). */
  | { op: "memory.put"; item: { id: string; section: MemoryItem["section"]; text: string; source: "user" | "auto"; key?: string }; profileId: string | null }
  | { op: "memory.delete"; id: string }
  | { op: "memory.clear" }
  | { op: "session.meta"; sessionId: string; patch: { title?: string | null; origin?: PracticeOrigin; reason?: string | null; current_position?: number; elapsed_ms?: number; template_id?: string | null } }
  | { op: "task.patch"; sessionTaskId: string; patch: { draft_text?: string | null; marks?: unknown; flagged?: boolean } }
  | { op: "note.add"; sessionTaskId: string; note: SimulationNote }
  | { op: "note.delete"; id: string }
  | { op: "selfMark"; sessionTaskId: string; points: number }
  | { op: "ai.session" }
  | { op: "plan"; plan: PlanTier };

export type MeResult = { results: Array<{ ok: true } | { ok: false; code: string; message: string }> };

/** One page of Ostatnia praca (`/me?parts=activity`, my_activity): no points, the app has the scores. */
export type MeActivity = {
  total: number;
  lines: Array<{ id: string; at: string; kind: ActivityKind; title: string; href: string | null; subject: SubjectId | null; session_id: string | null }>;
};
