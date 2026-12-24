import { courseReason, stepRef, type Course } from "@/lib/ai/course";
import { inProfile } from "@/lib/dashboard/engine";
import type { MeCourse } from "@/lib/dashboard/data/me";
import { isMistakeReview } from "@/lib/dashboard/limits";
import type { Chat, ChatMessage, DashboardState, Practice } from "@/lib/dashboard/types";

/*
 * Where a student is in a course (AI-TEACH item 3), read from what is already kept: a step's explanation is in its
 * conversation, and its tasks are a training that names the course. Nothing is stored for the course itself.
 */

/**
 * A step in its conversation: `opened` by the student's "Krok 2: …", `reply` once its explanation is whole. Opened with no whole reply, it was stopped or broke off and can be written again.
 */
export function stepReply(chat: Chat, serverId: string | undefined, n: number): { opened: boolean; reply: ChatMessage | null } {
  const own = serverId ? chat.messages.filter((message) => isStep(message, stepRef(serverId, n))) : [];
  return { opened: own.length > 0, reply: own.find((message) => isWhole(message, stepRef(serverId!, n))) ?? null };
}

export const isStep = (message: ChatMessage, ref: string) => !!message.attachments?.some((attachment) => attachment.kind === "step" && attachment.ref === ref);
/** A step's explanation, written to its end. */
export const isWhole = (message: ChatMessage, ref: string) => message.role === "assistant" && !!message.attachments?.some((attachment) => attachment.kind === "step" && attachment.ref === ref && !attachment.cut);

/** The course's step an explanation belongs to: the message before it opened one. */
export function stepOf(chat: Chat, message: ChatMessage): { course: Course; at: string; n: number; serverId: string; whole: boolean } | null {
  const asked = chat.messages[chat.messages.indexOf(message) - 1];
  const ref = asked?.role !== "user" ? undefined : asked.attachments?.find((attachment) => attachment.kind === "step")?.ref;
  if (!ref) return null;
  const [serverId, n] = ref.split(":");
  const source = chat.messages.find((candidate) => candidate.serverId === serverId);
  const action = source?.actions?.find((request) => request.action.type === "course")?.action;
  return source && action?.type === "course" && action.course.steps[Number(n)] ? { course: action.course, at: source.at, n: Number(n), serverId, whole: isWhole(message, ref) } : null;
}

/**
 * The trainings that are this step's, newest first: started from the course, after it was made, with at least one of its
 * tasks. The same tasks met in an ordinary training don't count: a step is its explanation with its own set.
 */
function ownPractices(practices: Practice[], course: Course, at: string, n: number) {
  const ids = new Set(course.steps[n].tasks);
  const reason = courseReason(course);
  return practices.filter((practice) => practice.reason === reason && Date.parse(practice.createdAt) >= Date.parse(at) - 60_000 && practice.questionIds.some((id) => ids.has(id)));
}

export type StepState = {
  /**
   * The training whose score the step shows: the finished one with the most of its tasks, so a "Dokończ" with the few
   * left never replaces the whole step's score; the newest of equals. None finished: the one still open.
   */
  practice: Practice | null;
  /** Finished, and every task of it answered correctly: then, or since (a review of its mistakes). Only this is a tick. */
  understood: boolean;
  /** Its tasks answered wrong and not corrected since: what "Powtórz błędy" reviews. */
  wrong: string[];
  /** Its tasks never answered, the training having ended early: what "Dokończ" starts, once there are no mistakes left. */
  left: string[];
  /** The way on already begun: a review of its mistakes, or a training with the tasks left. */
  next: Practice | null;
};

/**
 * Whether a step is understood (AI-REAL item 9). A correct answer counts wherever it was given since the step's own
 * training, because the server takes a task back into a review only while its latest answer is wrong. An answer waiting
 * for its marking is neither.
 */
export function stepState({ practices, simulations }: Pick<DashboardState, "practices" | "simulations">, course: Course, at: string, n: number): StepState {
  const own = ownPractices(practices, course, at, n);
  const finished = own.filter((practice) => practice.status === "completed");
  if (!finished.length) return { practice: own[0] ?? null, understood: false, wrong: [], left: [], next: null };
  const step = new Set(course.steps[n].tasks);
  const held = (practice: Practice) => practice.questionIds.filter((id) => step.has(id)).length;
  const practice = finished.reduce((most, other) => (held(other) > held(most) ? other : most));
  const ids = [...new Set(finished.flatMap((other) => other.questionIds))].filter((id) => step.has(id));
  const since = Math.min(...finished.map((other) => Date.parse(other.createdAt)));
  const later = practices.filter((other) => other.profileId === practice.profileId && Date.parse(other.createdAt) >= since);
  const sheets = [...later, ...simulations.filter((attempt) => attempt.profileId === practice.profileId && attempt.status !== "in_progress" && Date.parse(attempt.startedAt) >= since)];
  const answers = (id: string) => sheets.map((sheet) => sheet.answers[id]).filter((answer) => !!answer);
  const open = ids.filter((id) => !answers(id).some((answer) => answer.correct && !answer.pending));
  const wrong = open.filter((id) => answers(id).some((answer) => !answer.pending));
  const left = open.filter((id) => !answers(id).length);
  const begun = (candidates: Practice[], tasks: string[]) => candidates.find((other) => other.status === "in_progress" && other.questionIds.every((id) => step.has(id)) && other.questionIds.some((id) => tasks.includes(id))) ?? null;
  const next = wrong.length ? begun(later.filter(isMistakeReview), wrong) : begun(own, left);
  return { practice, understood: !open.length, wrong, left, next };
}

/** `done`: how many of its steps are understood. */
export type CourseRow = { id: string; chat: Chat; course: Course; at: string; done: number };

/** The profile's courses for Materiały: from the conversations read here, and from the server for those not opened yet. */
export function coursesOf(state: DashboardState, profileId: string, server: MeCourse[]): CourseRow[] {
  const rows: CourseRow[] = [];
  const known = new Set<string>();
  const add = (id: string, chat: Chat, course: Course, at: string) => rows.push({ id, chat, course, at, done: course.steps.filter((_, n) => stepState(state, course, at, n).understood).length });
  for (const chat of state.chats) {
    if (!inProfile(chat, profileId)) continue;
    for (const message of chat.messages) {
      for (const { id, action, state: answer } of message.actions ?? []) {
        if (action.type !== "course" || answer !== "done") continue;
        known.add(message.serverId ?? message.id);
        add(`${message.id}:${id}`, chat, action.course, message.at);
      }
    }
  }
  for (const { chatId, messageId, at, course } of server) {
    const chat = state.chats.find((candidate) => candidate.remoteId === chatId);
    if (chat && !known.has(messageId) && inProfile(chat, profileId)) add(messageId, chat, course, at);
  }
  return rows;
}
