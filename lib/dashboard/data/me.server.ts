import { readSetup } from "@/lib/dashboard/setup";
import "server-only";

import { MAX_REFUSALS } from "@/lib/ai/guard";
import { readDraft } from "@/lib/dashboard/onboardingDraft";
import { isPersonName, tidyName } from "@/lib/dashboard/personName";
import { createHash } from "node:crypto";
import type { PlannedRepeat } from "@/lib/planned";
import type { SupabaseClient } from "@supabase/supabase-js";
import { renewStudent, serviceDb, staleSessionError, studentDb } from "@/lib/dashboard/data/account.server";
import { revealOf, taskDtoOf, type SessionTaskRow, type Solution } from "@/lib/dashboard/data/devBank.server";
import type { Database } from "@/lib/dashboard/data/db.types";
import { itemsOf } from "@/lib/ai/actions";
import { askKind } from "@/lib/ai/tools.server";
import type { MeActivity, MeAnswers, MeChat, MeChatPage, MeChatThread, MeCourse, MeHistoryPage, MeOp, MeSession, MeSnapshot } from "@/lib/dashboard/data/me";
import type { TaskDTO } from "@/lib/dashboard/data/contract";
import type { AgentPermission, AiAllowance, ChatAttachment, ExamProfile, PlanTier, PracticeTemplate, SubjectId } from "@/lib/dashboard/types";
import { DEFAULT_AI_PLANS } from "@/lib/ai/planDefaults";
import { healPlan, storedPlan } from "@/lib/billing/store.server";
import { errorLabel } from "@/lib/errorLabel";

/*
 * The student's own data on examax-dev, for the dev route app/api/dashboard/me (E2; DATA-CONTRACT §9.1). It acts as
 * the dev test student (devBank.server.ts), so RLS and the RPCs' caps decide every read and write. Only what the
 * student may not write themselves goes through the dev project's secret client: chats and messages (server-written,
 * as the tutor route writes them) and the dev panel's plan switch. Development only; production gets its own route
 * with the real session when the backend ships (B5).
 */

