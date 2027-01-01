import { DataError } from "@/lib/dashboard/data/contract";
import { PLAN_LIMITS, aiTrainingsThisMonth } from "@/lib/dashboard/plans";
import { answersFor, bankSessionOf } from "@/lib/dashboard/answers";
import type { DashboardState, PlanTier, Practice, SimulationAttempt } from "@/lib/dashboard/types";

/*
 * The practice limits per plan (lib/dashboard/plans.ts: perQuiz, quizzesDaily,
 * questionsDaily), as the app sees them. The server enforces them in
 * start_session and add_session_task (20261120120000_practice_limits); this
 * file mirrors the same rules on the student's own practices, so the local
 * source and the builder behave as the server does, and turns either kind of
 * refusal into the one calm line the dashboard shows (PracticeLimit.tsx).
 *
 *   Counts        every practice started today (Europe/Warsaw) except a review
 *                 of mistakes (mode "review" started from the student's own
 *                 wrong answers, origin "review"); its questions, repeats
 *                 included. A task added to a review ("Daj inny przykład")
 *                 still counts. The mode "Powtórka" is such a review wherever
 *                 it starts. Simulation sittings are not practices.
 *   Per quiz      a whole paper as a training is exempt.
 */

export type LimitReason = "quiz_too_long" | "daily_quiz_limit" | "daily_question_limit" | "ai_training_limit";
export type PracticeRefusal = { reason: LimitReason; plan: PlanTier; /** ISO; the next Warsaw midnight for the daily limits, the next month's for the AI trainings. */ resetsAt?: string };

