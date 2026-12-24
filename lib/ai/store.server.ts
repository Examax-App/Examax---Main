import "server-only";

import type { ExplanationStyle } from "@/lib/ai/prompt";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ModelMessage } from "ai";
import { aiSettings, estimateTokens, type AiSettings } from "@/lib/ai/limits";
import type { TutorAgent } from "@/lib/ai/prompt";
import { itemsOf, storedItems, summaryState, type AskItem } from "@/lib/ai/actions";
import { coursePools } from "@/lib/ai/course.server";
import { layOut, tidy, stepRef, MIN_TASKS, TITLE_BYTES } from "@/lib/ai/course";
import { findTarget, findTargets, guideTargets, nearTargets } from "@/lib/ai/topicGuide";
import { topicGuide } from "@/lib/ai/topicGuide.server";
import { askedByName, type AskKind } from "@/lib/ai/permission";
import { papersFor, spentLine, stillOpen, type Simulations } from "@/lib/ai/simulation";
import { taskText } from "@/lib/ai/taskText";
import { askKind, type HistoryAccess, type TaskHelp, type TutorAsk, type TutorDeps } from "@/lib/ai/tools.server";
import { historyBlock, roadmapBlock, studentBlock } from "@/lib/ai/context.server";
import type { Database } from "@/lib/dashboard/data/db.types";
import type { AgentPermission, AiTone, ChatAttachment, PlanTier } from "@/lib/dashboard/types";

/*
 * The dev tutor route's data on examax-dev (round 2026-11-21, B3), as the dev
 * test student (lib/dashboard/data/devBank.server.ts). The student's own
 * client reads (RLS decides) and calls the RPCs that need auth.uid():
 * consume_ai_session, add_memory, topic_task_counts. Chats and messages are
 * written with the dev project's secret client, as the server only may
 * (SCHEMA.md §4a), always with the student's own id. Content the student can't
 * read (task topics, keys) is read with the secret client too, and only after
 * the student's own rows prove the right to it.
 */

type Db = SupabaseClient<Database>;
export type TutorContext = { student: Db; service: Db; userId: string; plan: PlanTier; /** The AI numbers (private.plan_settings, §4c), read once a minute. */ settings: AiSettings };
export type ChatRow = { id: string; agent_id: string | null; purpose: string | null; context_used: number; context_budget: number; session_closed_at: string | null; history_access: string | null; refusals: number; summary: string | null; summary_upto: number };
const CHAT_COLUMNS = "id, agent_id, purpose, context_used, context_budget, session_closed_at, history_access, refusals, summary, summary_upto";

/** A refusal from the database or this layer, as the route's ApiError code and message. */
export class TutorStoreError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly resetsAt?: string,
  ) {
    super(message);
  }
}

function storeError(error: { code?: string; message: string; details?: string | null }): TutorStoreError {
  const code = /^EX\d{3}$/.test(error.code ?? "") ? error.code! : "EX500";
  let resetsAt: string | undefined;
  try {
    resetsAt = (JSON.parse(error.details ?? "") as { resets_at?: string }).resets_at;
  } catch {
    resetsAt = undefined;
  }
  return new TutorStoreError(code, code === "EX500" ? "store_failed" : error.message, resetsAt);
}

export async function tutorContext(): Promise<TutorContext> {
  const { serviceDb, studentDb } = await import("@/lib/dashboard/data/account.server");
  const { db, userId } = await studentDb();
  const student = db as unknown as Db;
  const service = (await serviceDb()) as unknown as Db;
  const [{ data }, settings] = await Promise.all([student.from("user_plans").select("plan").eq("user_id", userId).maybeSingle(), aiSettings(service)]);
  return { student, service, userId, plan: (data?.plan as PlanTier | undefined) ?? "free", settings };
}

/** The student's chat, or a new one: a new chat opens a study session (consume_ai_session, EX429 at the limit). */
export async function openChat(ctx: TutorContext, chatId: string | null, create: { purpose?: "builder"; agentId?: string | null; title?: string; profileId?: string | null; aboutTask?: string | null } = {}): Promise<ChatRow> {
  if (chatId) {
    const chat = await findChat(ctx, chatId);
    if (chat.session_closed_at) throw new TutorStoreError("EX410", "session_closed");
    return chat;
  }
  const consumed = await ctx.student.rpc("consume_ai_session");
  if (consumed.error) throw storeError(consumed.error);
  const { data, error } = await ctx.service
    .from("ai_chats")
    .insert({ user_id: ctx.userId, title: create.title ?? "", exam_profile_id: create.profileId ?? null, context_session_task_id: create.aboutTask ?? null, context_budget: ctx.settings.plans[ctx.plan].contextBudget, purpose: create.purpose ?? null, agent_id: create.agentId ?? null })
    .select(CHAT_COLUMNS)
    .single();
  if (error) throw storeError(error);
  return data as ChatRow;
}