type Db = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The server's id for one of the app's: a uuid as it is; any other id, the same name-based uuid every time, per student. */
export function serverId(userId: string, local: string) {
  if (UUID.test(local)) return local.toLowerCase();
  const hex = createHash("sha1").update(`examax:${userId}:${local}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}


class OpError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
/** The session outlived its student's rows (A0): a fresh one makes them again (ensure_profile). Shown as any other failed save. */
class StaleSession extends OpError {
  constructor() {
    super("EX500", "failed");
  }
}
/** A part the core snapshot leaves out: an empty list, as an empty table answers. */
const skipped = () => Promise.resolve({ data: [] as never[], error: null });

/** Our own refusals (EX…) keep their words; the database's (a policy, a constraint) are logged by code and never shown. */
const check = (error: { code?: string; message: string } | null) => {
  if (!error) return;
  if (error.code && /^EX\d{3}$/.test(error.code)) throw new OpError(error.code, error.message);
  console.error("[me] refused by the database", errorLabel(error));
  throw staleSessionError(error.code, error.message) ? new StaleSession() : new OpError("EX500", "failed");
};
/** The student's own profile or settings row, which every account has: an update that finds none wrote nothing, and says so. */
const checkOwn = ({ data, error }: { data: unknown[] | null; error: { code?: string; message: string } | null }) => {
  check(error);
  if (data?.length) return;
  console.error("[me] the student's own row is missing");
  throw new StaleSession();
};

let subjectIds: Map<string, string> | null = null;
async function subjectId(db: Db, code: string) {
  if (!subjectIds) {
    const { data, error } = await db.from("subjects").select("id, code");
    check(error);
    subjectIds = new Map((data ?? []).map((row) => [row.code, row.id]));
  }
  const id = subjectIds.get(code);
  if (!id) throw new OpError("EX422", `unknown subject ${code}`);
  return id;
}

/* ── Read ─────────────────────────────────────────────────────────────────── */

type HistoryRow = {
  id: string; kind: MeSession["kind"]; mode: MeSession["mode"]; subject: MeSession["subject"]; paper_slug: string | null; filters: Record<string, unknown>;
  status: MeSession["status"]; started_at: string; finished_at: string | null; deadline: string | null; exam_profile_id: string | null;
  title: string | null; origin: MeSession["origin"]; reason: string | null; current_position: number; elapsed_ms: number; template_id: string | null;
  tasks: Array<{
    session_task_id: string; task_id: string; position: number; added: boolean; revealed: boolean; flagged: boolean; hints_used: number;
    draft_text: string | null; marks: unknown; max_points?: number | null;
    attempt: { answer_raw: string | null; status: "graded" | "pending" | "awaiting_marking"; correct: boolean | null; points: number | null; time_ms: number | null; hints_used: number; tutor_used: boolean; marked_by: string | null; created_at: string } | null;
    /** Only in my_history (the full read): a page comes without solutions. */
    reveal?: Solution | null;
    notes: Array<{ id: string; text: string; created_at: string }>;
  }>;
};

type HistoryData = { sessions: HistoryRow[]; tasks: Record<string, Omit<SessionTaskRow, "session_task_id" | "position" | "revealed">> };

/** A my_history session as the snapshot's MeSession. */
const sessionOf = (row: HistoryRow): MeSession => ({
      id: row.id, kind: row.kind, mode: row.mode, subject: row.subject, paperSlug: row.paper_slug, filters: row.filters ?? {},
      status: row.status, startedAt: row.started_at, finishedAt: row.finished_at, deadline: row.deadline, examProfileId: row.exam_profile_id,
      title: row.title, origin: row.origin, reason: row.reason, currentPosition: row.current_position, elapsedMs: row.elapsed_ms, templateId: row.template_id,
      tasks: row.tasks.map((task) => ({
        sessionTaskId: task.session_task_id, taskId: task.task_id, position: task.position, added: task.added, revealed: task.revealed,
        flagged: task.flagged, hintsUsed: task.hints_used, draftText: task.draft_text, marks: task.marks, maxPoints: task.max_points ?? null,
        attempt: task.attempt ? {
          answerRaw: task.attempt.answer_raw, status: task.attempt.status, correct: task.attempt.correct, points: task.attempt.points, timeMs: task.attempt.time_ms,
          hintsUsed: task.attempt.hints_used, tutorUsed: task.attempt.tutor_used, markedBy: task.attempt.marked_by, createdAt: task.attempt.created_at,
        } : null,
        reveal: revealOf(task.reveal ?? null),
        notes: task.notes.map((note) => ({ id: note.id, text: note.text, createdAt: note.created_at })),
      })),
    });

/** my_history's delivered tasks as the contract's TaskDTOs, by id (no session task: each row says its own). */
function historyTasks(data: HistoryData | null) {
  const tasks: Record<string, Omit<TaskDTO, "sessionTaskId">> = {};
  for (const [id, row] of Object.entries(data?.tasks ?? {})) {
    const { sessionTaskId: _drop, ...task } = taskDtoOf(row, "") as TaskDTO;
    void _drop;
    tasks[id] = task;
  }
  return tasks;
}

/** The history page limit (H1; 20 since LOAD, 21 Dec 2026): the newest after the core, then as many more on each scroll. */
export const HISTORY_PAGE = 20;

/** A read of the LOAD functions (20261221160000_reads_in_parts), which the generated types don't know yet. */
async function readPart<T>(name: string, args?: Record<string, unknown>): Promise<T | null> {
  const { db } = await student();
  const { data, error } = (await db.rpc(name as never, args as never)) as unknown as { data: T | null; error: { code?: string; message: string } | null };
  check(error);
  return data;
}

const pageOf = (data: HistoryData | null, limit: number): MeHistoryPage => {
  const sessions = (data?.sessions ?? []).map(sessionOf);
  return { sessions, tasks: historyTasks(data), next: sessions.length === limit ? sessions[sessions.length - 1].startedAt : null };
};

/**
 * One page of the student's history (H1, `/me?parts=history`): the sessions started before `before` (newest first),
 * owner only, deliver-gated and without solutions (history_page). `ids`: those sessions instead. A read records nothing: no delivery, no attempt, no limit.
 */
export async function loadHistory({ before = null, ids = null }: { before?: string | null; ids?: string[] | null } = {}): Promise<MeHistoryPage> {
  const limit = ids?.length ?? HISTORY_PAGE;
  const page = pageOf(await readPart<HistoryData>("history_page", { p_limit: limit, p_before: before, p_sessions: ids }), limit);
  return ids ? { ...page, next: null } : page;
}

/** What a line of Ostatnia praca can be (my_activity's `p_kinds`). */
export const ACTIVITY_KINDS = ["practice_started", "practice_completed", "simulation_completed", "simulation_ended", "topic_status", "roadmap_change", "profile", "routine_run", "memory"] as const;

/** One page of Ostatnia praca in an exam profile, newest first, and how many lines match (`/me?parts=activity`; my_activity). */
export async function loadActivity({ profile, kinds, search, limit, offset }: { profile: string; kinds: string[] | null; search: string; limit: number; offset: number }): Promise<MeActivity> {
  const { userId } = await student();
  const data = await readPart<MeActivity>("my_activity", { p_exam_profile: serverId(userId, profile), p_kinds: kinds, p_search: search || null, p_limit: limit, p_offset: offset });
  return data ?? { total: 0, lines: [] };
}

/** The sitting still open, whole, without solutions (`/me?parts=sitting`); no sessions when there is none. */
export const loadSitting = async (): Promise<MeHistoryPage> => ({ ...pageOf(await readPart<HistoryData>("running_sitting"), 1), next: null });

/** Every answer, for the numbers (`/me?parts=answers`): passed on as the database packs it. */
export async function loadAnswers(): Promise<{ userId: string; answers: MeAnswers }> {
  const { userId } = await student();
  return { userId, answers: (await readPart<MeAnswers>("my_answers")) ?? { topics: [], tasks: [], sessions: [], answers: [] } };
}

/** The list's page: the newest 100 conversations after the core, then 100 more at its end (CHATS part 2). */
export const CHAT_PAGE = 100;

// The newest message's time comes with each row (ai_messages_chat_idx); the messages themselves only with loadChat.
const CHAT_LIST = "id, exam_profile_id, agent_id, title, purpose, session_started_at, session_closed_at, refusals, context_used, created_at, session_tasks(session_id, task_id), ai_messages(created_at)";
type ChatListRow = {
  id: string; exam_profile_id: string | null; agent_id: string | null; title: string; purpose: string | null; session_started_at: string | null; session_closed_at: string | null; refusals: number;
  context_used: number; created_at: string; session_tasks: { session_id: string; task_id: string } | null; ai_messages: Array<{ created_at: string }>;
};

const chatOf = (row: ChatListRow): MeChat => ({
  id: row.id,
  profileId: row.exam_profile_id,
  agentId: row.agent_id,
  title: row.title,
  purpose: row.purpose === "builder" ? "builder" : null,
  about: row.session_tasks ? { sessionId: row.session_tasks.session_id, taskId: row.session_tasks.task_id } : null,
  session: row.session_started_at ? { startedAt: row.session_started_at, used: row.context_used, ...(row.session_closed_at ? { closedAt: row.session_closed_at } : {}), ...(row.refusals >= MAX_REFUSALS ? { guarded: true } : {}) } : null,
  createdAt: row.created_at,
  updatedAt: row.ai_messages[0]?.created_at ?? null,
});

/**
 * One page of the student's conversations, newest first, without their messages (`/me?parts=chats[&before=]`). Paged by
 * creation, which never changes, so a page is proof for every conversation made in its span: one missing was deleted.
 */
export async function loadChats({ before = null }: { before?: string | null } = {}): Promise<MeChatPage> {
  const { db, userId } = await student();
  let page = db.from("ai_chats").select(CHAT_LIST).eq("user_id", userId);
  if (before) page = page.lt("created_at", before);
  const [rows, all] = await Promise.all([
    page.order("created_at", { ascending: false }).limit(CHAT_PAGE).order("created_at", { ascending: false, referencedTable: "ai_messages" }).limit(1, { referencedTable: "ai_messages" }),
    db.from("ai_chats").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  check(rows.error);
  check(all.error);
  const list = (rows.data ?? []) as unknown as ChatListRow[];
  return { chats: list.map(chatOf), next: list.length === CHAT_PAGE ? list[list.length - 1].created_at : null, total: all.count ?? list.length };
}

/** The line the app adds for the tutor about what was attached; the attachments themselves are shown instead. */
const ATTACHED_LINE = /\n\n\(Załączone: [^\n]*\)$/;

/** One conversation with its messages (`/me?parts=chat&id=`), the student's own only (RLS and their id); null when there is none. */
export async function loadChat(chatId: string): Promise<MeChatThread | null> {
  const { db, userId } = await student();
  const [chat, messages] = await Promise.all([
    db.from("ai_chats").select(CHAT_LIST).eq("user_id", userId).eq("id", chatId).order("created_at", { ascending: false, referencedTable: "ai_messages" }).limit(1, { referencedTable: "ai_messages" }).maybeSingle(),
    db.from("ai_messages").select("id, role, content, created_at, attachments, action, action_state, suggestions, feedback, reported").eq("user_id", userId).eq("chat_id", chatId).order("created_at").limit(200),
  ]);
  check(chat.error);
  check(messages.error);
  if (!chat.data) return null;
  return {
    chat: chatOf(chat.data as unknown as ChatListRow),
    messages: (messages.data ?? []).map((row) => {
      const attachments = (row.attachments ?? null) as unknown as ChatAttachment[] | null;
      const asks = itemsOf(row.action, row.action_state);
      return {
        id: row.id,
        role: row.role as "user" | "assistant",
        text: (attachments?.length ? row.content.replace(ATTACHED_LINE, "") : row.content).trim(),
        at: row.created_at,
        ...(attachments?.length ? { attachments } : {}),
        ...(asks.length ? { asks: asks.map(({ id: item, ask, state }) => ({ item, kind: askKind(ask), state, ...("proposal" in ask ? { proposal: ask.proposal } : {}), ...("text" in ask ? { text: ask.text } : {}) })) } : {}),
        ...(row.suggestions?.length ? { suggestions: row.suggestions } : {}),
        ...(row.feedback ? { feedback: row.feedback as "up" | "down" } : {}),
        ...(row.reported ? { reported: row.reported } : {}),
      };
    }),
  };
}

/** The courses the student allowed, newest first: Materiały shows them before their conversations are opened here. */
export async function loadCourses(): Promise<MeCourse[]> {
  const { db, userId } = await student();
  const { data, error } = await db.from("ai_messages").select("id, chat_id, created_at, action, action_state").eq("user_id", userId).eq("role", "assistant").contains("action", { items: [{ type: "course", state: "done" }] }).order("created_at", { ascending: false }).limit(100);
  check(error);
  return (data ?? []).flatMap((row) => itemsOf(row.action, row.action_state).flatMap(({ ask, state }) => (ask.type === "course" && state === "done" ? [{ chatId: row.chat_id, messageId: row.id, at: row.created_at, course: ask.proposal }] : [])));
}

/** The address the dashboard shows as "Zalogowano jako" (account.server.ts). */
async function accountEmail() {
  return (await import("@/lib/dashboard/data/account.server")).accountEmail();
}

const warsawDay = (at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(at);

/** Everything of the student's that the dashboard shows, in one round of parallel reads. */
/** The student's own client, typed with the dashboard's own tables (lib/supabase/database.types.ts is auth's). */
async function student(): Promise<{ db: Db; userId: string }> {
  const { db, userId } = await studentDb();
  return { db: db as unknown as Db, userId };
}

/**
 * The snapshot. `core` reads only what the browser applies today (profile, settings, plan, exam profiles, roadmap
 * edits: sync.ts's slices); the other parts come back empty in the same shape. The full read includes my_history,
 * about 3 s and 5 MB for the dev student on 25 Nov 2026, so it waits until the slices that use it (E2 3–8) exist.
 */
type AiUsageRow = { plans: Record<PlanTier, { sessions_daily: number; messages_per_session: number }>; sessions_used: number; month_percent: number; month_exhausted: boolean; renews_on: string };

/** my_ai_usage(): every plan's session and message numbers and this student's month as a share; null when the read fails. */
async function myAiUsage(db: { rpc: (name: never) => PromiseLike<{ data: unknown; error: unknown }> }): Promise<AiAllowance | null> {
  const { data, error } = await db.rpc("my_ai_usage" as never);
  const row = data as AiUsageRow | null;
  if (error || !row?.plans) return null;
  const plan = (tier: PlanTier) => ({ sessionsDaily: row.plans[tier]?.sessions_daily ?? DEFAULT_AI_PLANS[tier].sessionsDaily, messagesPerSession: row.plans[tier]?.messages_per_session ?? DEFAULT_AI_PLANS[tier].messagesPerSession });
  return { plans: { free: plan("free"), pro: plan("pro"), max: plan("max") }, monthPercent: row.month_percent, monthExhausted: row.month_exhausted, renewsOn: row.renews_on, sessionsToday: row.sessions_used };
}

/**
 * The account's plan: a subscription that bills wins over a user_plans row that disagrees, and corrects it (PAY4,
 * 16 Dec 2026); a plan from the dev panel with nothing billing stays. A failed check keeps the row's plan.
 */
async function planOf(userId: string, row: PlanTier | null): Promise<PlanTier | null> {
  try {
    return (await healPlan(userId, row)) ?? row;
  } catch (error) {
    console.error("[me] plan not checked against the subscription", errorLabel(error));
    return row;
  }
}

/** Only the plan and the AI slice (`/me?parts=ai`): the one plan read the app follows (E5), and the month's share. */
export async function loadAiUsage(): Promise<{ plan: PlanTier | null; ai: AiAllowance | null }> {
  const { db, userId } = await student();
  const [plan, ai] = await Promise.all([db.from("user_plans").select("plan").eq("user_id", userId).maybeSingle(), myAiUsage(db as never)]);
  check(plan.error);
  return { plan: await planOf(userId, (plan.data?.plan as PlanTier | undefined) ?? null), ai };
}

export async function loadMe({ core = false }: { core?: boolean } = {}): Promise<MeSnapshot> {
  const { db, userId } = await student();
  const today = warsawDay();
  const monday = (() => {
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  })();
  const [profile, settings, plan, exams, prefs, templates, agents, memory, activity, usage, history, ai, diagnostics] = await Promise.all([
    db.from("profiles").select("first_name, last_name, onboarding_state, active_exam_profile_id, avatar_path, onboarding_draft").eq("id", userId).maybeSingle(),
    db.from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
    db.from("user_plans").select("plan").eq("user_id", userId).maybeSingle(),
    db.from("exam_profiles").select("*").order("created_at"),
    db.from("user_topic_prefs").select("exam_profile_id, familiar, lesson_done, removed, added, priority, topics!inner(key)"),
    // Saved trainings come with the core (S1: the sync applies them); the newest 100 at most, the rest stay unread.
    db.from("practice_templates").select("*, subjects!inner(code)").order("created_at", { ascending: false }).limit(100),
    // The student's own tutors come with the core: the sync applies them. At most 20 (Max).
    db.from("tutor_agents").select("*").order("created_at"),
    // The notes come with the core too (21 Dec 2026): the sync applies them, so an empty list took them off the screen. At most 200.
    db.from("tutor_memory").select("*").order("created_at", { ascending: false }),
    core ? skipped() : db.from("activity_events").select("*, subjects(code)").order("created_at", { ascending: false }).limit(400),
    core ? skipped() : db.from("ai_usage_daily").select("day, sessions_used").gte("day", monday),
    core
      ? Promise.resolve({ data: null, error: null })
      : (db.rpc("my_history" as never, { p_limit: 100 } as never) as unknown as Promise<{ data: HistoryData | null; error: { message: string } | null }>),
    // Read with the core: the limits the app shows are the server's from the first paint. A failed read leaves the defaults.
    myAiUsage(db),
    // The finished diagnostics (5b): profile and subject only, the student's own (my_diagnostics).
    db.rpc("my_diagnostics"),
  ]);
  for (const result of [profile, settings, plan, exams, prefs, templates, agents, memory, activity, usage, history, diagnostics]) check(result.error);

  // The photo is served by the app's own route (the dev project's storage isn't an origin the CSP allows); the path's
  // name changes with each upload, so the address changes with the photo.
  const avatar = profile.data?.avatar_path ? `/api/dashboard/me/avatar?v=${encodeURIComponent(profile.data.avatar_path.split("/")[1] ?? "")}` : null;

  const tasks: MeSnapshot["tasks"] = historyTasks(history.data);

  return {
    userId,
    profile: {
      firstName: profile.data?.first_name ?? "",
      lastName: profile.data?.last_name ?? "",
      onboarding: (profile.data?.onboarding_state as MeSnapshot["profile"]["onboarding"]) ?? "pending",
      activeExamProfileId: profile.data?.active_exam_profile_id ?? null,
      avatar,
      email: await accountEmail(),
      onboardingDraft: readDraft(profile.data?.onboarding_draft),
    },
    settings: (settings.data as Record<string, unknown> | null) ?? null,
    plan: await planOf(userId, (plan.data?.plan as PlanTier | undefined) ?? null),
    examProfiles: (exams.data ?? []).map((row) => ({
      id: row.id,
      exam: row.exam_kind as ExamProfile["exam"],
      level: row.level as ExamProfile["level"],
      extendedSubject: (row.extended_subject as ExamProfile["extendedSubject"]) ?? null,
      subjects: row.subjects as ExamProfile["subjects"],
      examDate: row.exam_date,
      pace: row.pace as ExamProfile["pace"],
      confidence: row.confidence as ExamProfile["confidence"],
      createdAt: row.created_at,
    })),
    diagnostics: (diagnostics.data ?? []).map((row) => ({ profileId: row.exam_profile_id, subject: row.subject as SubjectId })),
    prefs: (prefs.data ?? []).map((row) => ({
      profileId: row.exam_profile_id,
      topicKey: (row.topics as unknown as { key: string }).key,
      familiar: row.familiar, lessonDone: row.lesson_done, removed: row.removed, added: row.added, priority: row.priority,
    })),
    templates: (templates.data ?? []).map((row) => {
      const filters = (row.filters ?? {}) as Record<string, unknown>;
      return {
        id: row.id,
        profileId: row.exam_profile_id ?? "",
        title: row.title,
        subject: (row.subjects as unknown as { code: PracticeTemplate["subject"] }).code,
        topicIds: (filters.topicIds as string[]) ?? [],
        difficulty: (filters.difficulty as PracticeTemplate["difficulty"]) ?? "mixed",
        mode: row.mode as PracticeTemplate["mode"],
        count: (filters.count as number) ?? 10,
        ...(filters.assist ? { assist: filters.assist as PracticeTemplate["assist"] } : {}),
        ...(filters.level ? { level: filters.level as PracticeTemplate["level"] } : {}),
        ...(Array.isArray(filters.kinds) && filters.kinds.length ? { kinds: filters.kinds as PracticeTemplate["kinds"] } : {}),
        ...(filters.setup ? { setup: readSetup(filters.setup, ((filters.topicIds as string[]) ?? []).length) } : {}),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        runs: row.runs,
        planned: row.planned_at ? { at: row.planned_at, repeat: row.planned_repeat as PlannedRepeat | null } : null,
      };
    }),
    agents: (agents.data ?? []).map((row) => ({
      id: row.id, name: row.name, face: row.face, ...(row.color ? { color: row.color } : {}), purpose: row.purpose,
      permissions: row.permissions as AgentPermission[], ...(row.tone ? { tone: row.tone as "warm" | "direct" | "motivating" } : {}), createdAt: row.created_at,
    })),
    // The tutor's own notes (save_memory) read as the student's: theirs to keep or delete in Pamięć AI.
    memory: (memory.data ?? []).map((row) => ({ id: row.id, section: row.section as "learning" | "preferences" | "behavior", text: row.text, source: row.source === "auto" ? ("auto" as const) : ("user" as const), ...(row.source === "auto" && row.key ? { key: row.key } : {}), updatedAt: row.updated_at })),
    activity: (activity.data ?? []).map((row) => ({
      id: row.id, profileId: row.exam_profile_id, at: row.created_at, kind: row.kind, title: row.title, detail: row.detail, href: row.href,
      subject: ((row.subjects as unknown as { code: string } | null)?.code as "math" | "polish" | "english" | undefined) ?? null,
    })),
    ai,
    usage: {
      day: today,
      sessions: (usage.data ?? []).find((row) => row.day === today)?.sessions_used ?? 0,
      week: monday,
      weekSessions: (usage.data ?? []).reduce((sum, row) => sum + row.sessions_used, 0),
    },
    sessions: (history.data?.sessions ?? []).map(sessionOf),
    tasks,
  };
}

/* ── Write ────────────────────────────────────────────────────────────────── */

const SETTINGS_COLUMNS = new Set([
  "appearance", "text_size", "reduce_motion", "hint_level", "explanation_style", "difficulty", "practice_length", "daily_goal_minutes",
  "reminders_push", "reminders_email", "reminders_time", "reminders_days", "notifications", "ai_tone", "ai_proactive",
  "ai_use_memory", "ai_auto_memory", "ai_history_access", "ai_permissions", "tour_state", "passkey_prompt_state", "ai_intro_state", "discovery_source", "learner_status",
  "memory_dismissed", "notifications_seen_at",
]);

/**
 * Applies the operations in order, as the student; each answers on its own, so one refusal doesn't stop the rest. When
 * the session turns out to be stale (A0), a fresh one is taken once per request and the work goes on from the operation
 * that wrote nothing: the ones before it were done and are never done again.
 */
export async function applyMe(ops: MeOp[]): Promise<{ results: Array<{ ok: true } | { ok: false; code: string; message: string }> }> {
  const own = await student();
  const { userId } = own;
  let { db } = own;
  let renewed = false;
  const id = (local: string) => serverId(userId, local);
  const results: Array<{ ok: true } | { ok: false; code: string; message: string }> = [];

  for (let at = 0; at < ops.length; at += 1) {
    const op = ops[at];
    try {
      switch (op.op) {
        case "settings": {
          const patch = Object.fromEntries(Object.entries(op.patch).filter(([key]) => SETTINGS_COLUMNS.has(key)));
          if (Object.keys(patch).length) checkOwn(await db.from("user_settings").update(patch as never).eq("user_id", userId).select("user_id"));
          break;
        }
        case "profile": {
          const patch: Record<string, unknown> = {};
          // A name that isn't one is left out and the stored one stays; the rest of this op and the request still go through.
          if (op.firstName !== undefined && isPersonName(op.firstName)) patch.first_name = tidyName(op.firstName).slice(0, 40);
          // The surname (E9b): trimmed, at most 60 characters, and an empty one is no surname.
          if (op.lastName !== undefined && (op.lastName.trim() === "" || isPersonName(op.lastName))) patch.last_name = tidyName(op.lastName).slice(0, 60) || null;
          if (op.onboarding !== undefined) patch.onboarding_state = op.onboarding;
          if (op.activeProfileId !== undefined) patch.active_exam_profile_id = id(op.activeProfileId);
          if (Object.keys(patch).length) checkOwn(await db.from("profiles").update(patch as never).eq("id", userId).select("id"));
          break;
        }
        case "onboardingDraft":
          // The database drops it again when the onboarding isn't pending (the profiles_clear_onboarding_draft trigger).
          checkOwn(await db.from("profiles").update({ onboarding_draft: op.draft } as never).eq("id", userId).select("id"));
          break;
        case "examProfile.put": {
          const p = op.profile;
          const row = { id: id(p.id), user_id: userId, exam_kind: p.exam, level: p.level, extended_subject: p.exam === "matura" && p.level === "extended" ? (p.extendedSubject ?? null) : null, subjects: p.subjects, exam_date: p.examDate, pace: p.pace, confidence: p.confidence };
          check((await db.from("exam_profiles").upsert(row as never, { onConflict: "id" })).error);
          break;
        }
        case "examProfile.delete":
          check((await db.from("exam_profiles").delete().eq("id", id(op.id))).error);
          break;
        case "prefs":
          check((await db.rpc("set_topic_prefs" as never, { p_exam_profile: id(op.profileId), p_topic_keys: op.change === "reset" ? null : op.topicKeys, p_change: op.change } as never)).error);
          break;
        case "template.put": {
          const t = op.template;
          const fields = {
            title: t.title.slice(0, 80) || "Trening",
            mode: t.mode === "review" ? "review" : t.mode,
            exam_profile_id: t.profileId ? id(t.profileId) : null,
            filters: { topicIds: t.topicIds, difficulty: t.difficulty, count: t.count, ...(t.assist ? { assist: t.assist } : {}), ...(t.level ? { level: t.level } : {}), ...(t.kinds?.length ? { kinds: t.kinds } : {}), ...(t.setup ? { setup: t.setup } : {}) },
          };
          const { data: existing, error } = await db.from("practice_templates").select("id, runs").eq("id", id(t.id)).maybeSingle();
          check(error);
          // An existing row takes the subject and the run count too (S1: a changed subject and runTemplate's runs++);
          // the count never goes back, so a device with an older copy can't lower it.
          const owned = { ...fields, subject_id: await subjectId(db, t.subject), runs: Math.max(existing?.runs ?? 0, t.runs ?? 0) };
          if (existing) check((await db.from("practice_templates").update(owned as never).eq("id", id(t.id))).error);
          else check((await db.from("practice_templates").insert({ ...owned, id: id(t.id), user_id: userId } as never)).error);
          break;
        }
        case "template.plan":
          // Who may plan, and when: the database's practice_templates_planned trigger.
          check((await db.from("practice_templates").update({ planned_at: op.planned?.at ?? null, planned_repeat: op.planned?.repeat ?? null } as never).eq("id", id(op.id))).error);
          break;
        case "template.delete":
          check((await db.from("practice_templates").delete().eq("id", id(op.id))).error);
          break;
        case "agent.create": {
          const a = op.agent;
          check((await db.rpc("create_tutor_agent" as never, { p_name: a.name.slice(0, 40), p_face: a.face, p_color: a.color ?? null, p_purpose: a.purpose ?? "", p_permissions: a.permissions, p_tone: a.tone ?? null, p_id: id(a.id) } as never)).error);
          break;
        }
        case "agent.update": {
          const a = op.agent;
          check((await db.from("tutor_agents").update({ name: a.name.slice(0, 40), face: a.face, color: a.color ?? null, purpose: a.purpose ?? "", permissions: a.permissions, tone: a.tone ?? null } as never).eq("id", id(a.id))).error);
          break;
        }
        case "agent.delete":
          check((await db.from("tutor_agents").delete().eq("id", id(op.id))).error);
          break;
        case "chat.rename":
          check((await db.from("ai_chats").update({ title: op.title } as never).eq("user_id", userId).eq("id", op.id)).error);
          break;
        case "chat.delete":
          // The student's own only (RLS and the id); one already gone is deleted all the same.
          check((await db.from("ai_chats").delete().eq("user_id", userId).eq("id", op.id)).error);
          break;
        case "chats.clear":
          // As the student (RLS: own rows only), scoped to the session's own id too; ai_messages and the token rows go with them (on delete cascade).
          check((await db.from("ai_chats").delete().eq("user_id", userId)).error);
          break;
        case "message.update": {
          const patch: Record<string, unknown> = {};
          if (op.feedback !== undefined) patch.feedback = op.feedback;
          if (op.reported !== undefined) patch.reported = op.reported?.slice(0, 500) ?? null;
          if (Object.keys(patch).length) check((await db.from("ai_messages").update(patch as never).eq("user_id", userId).eq("id", op.messageId)).error);
          break;
        }
        case "memory.add":
          check((await db.rpc("add_memory" as never, { p_section: op.item.section, p_text: op.item.text.slice(0, 280), p_exam_profile: op.profileId ? id(op.profileId) : null, p_id: id(op.item.id) } as never)).error);
          break;
        case "memory.put":
          check((await db.rpc("put_memory", { p_id: id(op.item.id), p_section: op.item.section, p_text: op.item.text.slice(0, 280), p_source: op.item.source, p_key: op.item.key ?? undefined, p_exam_profile: op.profileId ? id(op.profileId) : undefined })).error);
          break;
        case "memory.delete":
          check((await db.from("tutor_memory").delete().eq("id", id(op.id))).error);
          break;
        case "memory.clear":
          // Every row, the tutor's own (add_memory) included. memory_dismissed stays: it keeps the automatic items from coming back.
          check((await db.from("tutor_memory").delete().eq("user_id", userId)).error);
          break;
        case "session.meta": {
          const patch = { ...op.patch, ...(op.patch.template_id ? { template_id: id(op.patch.template_id) } : {}) };
          check((await db.from("training_sessions").update(patch as never).eq("id", op.sessionId)).error);
          break;
        }
        case "task.patch":
          check((await db.from("session_tasks").update(op.patch as never).eq("id", op.sessionTaskId)).error);
          break;
        case "note.add":
          // Sent twice (its answer was lost), it is still one note.
          check((await db.from("simulation_notes").upsert({ id: id(op.note.id), user_id: userId, session_task_id: op.sessionTaskId, text: op.note.text.slice(0, 2000) } as never, { onConflict: "id", ignoreDuplicates: true })).error);
          break;
        case "note.delete":
          check((await db.from("simulation_notes").delete().eq("id", id(op.id))).error);
          break;
        case "selfMark": {
          const { data: attempt, error } = await db.from("attempts").select("id").eq("session_task_id", op.sessionTaskId).or("status.eq.awaiting_marking,marked_by.eq.self").order("try_number", { ascending: false }).limit(1).maybeSingle();
          check(error);
          if (!attempt) throw new OpError("EX409", "already_marked");
          check((await db.rpc("self_mark" as never, { p_attempt: attempt.id, p_points: op.points } as never)).error);
          break;
        }
        case "ai.session":
          check((await db.rpc("consume_ai_session" as never)).error);
          break;
        case "plan":
          // Its own guard (SEC2, 21 Dec 2026), not only the route's: once the route works in production, this would give anyone Max for free.
          if (process.env.NODE_ENV !== "development") throw new OpError("EX403", "dev_only");
          // The dev panel's switch never overwrites a plan a subscription gives (PAY4): refused, nothing written.
          if ((await storedPlan(userId))?.status) throw new OpError("EX409", "plan_from_stripe");
          check((await ((await serviceDb()) as unknown as Db).from("user_plans").upsert({ user_id: userId, plan: op.plan, source: "dev", updated_at: new Date().toISOString() } as never, { onConflict: "user_id" })).error);
          break;
      }
      results.push({ ok: true });
    } catch (error) {
      if (error instanceof StaleSession && !renewed) {
        renewed = true;
        await renewStudent(userId);
        const fresh = await student().catch(() => null);
        if (fresh?.userId === userId) {
          db = fresh.db;
          at -= 1;
          continue;
        }
      }
      results.push({ ok: false, code: error instanceof OpError ? error.code : "EX500", message: error instanceof OpError ? error.message : "failed" });
    }
  }
  return { results };
}

/* ── The photo (app/api/dashboard/me/avatar) ──────────────────────────────── */

export const AVATAR_MAX_BYTES = 1024 * 1024;

/** The image type from the file's own first bytes (png, jpeg or webp), never from what the request says it is. */
export function sniffImage(bytes: Uint8Array): { type: "image/png" | "image/jpeg" | "image/webp"; ext: "png" | "jpg" | "webp" } | null {
  const at = (offset: number, ...values: number[]) => values.every((value, index) => bytes[offset + index] === value);
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: "image/png", ext: "png" };
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return { type: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: "image/webp", ext: "webp" };
  return null;
}

/** The student's own photo path, only when it is inside their own folder. */
async function ownAvatarPath(db: Db, userId: string) {
  const { data, error } = await db.from("profiles").select("avatar_path").eq("id", userId).maybeSingle();
  check(error);
  const path = data?.avatar_path ?? null;
  return path && path.startsWith(`${userId}/`) && !path.includes("..") ? path : null;
}

/** The photo's bytes and sniffed type, read as the student (RLS on the private bucket); null when there is none. */
export async function readAvatar() {
  const { db, userId } = await student();
  const path = await ownAvatarPath(db, userId);
  if (!path) return null;
  const { data: file, error } = await db.storage.from("avatars").download(path);
  if (error || !file || file.size > AVATAR_MAX_BYTES) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  return kind ? { bytes, type: kind.type } : null;
}

/*
 * Students can't write to Storage themselves (SEC2): the server does, with the service role, and only into the folder of
 * the student whose session it has just checked.
 */
const avatarFiles = async () => (await serviceDb()).storage.from("avatars");

/** Deletes the student's photos but `keep`: also any an interrupted change left behind. */
async function removeAvatars(userId: string, keep?: string) {
  const { data, error } = await (await avatarFiles()).list(userId, { limit: 1000 });
  if (error) return error;
  const old = data.filter((file) => file.name !== keep).map((file) => `${userId}/${file.name}`);
  return old.length ? (await (await avatarFiles()).remove(old)).error : null;
}

/** Stores a new photo under `<uid>/` (a new name each time, so its address changes), points the profile at it and removes the old one. */
export async function writeAvatar(bytes: Uint8Array) {
  const kind = sniffImage(bytes);
  if (!kind) throw new OpError("EX422", "not_an_image");
  if (bytes.length > AVATAR_MAX_BYTES) throw new OpError("EX413", "photo_too_large");
  const { db, userId } = await student();
  const files = await avatarFiles();
  const name = `avatar-${Date.now().toString(36)}.${kind.ext}`;
  const path = `${userId}/${name}`;
  check((await files.upload(path, bytes, { contentType: kind.type, upsert: false })).error);
  const saved = await db.from("profiles").update({ avatar_path: path } as never).eq("id", userId).select("id");
  if (saved.error || !saved.data.length) await files.remove([path]);
  checkOwn(saved);
  await removeAvatars(userId, name);
}

/** Removes the photo: the object and the profile's path. */
export async function deleteAvatar() {
  const { db, userId } = await student();
  check((await db.from("profiles").update({ avatar_path: null } as never).eq("id", userId)).error);
  check(await removeAvatars(userId));
}

export { OpError };
