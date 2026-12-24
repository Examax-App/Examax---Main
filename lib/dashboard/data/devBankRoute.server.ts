import "server-only";

import { BankError } from "@/lib/dashboard/data/devBank.server";
import { fail, json } from "@/lib/dashboard/data/http";
import { bankReady, NoAccount, serviceDb } from "@/lib/dashboard/data/account.server";
import type { QuestionsRequest } from "@/lib/dashboard/data/contract";
import { bankExams } from "@/lib/dashboard/data/map";
import { errorLabel } from "@/lib/errorLabel";

/*
 * The bank routes' shared edges (lib/dashboard/data/devBank.server.ts does the work): whether there is a bank, the
 * request's filters as start_session takes them, and its errors as ApiErrors.
 */

export { bankReady };

/**
 * Whether a route may answer from the sample bank: only under `next dev`, while examax-dev isn't set up. In production
 * no bank is an error the student can retry, never invented tasks (BE2).
 */
export const SAMPLES = process.env.NODE_ENV !== "production";
export const bankDown = () => json({ code: "EX503", message: "bank_unavailable" }, 503);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

/** QuestionsRequest → start_session's mode and filters: the exam's codes, the topics, the level ("advanced" is the sample bank's own, CKE's hardest is "hard"). */
export function sessionFilters(request: QuestionsRequest) {
  const exams = bankExams(request.exam, request.level);
  const difficulty = request.difficulty === "advanced" ? "hard" : (request.difficulty ?? "mixed");
  const filters: Record<string, unknown> = { exams, difficulty, count: request.count };
  if (request.topicKeys.length) filters.topic_keys = request.topicKeys.slice(0, 50);
  if (request.diagnostic) filters.diagnostic = true;
  if (request.kinds?.length) filters.types = request.kinds;
  // The builder's settings (20261223200000_builder_filters); a session keeps them, so another device shows the same.
  if (request.papers?.length) filters.papers = request.papers;
  if (request.years?.length) filters.years = request.years;
  if (request.split) Object.assign(filters, { shares: request.split.shares, split_order: request.split.order });
  if (request.order) filters.order = request.order;
  if (request.onlyNew) filters.solved = "new_only";
  if (request.settings) filters.settings = request.settings;
  // Read by start_session and not kept with the session (20261223150000_be1_gaps).
  if (request.ai) filters.ai = true;
  if (request.startId) filters.start_id = request.startId;
  const exclude = (request.excludeIds ?? []).filter(isUuid);
  if (exclude.length) filters.exclude_ids = exclude;
  // Exactly these tasks (a review, a practice run again): start_session takes them in place of a pick.
  const taskIds = (request.taskIds ?? []).filter(isUuid);
  // A practice can't be a simulation sitting; "exam" outside a paper is a timed test. Review mode is only a
  // review of verified mistakes, given as task ids (20261120120000_practice_limits); a "Powtórka" by topics
  // (the builder's mode, without ids) is a practice like any other, so it goes in as learning and counts.
  const mode = request.mode === "exam" ? "test" : request.mode === "review" && !taskIds.length ? "learning" : request.mode;
  return { mode, subject: request.subject, filters, ...(taskIds.length ? { taskIds } : {}), ...(request.examProfileId ? { examProfileId: request.examProfileId } : {}) };
}

/** The request with only the tasks still published (a course's step saved a while ago); EX404 no_tasks when none is. */
export async function published(request: QuestionsRequest): Promise<QuestionsRequest> {
  const { stillPublished } = await import("@/lib/ai/course.server");
  const taskIds = await stillPublished((await serviceDb()) as unknown as Parameters<typeof stillPublished>[0], (request.taskIds ?? []).filter(isUuid));
  if (!taskIds.length) throw new BankError({ code: "EX404", message: "no_tasks" });
  return { ...request, taskIds, count: taskIds.length };
}

/** Runs a bank call: its result as JSON, a bank refusal as its ApiError, anything else as a 502 without details. */
export async function answer(run: () => Promise<unknown>) {
  try {
    return json(await run());
  } catch (error) {
    if (error instanceof BankError && error.error) return fail(error.error);
    if (error instanceof NoAccount) return json({}, 404);
    console.error("[bank]", errorLabel(error));
    return json({ code: "NETWORK", message: "The bank did not answer." }, 502);
  }
}