/**
 * Whether the student has a practice exam running (AI2-LAST item 1): opened, not handed in, its time not up. Read from
 * their own sessions, never from the browser. A failed read throws, so the message fails instead of getting through.
 */
export async function sittingRunning(ctx: TutorContext) {
  const { data, error } = await ctx.service.from("training_sessions").select("id").eq("user_id", ctx.userId).eq("kind", "simulation").eq("status", "in_progress").gt("deadline", new Date().toISOString()).limit(1);
  if (error) throw storeError(error);
  return data.length > 0;
}

/** The student's own conversation (RLS), open or closed. */
export async function findChat(ctx: TutorContext, chatId: string): Promise<ChatRow> {
  const { data, error } = await ctx.student.from("ai_chats").select(CHAT_COLUMNS).eq("id", chatId).maybeSingle();
  if (error) throw storeError(error);
  if (!data) throw new TutorStoreError("EX404", "chat_not_found");
  return data as ChatRow;
}

/**
 * The reply being written, for every server to see (20261224120000_lasting_limits). "taken": another request is writing
 * the one that follows `answers`. Null when the database couldn't say: the reply goes on, known to this process only.
 */
export async function beginReplyRow(ctx: TutorContext, chatId: string, answers?: string): Promise<{ id: string; end: () => Promise<void> } | "taken" | null> {
  const { data, error } = await ctx.service.rpc("begin_ai_reply" as never, { p_user: ctx.userId, p_chat: chatId, ...(answers ? { p_answers: answers } : {}) } as never);
  if (error) {
    console.error(`[ai] reply row ${chatId} not made: ${error.code ?? "error"}`);
    return null;
  }
  const id = data as unknown as string | null;
  if (!id) return "taken";
  return {
    id,
    end: async () => {
      const { error: left } = await ctx.service.rpc("end_ai_reply" as never, { p_reply: id } as never);
      if (left) console.error(`[ai] reply row ${chatId} not ended: ${left.code ?? "error"}`);
    },
  };
}

/** Whether another server was asked to stop this reply; false when that can't be read. */
export async function replyStopped(ctx: TutorContext, replyId: string) {
  const { data, error } = await ctx.service.rpc("ai_reply_stopped" as never, { p_reply: replyId } as never);
  return !error && (data as unknown) === true;
}

/** "Zatrzymaj" for every server: whether there was a reply to stop. */
export async function stopReplyRows(ctx: TutorContext, chatId: string) {
  const { data, error } = await ctx.service.rpc("stop_ai_replies" as never, { p_user: ctx.userId, p_chat: chatId } as never);
  if (error) console.error(`[ai] reply ${chatId} not stopped elsewhere: ${error.code ?? "error"}`);
  return !error && (data as unknown) === true;
}

/** Whether the conversation was deleted meanwhile (here or on another device); false when that can't be read. */
export async function chatGone(ctx: TutorContext, chatId: string) {
  const { data, error } = await ctx.service.from("ai_chats").select("id").eq("id", chatId).eq("user_id", ctx.userId).maybeSingle();
  return !error && !data;
}

/** A custom tutor of the student's, by its server id: null when it isn't theirs. */
export async function ownAgent(ctx: TutorContext, agentId: string) {
  const { data } = await ctx.student.from("tutor_agents").select("id").eq("id", agentId).maybeSingle();
  return data?.id ?? null;
}

/** An exam profile of the student's, by its server id: null when it isn't theirs, and the conversation then belongs to none. */
export async function ownProfile(ctx: TutorContext, profileId: string) {
  const { data } = await ctx.student.from("exam_profiles").select("id").eq("id", profileId).eq("user_id", ctx.userId).maybeSingle();
  return data?.id ?? null;
}

/** A task of one of the student's sessions (session_tasks), that a "Wyjaśnij z AI" conversation is about: null when it isn't theirs. */
export async function ownSessionTask(ctx: TutorContext, sessionTaskId: string) {
  const { data } = await ctx.service.from("session_tasks").select("id, training_sessions!inner(user_id)").eq("id", sessionTaskId).eq("training_sessions.user_id", ctx.userId).maybeSingle();
  return data?.id ?? null;
}

