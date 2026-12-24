import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_AI_CALLS, DEFAULT_AI_PLANS, DEFAULT_MESSAGE_TOKENS, contextBudget, monthRenewal, type AiCall } from "@/lib/ai/planDefaults";
import type { PlanTier } from "@/lib/dashboard/types";

/*
 * The tutor route's limits (round 2026-11-29, E2). The numbers are the database's, in one place
 * (private.plan_settings and private.ai_settings, docs/database/SCHEMA.md §4c), read through public.ai_settings() with
 * the server's key and kept for a minute, so one SQL UPDATE reaches the route without a deploy. Study sessions and the
 * messages in one are counted by the database (consume_ai_session, the ai_messages trigger); the month's real tokens,
 * the global daily ceiling and the session's context are checked here before each model call.
 */

/** One plan's numbers: its sessions, messages and month, and one call's reply cap, input, history window and tool steps (E6). */
export type AiPlanSettings = AiCall & { sessionsDaily: number; messagesPerSession: number; monthlyTokens: number; contextBudget: number };
export type AiSettings = { plans: Record<PlanTier, AiPlanSettings>; globalDailyTokens: number; /** Free is refused from this share of it on (S3); Pro and Max have the whole. */ freeDailyShare: number; messageTokens: number };

/** The migration's seed, for a read that fails: the only copy of the token numbers outside the database. */
const DEFAULT_MONTHLY_TOKENS: Record<PlanTier, number> = { free: 1_000_000, pro: 3_500_000, max: 7_000_000 };
export const DEFAULT_AI_SETTINGS: AiSettings = {
  plans: Object.fromEntries(
    (["free", "pro", "max"] as const).map((plan) => [plan, { ...DEFAULT_AI_PLANS[plan], ...DEFAULT_AI_CALLS[plan], monthlyTokens: DEFAULT_MONTHLY_TOKENS[plan], contextBudget: contextBudget(DEFAULT_AI_PLANS[plan].messagesPerSession, DEFAULT_AI_CALLS[plan].replyTokens) }]),
  ) as Record<PlanTier, AiPlanSettings>,
  globalDailyTokens: 2_000_000,
  freeDailyShare: 0.6,
  messageTokens: DEFAULT_MESSAGE_TOKENS,
};

const CACHE_MS = 60_000;
let cached: { at: number; value: AiSettings } | null = null;

type PlanRow = { sessions_daily: number; messages_per_session: number; monthly_tokens: number; context_budget: number; reply_tokens?: number; input_tokens_per_message?: number; history_messages?: number; tool_steps?: number };
type SettingsRow = { plans: Record<string, PlanRow>; global_daily_tokens: number; free_daily_share?: number; message_tokens: number };

/** The settings as the database holds them, read at most once a minute; the seed's numbers when the read fails. */
export async function aiSettings(service: SupabaseClient): Promise<AiSettings> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const { data, error } = await service.rpc("ai_settings" as never);
  const row = data as SettingsRow | null;
  if (error || !row?.plans) {
    console.error("[ai] settings read failed; using the defaults");
    return DEFAULT_AI_SETTINGS;
  }
  const plan = (tier: PlanTier): AiPlanSettings => {
    const own = row.plans[tier];
    if (!own) return DEFAULT_AI_SETTINGS.plans[tier];
    const call = DEFAULT_AI_CALLS[tier];
    return {
      sessionsDaily: own.sessions_daily,
      messagesPerSession: own.messages_per_session,
      monthlyTokens: Number(own.monthly_tokens),
      contextBudget: own.context_budget,
      replyTokens: own.reply_tokens ?? call.replyTokens,
      inputTokensPerMessage: own.input_tokens_per_message ?? call.inputTokensPerMessage,
      historyMessages: own.history_messages ?? call.historyMessages,
      toolSteps: own.tool_steps ?? call.toolSteps,
    };
  };
  const value: AiSettings = { plans: { free: plan("free"), pro: plan("pro"), max: plan("max") }, globalDailyTokens: Number(row.global_daily_tokens), freeDailyShare: Number(row.free_daily_share ?? DEFAULT_AI_SETTINGS.freeDailyShare), messageTokens: row.message_tokens };
  cached = { at: Date.now(), value };
  return value;
}

/** Forgets the cached settings (tests). */
export const forgetAiSettings = () => void (cached = null);

/** One message of the student's, at most (the column holds 8 000; a question is far shorter). 2 000 ÷ 4 = the 500-token estimate. */
export const MAX_MESSAGE_CHARS = 2_000;

/** The engine's estimate (lib/dashboard/engine estimateTokens): about four characters a token. What a stored message counts. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** The input cap's estimate (E6): characters ÷ 3, on the safe side for Polish. What one call's input is measured with. */
export const inputTokens = (text: string) => Math.ceil(text.length / 3);

export type TutorRefusal = { code: "EX429"; message: "ai_token_limit" | "ai_monthly_limit"; resetsAt?: string } | { code: "EX410"; message: "context_full" | "message_limit" };

/** Midnight at the start of `day` (YYYY-MM-DD) in Europe/Warsaw, as an ISO instant. */
function warsawMidnight(day: string) {
  const noon = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", timeZoneName: "longOffset" }).formatToParts(noon).find((part) => part.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00";
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

/**
 * Whether one more call fits: the session's message cap, everyone's tokens today under the global ceiling (Free: under its share of it), the student's tokens this Warsaw month
 * under the plan's budget (room for this message and a full reply), and the message within the session's context.
 */
export function tutorCallRefusal(input: { settings: AiSettings; plan: PlanTier; monthTokens: number; tokensTodayAll: number; contextUsed: number; contextBudget: number; message: string; /** The student's messages already in this session. */ asked?: number; now?: Date }): TutorRefusal | null {
  const { settings } = input;
  // The database refuses one more too (the ai_messages trigger); this says so before anything is spent.
  if ((input.asked ?? 0) >= settings.plans[input.plan].messagesPerSession) return { code: "EX410", message: "message_limit" };
  const call = estimateTokens(input.message) + settings.plans[input.plan].replyTokens;
  const today = settings.globalDailyTokens * (input.plan === "free" ? settings.freeDailyShare : 1);
  if (input.tokensTodayAll + call > today) return { code: "EX429", message: "ai_token_limit" };
  if (input.monthTokens + call > settings.plans[input.plan].monthlyTokens) return { code: "EX429", message: "ai_monthly_limit", resetsAt: warsawMidnight(monthRenewal(input.now)) };
  if (input.contextUsed + estimateTokens(input.message) > (input.contextBudget || settings.plans[input.plan].contextBudget)) return { code: "EX410", message: "context_full" };
  return null;
}