const WARSAW = "Europe/Warsaw";
const PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: WARSAW, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Warsaw's offset from UTC at an instant, in ms (+1 h in winter, +2 h in summer). */
function warsawOffset(at: number) {
  const part = Object.fromEntries(PARTS.formatToParts(new Date(at)).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - Math.floor(at / 1000) * 1000;
}

/** The instant of 00:00 in Warsaw on the Warsaw calendar day `dayShift` days from the one holding `now`. */
function warsawMidnight(now: Date, dayShift: number) {
  const part = Object.fromEntries(PARTS.formatToParts(now).map((p) => [p.type, Number(p.value)]));
  const guess = Date.UTC(part.year, part.month - 1, part.day + dayShift);
  // Two passes settle the offset across a DST change.
  let at = guess - warsawOffset(guess);
  at = guess - warsawOffset(at);
  return new Date(at);
}

export const warsawDayStart = (now = new Date()) => warsawMidnight(now, 0);
export const warsawNextMidnight = (now = new Date()) => warsawMidnight(now, 1);

/** A review of the student's own wrong answers: the one practice that never counts as a quiz. */
export const isMistakeReview = (practice: Pick<Practice, "mode" | "origin">) => practice.mode === "review" && practice.origin === "review";

/** Quizzes and questions on the student's own practices started in [start, end), counted as the server counts its sessions. */
function practiceBetween(state: Pick<DashboardState, "practices">, start: number, end: number) {
  let quizzes = 0;
  let questions = 0;
  for (const practice of state.practices) {
    const created = Date.parse(practice.createdAt);
    if (created < start || created >= end) continue;
    if (isMistakeReview(practice)) {
      // A review isn't a quiz; only the tasks added to it ("Daj inny przykład") count.
      questions += practice.added ?? 0;
      continue;
    }
    quizzes += 1;
    questions += practice.questionIds.length;
  }
  return { quizzes, questions };
}

/** Today's quizzes and questions (Europe/Warsaw), counted as the server counts its sessions. */
export const practiceToday = (state: Pick<DashboardState, "practices">, now = new Date()) => practiceBetween(state, warsawDayStart(now).getTime(), Infinity);

/** Today's count: the bank's own (`practice_usage`, lib/dashboard/data/practiceUsage.ts) where it is the source, else the local practices'. */
export const todayOf = (state: Pick<DashboardState, "practices">, usage: { quizzes: number; questions: number } | null | undefined, now = new Date()) =>
  usage ? { quizzes: usage.quizzes, questions: usage.questions } : practiceToday(state, now);

/**
 * Per Warsaw day, oldest first, the last `days` of them: the questions counted against the daily limit, and the sittings
 * started. From the server's own record (answers.ts), plus what was started here since that read.
 */
export function usagePerDay(state: DashboardState, days = 30, now = new Date()) {
  const set = answersFor(state);
  const unknown = (owner: Practice | SimulationAttempt) => !set?.sessions.has(bankSessionOf(owner) ?? "");
  const here = { practices: state.practices.filter(unknown) };
  const started = [
    ...[...(set?.sessions.values() ?? [])].map((session) => ({ at: Date.parse(session.startedAt), questions: session.counted, sittings: session.kind === "simulation" ? 1 : 0 })),
    ...state.simulations.filter(unknown).map((attempt) => ({ at: Date.parse(attempt.startedAt), questions: 0, sittings: 1 })),
  ];
  return Array.from({ length: days }, (_, index) => {
    const start = warsawMidnight(now, index - days + 1).getTime();
    const end = index === days - 1 ? Infinity : warsawMidnight(now, index - days + 2).getTime();
    const day = started.filter((entry) => entry.at >= start && entry.at < end);
    return { questions: practiceBetween(here, start, end).questions + day.reduce((sum, entry) => sum + entry.questions, 0), sittings: day.reduce((sum, entry) => sum + entry.sittings, 0) };
  });
}

/** This month's AI trainings: the server's count where the bank is the source (it knows every device's), else the local practices'. */
export const aiTrainingsMade = (state: Pick<DashboardState, "practices">, usage: { aiTrainings: number } | null | undefined) => (usage ? usage.aiTrainings : aiTrainingsThisMonth(state));

/**
 * Whether a start of `count` questions fits the plan today; null when it does. `mistakeReview` (exactly the
 * student's wrong answers) never counts; `wholePaper` (a paper as a training) skips the per-quiz length only;
 * `added` is one task added to an open practice, never a new quiz; `aiMade`, on a training by Korepetytor AI only, is
 * how many the month already has.
 */
export function practiceRefusal(state: Pick<DashboardState, "plan" | "practices">, start: { count: number; mistakeReview?: boolean; wholePaper?: boolean; added?: boolean; aiMade?: number }, now = new Date(), today = practiceToday(state, now)): PracticeRefusal | null {
  const limits = PLAN_LIMITS[state.plan];
  const resetsAt = warsawNextMidnight(now).toISOString();
  if (!start.added && start.mistakeReview) return null;
  if (!start.added && !start.wholePaper && start.count > limits.perQuiz) return { reason: "quiz_too_long", plan: state.plan };
  const allowance = limits.aiTrainings;
  if (start.aiMade !== undefined && allowance !== null && start.aiMade >= allowance) return { reason: "ai_training_limit", plan: state.plan };
  if (!start.added && today.quizzes + 1 > limits.quizzesDaily) return { reason: "daily_quiz_limit", plan: state.plan, resetsAt };
  if (today.questions + start.count > limits.questionsDaily) return { reason: "daily_question_limit", plan: state.plan, resetsAt };
  return null;
}

/** Whether today's limits are used up for any new quiz (the builder shows the limit line in place of its start). */
export function dailyLimitReached(state: Pick<DashboardState, "plan" | "practices">, now = new Date(), today = practiceToday(state, now)): PracticeRefusal | null {
  return practiceRefusal(state, { count: 1 }, now, today);
}

/** A server refusal (`DataError`) as a limit, or null when it is something else. */
export function refusalFromError(error: unknown, plan: PlanTier): PracticeRefusal | null {
  if (!(error instanceof DataError)) return null;
  const reason = (["quiz_too_long", "daily_quiz_limit", "daily_question_limit", "ai_training_limit"] as const).find((candidate) => error.message === candidate || error.message.endsWith(` ${candidate}`));
  if (!reason) return null;
  return { reason, plan, ...(reason === "quiz_too_long" ? {} : reason === "ai_training_limit" ? { resetsAt: error.resetsAt } : { resetsAt: error.resetsAt ?? warsawNextMidnight().toISOString() }) };
}

const CLOCK = new Intl.DateTimeFormat("pl-PL", { timeZone: WARSAW, hour: "2-digit", minute: "2-digit" });

/** When today's limits come back, as the clock says it in Warsaw: "00:00". */
export const resetTime = (now = new Date()) => CLOCK.format(warsawNextMidnight(now));

/** The line itself (L3, 9 Dec 2026): "Dzisiejszy limit zadań wykorzystany. Odnowi się o 00:00.", the same for treningów, or "W planie Pro trening ma do 40 zadań." */
export function limitText(refusal: PracticeRefusal) {
  if (refusal.reason === "quiz_too_long") return `W planie ${PLAN_LIMITS[refusal.plan].name} trening ma do ${PLAN_LIMITS[refusal.plan].perQuiz} zadań.`;
  // The tutor's own words for it (tutor.ts `createPractice`).
  if (refusal.reason === "ai_training_limit") {
    const allowance = PLAN_LIMITS[refusal.plan].aiTrainings;
    return `${allowance ? `W tym miesiącu to już ${allowance} quizów ode mnie — kolejne ułożę od 1. dnia następnego miesiąca.` : "Treningi układane przez Korepetytora AI są w planie Pro."} Trening możesz ułożyć sam w „Nowy trening”.`;
  }
  const what = refusal.reason === "daily_quiz_limit" ? "treningów" : "zadań";
  return `Dzisiejszy limit ${what} wykorzystany. Odnowi się o ${CLOCK.format(new Date(refusal.resetsAt ?? warsawNextMidnight()))}.`;
}