/** Whether the history may be read in this conversation: its own answer first, then the student's remembered choice. */
export async function historyAccessOf(ctx: TutorContext, chat: ChatRow): Promise<HistoryAccess> {
  if (chat.history_access === "allow" || chat.history_access === "deny") return chat.history_access;
  const { data } = await ctx.student.from("user_settings").select("ai_history_access").eq("user_id", ctx.userId).maybeSingle();
  const remembered = (data as { ai_history_access?: string } | null)?.ai_history_access;
  return remembered === "allow" || remembered === "deny" ? remembered : "ask";
}

/** The student's answer to the consent popover: for this conversation, and remembered when they ticked it. */
async function setHistoryAccess(ctx: TutorContext, chat: ChatRow, allow: boolean, remember: boolean) {
  const value = allow ? "allow" : "deny";
  const { error } = await ctx.service.from("ai_chats").update({ history_access: value } as never).eq("id", chat.id).eq("user_id", ctx.userId);
  if (error) throw storeError(error);
  chat.history_access = value;
  if (remember) await rememberChoice(ctx, { ai_history_access: value });
}

/** "Zapamiętaj wybór". Failing to remember never takes the answer itself away: the pane asks again next time. */
async function rememberChoice(ctx: TutorContext, patch: object) {
  const { error } = await ctx.student.from("user_settings").update(patch as never).eq("user_id", ctx.userId);
  if (error) console.error(`[ai] permission not remembered: ${error.code || "error"}`);
}

/** A request already put to the student in this conversation, and what they said; `id` is its message's. */
export type StoredAsk = { id: string; item: string; ask: TutorAsk; state: AskItem["state"] };

/** The kinds remembered with "Zapamiętaj wybór" (user_settings.ai_permissions); a missing one is asked each time. */
async function rememberedPermissions(ctx: TutorContext) {
  const { data } = await ctx.student.from("user_settings").select("ai_permissions").eq("user_id", ctx.userId).maybeSingle();
  return ((data as { ai_permissions?: unknown } | null)?.ai_permissions ?? {}) as Partial<Record<AskKind, "allow" | "deny">>;
}

/**
 * The student's click in the pane (AI-core items 0 and 5): settles that one request once, in its own conversation
 * (settle_ai_action). A second answer, from another tab or a replay, changes nothing (`first: false`, with the state it
 * already has). The history's answer is kept on the conversation too; "Zapamiętaj wybór" keeps it as the setting. `all`
 * is every request of that message after the click: the tutor goes on once none of them waits.
 */
export async function settleAsk(ctx: TutorContext, chat: ChatRow, id: string, item: string, allow: boolean, remember: boolean): Promise<{ ask: TutorAsk; state: "done" | "declined"; first: boolean; all: AskItem[]; /** An allowed simulation, looked at again: the paper to open, or why it can't be. */ open?: { slug: string } & ReturnType<typeof stillOpen> }> {
  const settle = async (state: AskItem["state"]) => {
    const { data, error } = await ctx.service.rpc("settle_ai_action" as never, { p_user: ctx.userId, p_chat: chat.id, p_message: id, p_item: item, p_state: state } as never);
    if (error) throw storeError(error);
    return data as unknown as { state: AskItem["state"]; first: boolean };
  };
  const read = async () => {
    const { data: row, error } = await ctx.service.from("ai_messages").select("action, action_state").eq("id", id).eq("chat_id", chat.id).eq("user_id", ctx.userId).eq("role", "assistant").maybeSingle();
    if (error) throw storeError(error);
    return itemsOf(row?.action, row?.action_state);
  };
  const ask = (await read()).find((entry) => entry.id === item)?.ask;
  if (!ask) throw new TutorStoreError("EX404", "ask_not_found");
  const wanted = allow ? "done" : "declined";
  // Before it is settled: when the papers can't be read the request still waits, and the click can be given again.
  const open = allow && ask.type === "simulation" ? { slug: ask.proposal.slug, ...stillOpen(await simulationsOf(ctx), ask.proposal.slug) } : undefined;
  const { first } = await settle(wanted);
  const kind = askKind(ask);
  if (first && kind === "history") {
    try {
      await setHistoryAccess(ctx, chat, allow, remember);
    } catch (failure) {
      // The access wasn't saved, so the request waits again: the same click can be given once more.
      await settle("pending");
      throw failure;
    }
  } else if (first && remember && kind !== "course" && kind !== "history" && kind !== "simulation") await rememberChoice(ctx, { ai_permissions: { ...(await rememberedPermissions(ctx)), [kind]: allow ? "allow" : "deny" } });
  const all = await read();
  const state = all.find((entry) => entry.id === item)?.state;
  return { ask, state: state === "done" ? "done" : "declined", first, all, ...(open && state === "done" ? { open } : {}) };
}

