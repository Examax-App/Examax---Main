import type { PlanTier, RoutineType } from "@/lib/dashboard/types";

/*
 * What each plan allows inside the dashboard. The figures follow
 * lib/pricing.ts where it states one (3 study sessions a day on Free, one
 * trial simulation on Free, four a month on Pro, unlimited on Max) and
 * fullPlatform.md §28 for the rest (routines).
 *
 * Practice limits (the user, 2026-11-20, enforced on the server by
 * start_session and add_session_task, 20261120120000_practice_limits):
 * questions per quiz, quizzes a day and questions a day, Free 20/15/100,
 * Pro 40/30/300, Max 60/50/600. The day is Europe/Warsaw. A review of
 * verified mistakes and simulations don't count; a whole paper as a
 * training skips only the per-quiz length.
 *
 * Korepetytor AI's numbers (study sessions a day, messages a session, the monthly token budget) are not here: they live
 * on the server in one place, private.plan_settings (docs/database/SCHEMA.md §4c, the user's numbers of 29 Nov), and
 * reach the app with the /me snapshot (`state.ai`; engine `aiPlan`), lib/ai/planDefaults.ts only standing in for a
 * failed read. A session is one conversation, opened by the student's first message.
 */

export type PlanLimits = {
  name: string;
  /** Simulations: a total on Free (the trial), per month on Pro, null = unlimited. */
  simulations: number | null;
  simulationsPer: "total" | "month";
  /** Every sitting side by side ("Historia symulacji", lib/pricing.ts): on every plan. */
  simulationHistory: boolean;
  routines: number;
  /** The student's own tutors beside Korepetytor AI (create_tutor_agent, private.ai_limits `tutor_agents`). */
  tutors: number;
  /** The readiness estimate (lib/pricing.ts, "Wskaźnik gotowości"). */
  readiness: boolean;
  /** Mistake analysis and per-concept breakdowns ("Analiza błędów"). */
  deepAnalytics: boolean;
  /** Quizzes Korepetytor AI builds a month ("Quizy od Korepetytora AI": Pro 20 a month, lib/pricing.ts): 0 = not on the plan, null = unlimited. */
  aiTrainings: number | null;
  /** "Pamięć Twoich błędów i postępów" (Max). */
  memory: boolean;
  /** The routine kinds the plan runs: reviews and reminders on Pro, the daily plan on Max (routines are off, so neither is promised on the pricing page). */
  routineTypes: RoutineType[];
  /** Questions in one quiz (start_session `quiz_too_long`); a whole paper as a training is exempt. */
  perQuiz: number;
  /** Quizzes started a day, Europe/Warsaw (`daily_quiz_limit`). */
  quizzesDaily: number;
  /** Questions served a day, Europe/Warsaw (`daily_question_limit`): the real cap. */
  questionsDaily: number;
};

/** The most questions one practice can ever hold (start_session's 60-id ceiling); each plan's `perQuiz` is at or under it. */
export const PRACTICE_MAX = 60;

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: { name: "Free", simulations: 1, simulationsPer: "total", simulationHistory: true, routines: 0, tutors: 1, readiness: false, deepAnalytics: false, aiTrainings: 0, memory: false, routineTypes: [], perQuiz: 20, quizzesDaily: 15, questionsDaily: 100 },
  pro: { name: "Pro", simulations: 4, simulationsPer: "month", simulationHistory: true, routines: 3, tutors: 5, readiness: true, deepAnalytics: true, aiTrainings: 20, memory: false, routineTypes: ["review", "reminder"], perQuiz: 40, quizzesDaily: 30, questionsDaily: 300 },
  max: { name: "Max", simulations: null, simulationsPer: "month", simulationHistory: true, routines: 10, tutors: 20, readiness: true, deepAnalytics: true, aiTrainings: null, memory: true, routineTypes: ["study", "review", "reminder"], perQuiz: 60, quizzesDaily: 50, questionsDaily: 600 },
};

/** Whether a plan is below the one a feature needs. */
export const lacks = (plan: PlanTier, needs: "pro" | "max") => plan === "free" || (needs === "max" && plan === "pro");

/** The lengths a training is offered in, everywhere one is picked (LEN, 19 Dec 2026); each plan takes those up to its `perQuiz`. */
export const TRAINING_LENGTHS = [5, 10, 15, 20, 30, 40, 60];

/** The plan a length needs above the student's own; null when theirs allows it. */
export function planForLength(length: number, plan: PlanTier): "pro" | "max" | null {
  if (length <= PLAN_LIMITS[plan].perQuiz) return null;
  return length <= PLAN_LIMITS.pro.perQuiz ? "pro" : "max";
}

/** The next plan up, for "Ulepsz" previews; Max has none. */
export function nextPlan(plan: PlanTier): PlanTier | null {
  return plan === "free" ? "pro" : plan === "pro" ? "max" : null;
}

/** Quizzes Korepetytor AI built this calendar month, in every exam profile, as the server counts them — what "aiTrainings" counts. */
export function aiTrainingsThisMonth(state: { practices: Array<{ origin: string; createdAt: string }> }, now = new Date()) {
  return state.practices.filter((practice) => {
    const made = new Date(practice.createdAt);
    return practice.origin === "ai" && made.getFullYear() === now.getFullYear() && made.getMonth() === now.getMonth();
  }).length;
}
