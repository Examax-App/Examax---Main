import { AI_DAILY_LIMIT } from "@/lib/pricing";
import type { PlanTier } from "@/lib/dashboard/types";

/*
 * Korepetytor AI's numbers per plan live on the server, in one place: private.plan_settings and private.ai_settings
 * (docs/database/SCHEMA.md §4c). One SQL UPDATE changes them; the tutor route (lib/ai/limits.ts) and the app (the /me
 * snapshot's `ai`) read them from there. This file is only the fallback for a read that fails, the same numbers the
 * migration seeded (the user, 29 Nov 2026). The browser never gets token numbers: the month is a percentage.
 */

/** What the app shows per plan: study sessions a Europe/Warsaw day, the student's messages in one session. */
export type AiPlan = { sessionsDaily: number; messagesPerSession: number };

export const DEFAULT_AI_PLANS: Record<PlanTier, AiPlan> = {
  free: { sessionsDaily: AI_DAILY_LIMIT.free, messagesPerSession: 6 },
  pro: { sessionsDaily: 15, messagesPerSession: 10 },
  max: { sessionsDaily: 40, messagesPerSession: 12 },
};

/**
 * One model call's numbers per plan (E6, 13 Dec 2026), as private.plan_settings seeds them: the reply's ceiling, the
 * input one call may carry (instructions, context and history, estimated at characters ÷ 3), the newest messages kept
 * word for word, and the tool steps before the last step, which always answers in text.
 */
export type AiCall = { replyTokens: number; inputTokensPerMessage: number; historyMessages: number; toolSteps: number };

export const DEFAULT_AI_CALLS: Record<PlanTier, AiCall> = {
  free: { replyTokens: 1000, inputTokensPerMessage: 3000, historyMessages: 4, toolSteps: 2 },
  pro: { replyTokens: 1500, inputTokensPerMessage: 6000, historyMessages: 8, toolSteps: 3 },
  max: { replyTokens: 1800, inputTokensPerMessage: 12000, historyMessages: 12, toolSteps: 3 },
};

/** An attached paper's share of one call per plan: set apart from the session's budget, so a longer reply never makes it dearer. */
export const PAPER_TOKENS: Record<PlanTier, number> = { free: 3000, pro: 6500, max: 9000 };

/** The largest student message's estimate (2 000 characters ÷ 4), as private.ai_settings seeds it. */
export const DEFAULT_MESSAGE_TOKENS = 500;
/** The largest reply on any plan: a call made outside a plan's settings (the mock tests) stays under it. */
export const DEFAULT_REPLY_TOKENS = 1800;

/**
 * A session's context budget, derived from its message cap so it can never close a session first: every message at
 * most `message`, every reply at most the plan's `reply` (SCHEMA.md §4c). Only a safety net.
 */
export const contextBudget = (messagesPerSession: number, reply: number, message = DEFAULT_MESSAGE_TOKENS) => messagesPerSession * (message + reply);

/** The 1st of the next Europe/Warsaw calendar month, as YYYY-MM-DD: when the monthly AI budget renews. */
export function monthRenewal(now = new Date()) {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
}