/** The papers this student may sit as a simulation now, the best to propose first, and whether the plan has one left. */
async function simulationsOf(ctx: TutorContext): Promise<Simulations> {
  const { listPapers, simulationUsage } = await import("@/lib/dashboard/data/devBank.server");
  const { paperFromDTO, paperName } = await import("@/lib/dashboard/papers");
  const [usage, papers, me, sittings] = await Promise.all([
    simulationUsage(),
    listPapers(),
    ctx.student.from("profiles").select("active_exam_profile_id").eq("id", ctx.userId).maybeSingle(),
    ctx.service.from("training_sessions").select("papers(slug)").eq("user_id", ctx.userId).eq("kind", "simulation"),
  ]);
  if (me.error) throw storeError(me.error);
  if (sittings.error) throw storeError(sittings.error);
  const own = me.data?.active_exam_profile_id ? await ctx.student.from("exam_profiles").select("exam_kind, level, extended_subject, subjects").eq("id", me.data.active_exam_profile_id).maybeSingle() : null;
  if (own?.error) throw storeError(own.error);
  const profile = own?.data;
  if (!profile) return { papers: [], spent: spentLine(usage) };
  const sat = new Set((sittings.data ?? []).flatMap((row) => (row.papers?.slug ? [row.papers.slug] : [])));
  const student = { exam: profile.exam_kind === "e8" ? ("e8" as const) : ("matura" as const), subjects: (profile.subjects ?? []) as string[], level: profile.level, extended: profile.extended_subject };
  return { spent: spentLine(usage), papers: papersFor(papers, student, sat).map((paper) => ({ slug: paper.slug, title: paperName(paperFromDTO(paper)), subject: paper.subject, minutes: paper.minutes, points: paper.pointsTotal })) };
}

/** Whether a note the student allowed is in Pamięć AI (it may have been full): read back for the tutor's next words. */
export async function noteKept(ctx: TutorContext, text: string) {
  const { data } = await ctx.student.from("tutor_memory").select("id").eq("text", text).limit(1);
  return !!data?.length;
}

/** An allowed course of this conversation's, as it was saved; null when there is none in that message. */
export async function courseIn(ctx: TutorContext, chat: ChatRow, messageId: string) {
  const { data, error } = await ctx.service.from("ai_messages").select("action, action_state").eq("id", messageId).eq("chat_id", chat.id).eq("user_id", ctx.userId).maybeSingle();
  if (error) throw storeError(error);
  const found = itemsOf(data?.action, data?.action_state).find((entry) => entry.ask.type === "course" && entry.state === "done");
  return found?.ask.type === "course" ? found.ask.proposal : null;
}

/**
 * A step as it was opened before (AI-TEACH item 3). The student's "Krok 2: …" carries the step's reference, and so does
 * the reply; one that was stopped or broke off is marked `cut`. `reply`: the whole explanation. Without one, `left`
 * names the messages of the tries before, which the next reply replaces. `fresh`: one may still be being written.
 */
export async function stepOpenings(ctx: TutorContext, chatId: string, messageId: string, step: number) {
  const ref = stepRef(messageId, step);
  const { data, error } = await ctx.service.from("ai_messages").select("id, role, content, attachments, tokens_est, created_at").eq("chat_id", chatId).eq("user_id", ctx.userId).contains("attachments", JSON.stringify([{ kind: "step", ref }])).order("created_at").order("id");
  if (error) throw storeError(error);
  const cut = (row: (typeof data)[number]) => (row.attachments as unknown as ChatAttachment[]).some((attachment) => attachment.cut);
  const whole = data.find((row) => row.role === "assistant" && !cut(row));
  const openings = data.filter((row) => row.role === "user").map((row) => row.id);
  const last = data.at(-1);
  return {
    reply: whole ? { id: whole.id, text: whole.content } : null,
    openings,
    left: whole ? [] : data.map((row) => row.id),
    /** What the last cut try wrote, in tokens: at the plan's ceiling, it was the ceiling that ended it; a stopped one has fewer. */
    wrote: data.findLast((row) => row.role === "assistant" && cut(row))?.tokens_est ?? 0,
    fresh: !whole && last?.role === "user" && Date.now() - Date.parse(last.created_at) < 90_000,
  };
}

/** A step written again takes the place of the try that was cut off. Its tokens stay counted: they are not on the message. */
export async function dropMessages(ctx: TutorContext, chat: ChatRow, ids: string[]) {
  if (!ids.length) return;
  const { error } = await ctx.service.from("ai_messages").delete().in("id", ids).eq("chat_id", chat.id).eq("user_id", ctx.userId);
  if (error) throw storeError(error);
  // The summary counts the messages it holds from the start: with some gone, it starts that much earlier.
  if (chat.summary_upto > 0) await setSummary(ctx, chat, chat.summary ?? "", Math.max(0, chat.summary_upto - ids.length));
}

/** The newest message's id: a request that is still the last one was never followed by the tutor's reply. */
export async function lastMessageId(ctx: TutorContext, chatId: string): Promise<string | null> {
  const { data } = await ctx.service.from("ai_messages").select("id").eq("chat_id", chatId).eq("user_id", ctx.userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}

/** One more guard refusal in this conversation; the third closes its session. Returns whether it is now closed. */
export async function addRefusal(ctx: TutorContext, chat: ChatRow, max: number) {
  const refusals = Math.min(max, chat.refusals + 1);
  const closed = refusals >= max;
  const { error } = await ctx.service
    .from("ai_chats")
    .update({ refusals, ...(closed ? { session_closed_at: new Date().toISOString() } : {}) } as never)
    .eq("id", chat.id)
    .eq("user_id", ctx.userId);
  if (error) throw storeError(error);
  return closed;
}

export async function agentOf(ctx: TutorContext, agentId: string | null): Promise<{ agent: TutorAgent; permissions: AgentPermission[] | null }> {
  if (!agentId) return { agent: null, permissions: null };
  const { data } = await ctx.student.from("tutor_agents").select("name, purpose, tone, permissions").eq("id", agentId).maybeSingle();
  if (!data) return { agent: null, permissions: null };
  const permissions = data.permissions as AgentPermission[];
  return { agent: { name: data.name, purpose: data.purpose, tone: (data.tone as AiTone | null) ?? null, permissions }, permissions };
}

/**
 * Korepetytor AI › Osobowość: the tone and "Proponuje kolejne kroki" (E6), the student's own settings, with "Styl
 * wyjaśnień" from Preferencje nauki on every plan. A task of a training that has its own style (Pomoc AI) takes that one.
 */
export async function personalityOf(ctx: TutorContext, sessionTaskId?: string): Promise<{ tone: AiTone; proactive: boolean; style: ExplanationStyle }> {
  const [{ data }, own] = await Promise.all([
    ctx.student.from("user_settings").select("ai_tone, ai_proactive, explanation_style").eq("user_id", ctx.userId).maybeSingle(),
    sessionTaskId ? ctx.student.from("session_tasks").select("training_sessions!inner(filters)").eq("id", sessionTaskId).maybeSingle() : null,
  ]);
  const filters = (own?.data as { training_sessions?: { filters?: { settings?: { explain?: unknown } } } } | null | undefined)?.training_sessions?.filters;
  const style = [filters?.settings?.explain, data?.explanation_style].find((value): value is ExplanationStyle => value === "short" || value === "steps" || value === "examples") ?? "steps";
  return { style, tone: (data?.ai_tone as AiTone | undefined) ?? "warm", proactive: data?.ai_proactive !== false };
}

/**
 * Adds one call's real tokens (E6): to the conversation's split (in, out, summary) and to the student's month, in one
 * SQL call (add_chat_tokens → add_ai_tokens, the server's key only). A chat deleted meanwhile takes only its own split
 * with it: the month and the daily ceiling still get the tokens.
 */
export async function addChatTokens(ctx: TutorContext, chatId: string, tokens: { input: number; output: number; summary?: number }) {
  const round = (value: number | undefined) => Math.max(0, Math.round(value ?? 0));
  const { error } = await ctx.service.rpc("add_chat_tokens" as never, { p_user: ctx.userId, p_chat: chatId, p_in: round(tokens.input), p_out: round(tokens.output), p_summary: round(tokens.summary) } as never);
  if (error) throw storeError(error);
}

/** The conversation's running summary (≤ 1 200 characters) and how many first messages it covers; the server only. */
export async function setSummary(ctx: TutorContext, chat: ChatRow, summary: string, upto: number) {
  const { error } = await ctx.service.from("ai_chats").update({ summary: summary.slice(0, 1200), summary_upto: upto } as never).eq("id", chat.id).eq("user_id", ctx.userId);
  if (error) throw storeError(error);
  chat.summary = summary;
  chat.summary_upto = upto;
}

/** The student's own messages in a conversation so far, for the plan's messages per session. */
export async function askedIn(ctx: TutorContext, chatId: string) {
  const { count, error } = await ctx.student.from("ai_messages").select("id", { count: "exact", head: true }).eq("chat_id", chatId).eq("role", "user");
  if (error) throw storeError(error);
  return count ?? 0;
}

/** The student's real tokens this Warsaw month and everyone's today (ai_tokens_now, the server's key only), before a model call. */
export async function tokensNow(ctx: TutorContext) {
  const { data, error } = await ctx.service.rpc("ai_tokens_now" as never, { p_user: ctx.userId } as never);
  if (error) throw storeError(error);
  const row = (data ?? {}) as { month?: number | string; all_today?: number | string };
  return { month: Number(row.month ?? 0), allToday: Number(row.all_today ?? 0) };
}

/**
 * The conversation so far, oldest first, every message (≤ 200 a chat): the route takes the plan's window (E6). A reply
 * that was only a request has no words and isn't sent to the model; the requests come back on their own.
 */
export async function conversation(ctx: TutorContext, chatId: string, /** Messages about to be replaced. */ without: string[] = []): Promise<{ messages: ModelMessage[]; asks: StoredAsk[]; /** What the student attached, message by message, the newest last. */ attached: ChatAttachment[][] }> {
  const { data, error } = await ctx.student.from("ai_messages").select("id, role, content, action, action_state, attachments").eq("chat_id", chatId).order("created_at", { ascending: true }).limit(200);
  if (error) throw storeError(error);
  const rows = (data ?? []).filter((row) => !without.includes(row.id));
  return {
    messages: rows.filter((row) => row.content.trim()).map((row) => ({ role: row.role as "user" | "assistant", content: row.content })),
    asks: rows.filter((row) => row.action && row.action_state).flatMap((row) => itemsOf(row.action, row.action_state).map(({ id, ask, state }) => ({ id: row.id, item: id, ask, state }))),
    attached: rows.filter((row) => row.role === "user").map((row) => (Array.isArray(row.attachments) ? (row.attachments as unknown as ChatAttachment[]) : [])),
  };
}
export const history = async (ctx: TutorContext, chatId: string) => (await conversation(ctx, chatId)).messages;

export async function addMessage(ctx: TutorContext, chatId: string, message: { role: "user" | "assistant"; content: string; tokens?: number; /** What the student put beside the question, as references with their labels; never content. */ attachments?: ChatAttachment[]; /** What the reply asks for, each with its own state (done: a remembered "Zezwól"). */ asks?: AskItem[]; suggestions?: string[] }) {
  const { data, error } = await ctx.service.from("ai_messages").insert({
    chat_id: chatId,
    user_id: ctx.userId,
    role: message.role,
    content: message.content.slice(0, 8000),
    tokens_est: message.tokens ?? estimateTokens(message.content),
    ...(message.attachments?.length ? { attachments: message.attachments as unknown as Database["public"]["Tables"]["ai_messages"]["Insert"]["attachments"] } : {}),
    ...(message.asks?.length ? { action: storedItems(message.asks) as unknown as Database["public"]["Tables"]["ai_messages"]["Insert"]["action"], action_state: summaryState(message.asks) } : {}),
    ...(message.suggestions?.length ? { suggestions: message.suggestions } : {}),
  }).select("id").single();
  // The insert's trigger finds no chat of this student's: it was deleted while the answer was being written.
  if (error?.message === "not_your_chat") throw new TutorStoreError("EX404", "chat_not_found");
  if (error) throw storeError(error);
  return data.id;
}

/**
 * Takes back a question that got no answer (undo_ai_turn, the server's key only): the message, and with it the session
 * when it opened one. `stopped`: by the student, at most ten a day (S3); past them it stays and counts. Never throws: the student is already being told the tutor is unavailable.
 */
export async function undoTurn(ctx: TutorContext, chatId: string, messageId: string | null, stopped = false) {
  const { data, error } = await ctx.service.rpc("undo_ai_turn" as never, { p_chat: chatId, ...(messageId ? { p_message: messageId } : {}), ...(stopped ? { p_stopped: true } : {}) } as never);
  if (error) console.error(`[ai] undo ${chatId} failed: ${error.code}`);
  return !error && (data as boolean | null) !== false;
}

/** The exam a subject is prepared for: the student's active profile, unless another exam is named. */
async function examOf(ctx: TutorContext, subject: "math" | "polish" | "english", named?: "e8" | "matura"): Promise<{ exam: "e8" | "matura"; level: "basic" | "extended" | null }> {
  const { data: me } = await ctx.student.from("profiles").select("active_exam_profile_id").eq("id", ctx.userId).maybeSingle();
  const { data: own } = me?.active_exam_profile_id ? await ctx.student.from("exam_profiles").select("exam_kind, level, extended_subject").eq("id", me.active_exam_profile_id).maybeSingle() : { data: null };
  const exam = named ?? (own?.exam_kind === "e8" ? "e8" : "matura");
  // Extended is one subject's level: the other two are sat at the basic one. An older profile names no subject.
  const extended = own?.exam_kind === "matura" && own.level === "extended" && (!own.extended_subject || own.extended_subject === subject);
  return { exam, level: exam === "e8" ? null : extended ? "extended" : "basic" };
}

/** The same action, whatever order its keys were stored in (jsonb reorders them). */
const sorted = (value: unknown): unknown => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, inner]) => [key, sorted(inner)])) : value);

/**
 * The tools' data, for this student. `asks`: this conversation's earlier requests; `message`: the student's newest
 * words — after "Nie teraz" a kind is asked again only when the student brings it up themselves ("ułóż mi trening").
 */
export function tutorDeps(ctx: TutorContext, chat: ChatRow, talk: { asks: StoredAsk[]; message: string } = { asks: [], message: "" }): TutorDeps {
  return {
    async permission(kind) {
      // The builder's proposals start a training at once and refine one another: each is the student's to accept there.
      if (chat.purpose === "builder") return "ask";
      const named = askedByName(talk.message).includes(kind);
      // A course and a simulation are asked about every time.
      const remembered = kind === "course" || kind === "simulation" ? undefined : (await rememberedPermissions(ctx))[kind];
      if (remembered === "allow") return "allow";
      // A remembered "Nie teraz" stops the tutor's own proposals; what the student asks for by name is asked again.
      if (remembered === "deny") return named ? "ask" : "deny";
      const last = talk.asks.findLast((entry) => askKind(entry.ask) === kind);
      return last?.state === "declined" && !named ? "deny" : "ask";
    },
    alreadyDone: (ask) => ask.type === "course" ? talk.asks.some((entry) => entry.state === "done" && entry.ask.type === "course" && entry.ask.proposal.topic.key === ask.proposal.topic.key) && !askedByName(talk.message).includes("course") : ask.type === "simulation" ? talk.asks.some((entry) => entry.state === "done" && entry.ask.type === "simulation" && entry.ask.proposal.slug === ask.proposal.slug) && !askedByName(talk.message).includes("simulation") : chat.purpose !== "builder" && ask.type !== "create_practice" && talk.asks.some((entry) => entry.state === "done" && JSON.stringify(sorted(entry.ask)) === JSON.stringify(sorted(ask))),
    // The roadmap's statuses come from the student's results: Pro and Max ("Kontekst Twojej roadmapy"), with the history's consent.
    summary: async () => {
      const [student, access] = await Promise.all([studentBlock(ctx), historyAccessOf(ctx, chat)]);
      return { ...student, roadmap: await roadmapBlock(ctx, ctx.plan !== "free" && access === "allow") };
    },
    async historyAccess() {
      const access = await historyAccessOf(ctx, chat);
      return access === "deny" && askedByName(talk.message).includes("history") ? "ask" : access;
    },
    history: () => historyBlock(ctx),
    async topicCounts(exam, subject) {
      const { data, error } = await ctx.student.rpc("topic_task_counts", { p_exam: exam, p_subject: subject });
      if (error) throw storeError(error);
      return new Map((data ?? []).map((row) => [row.topic_key, row.published]));
    },
    async topicGuide(subject, topic, exam) {
      const own = await examOf(ctx, subject, exam);
      return topicGuide(ctx.service, subject, topic, own.exam, own.level);
    },
    async planCourse(wanted) {
      const { subject } = wanted;
      // Two topics in one name: the course is on the first, and the tutor says the next one can follow.
      const [target, ...later] = findTargets(subject, wanted.topic);
      if (!target) return { problem: "Nie ma takiego tematu w programie. Weź klucz z near, najbliższy prośbie ucznia.", near: nearTargets(subject, wanted.topic) };
      const { exam, level } = await examOf(ctx, subject);
      // Only the topic's own concepts may be a step's topic: a course stays on what was asked.
      // The step's own words name its concept when the model gave no key.
      const own = wanted.steps.map((step) => findTarget(subject, step.topic ?? step.title)).map((found) => (found && found.key.startsWith(`${target.key}.`) ? found : null));
      const targets = [...new Map([target, ...own.filter((found) => found !== null)].map((found) => [found.key, found])).values()];
      const steps = layOut(wanted.steps.map((step, at) => ({ title: step.title, about: step.about, ...(own[at] ? { key: own[at].key } : {}) })), await coursePools(ctx.service, ctx.userId, targets, exam, level), target.key);
      if (!steps) {
        // Too few tasks: the topic above a concept, then the chapter's other topics that have enough.
        const chapter = target.topicKey.split(".").slice(0, 2).join(".");
        const beside = guideTargets(subject).filter((other) => !other.concept && other.key !== target.key && other.key.startsWith(`${chapter}.`)).sort((a, b) => Number(b.key === target.topicKey) - Number(a.key === target.topicKey));
        const counts = await coursePools(ctx.service, ctx.userId, beside, exam, level);
        return { problem: `W bazie jest za mało zadań CKE na kurs z tematu „${target.name}” na tym egzaminie. Powiedz to i zaproponuj temat z near.`, final: true, near: beside.filter((other) => (counts.get(other.key)?.tasks.length ?? 0) >= MIN_TASKS).slice(0, 3).map(({ key, name }) => ({ key, name })) };
      }
      return { course: { title: tidy(later.length ? target.name : wanted.title, TITLE_BYTES), subject, exam, level, topic: { key: target.key, name: target.name }, steps }, later: later.map(({ key, name }) => ({ key, name })) };
    },
    simulations: () => simulationsOf(ctx),
    async saveMemory(text) {
      const { error } = await ctx.student.rpc("add_memory", { p_section: "learning", p_text: text });
      if (error) throw storeError(error);
    },
    taskHelp: (sessionTaskId) => taskHelp(ctx, sessionTaskId),
  };
}

/**
 * Test mode's fixtures (development only, lib/ai/testModel.server.ts): the first roadmap topic with published CKE tasks
 * (one the message names, if any) for #approve, and the student's latest answered session task for #tool.
 */
export async function testFixtures(ctx: TutorContext, chat: ChatRow, message = "") {
  const deps = tutorDeps(ctx, chat);
  const summary = await deps.summary();
  let topic: { subject: "math" | "polish" | "english"; key: string } | null = null;
  const { bankExams } = await import("@/lib/dashboard/data/map");
  const exam = summary.exam ?? "matura";
  const level = exam === "matura" ? (summary.level === "pr" ? "extended" : "basic") : null;
  const counts = new Map<string, Map<string, number>>();
  const countsFor = async (code: string, subject: string) => {
    if (!counts.has(`${code}:${subject}`)) counts.set(`${code}:${subject}`, await deps.topicCounts(code, subject));
    return counts.get(`${code}:${subject}`)!;
  };
  const said = new Set((message.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 5)));
  const named = (name: string) => (name.toLowerCase().match(/\p{L}{4,}/gu) ?? []).some((word) => said.has(word.slice(0, 5)));
  const chapters = summary.roadmap?.chapters ?? [];
  for (const chapter of [...chapters.map((own) => ({ ...own, topics: own.topics.filter((candidate) => named(candidate.name)) })), ...chapters]) {
    for (const candidate of chapter.topics) {
      const subject = candidate.key.split(".")[0] as "math" | "polish" | "english";
      let published = 0;
      for (const code of bankExams(exam, level)) published += (await countsFor(code, subject)).get(candidate.key) ?? 0;
      if (published) {
        topic = { subject, key: candidate.key };
        break;
      }
    }
    if (topic) break;
  }
  const { data: answered } = await ctx.student.from("attempts").select("session_task_id").in("status", ["graded", "awaiting_marking"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return { exam, level: level as "basic" | "extended" | null, topic, sessionTaskId: (answered?.session_task_id as string | undefined) ?? null };
}

/** A task's content and key for the tutor, only once the student has answered it in their own session (DATA-CONTRACT §2). */
async function taskHelp(ctx: TutorContext, sessionTaskId: string): Promise<TaskHelp | null> {
  const { data: answered } = await ctx.student.from("attempts").select("task_id").eq("session_task_id", sessionTaskId).in("status", ["graded", "awaiting_marking"]).limit(1).maybeSingle();
  if (!answered) return null;
  const [task, solution, explanation] = await Promise.all([
    ctx.service.from("tasks").select("number, content_md, choices, answer_spec, task_groups(intro_md)").eq("id", answered.task_id).maybeSingle(),
    ctx.service.from("task_solutions").select("answer, official_solution_md").eq("task_id", answered.task_id).maybeSingle(),
    ctx.service.from("task_explanations").select("steps").eq("task_id", answered.task_id).eq("status", "published").maybeSingle(),
  ]);
  if (!task.data) return null;
  return { number: task.data.number, content: taskText((task.data as unknown as { task_groups?: { intro_md: string | null } | null }).task_groups?.intro_md ?? "", task.data), answer: solution.data?.answer ?? null, solution: solution.data?.official_solution_md ?? null, steps: explanation.data?.steps ?? [] };
}
