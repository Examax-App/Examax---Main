import { getQuestion } from "@/lib/dashboard/bank";
import type { DashboardState } from "@/lib/dashboard/types";

/* On its own, beside engine.ts (re-exported there), so a test can load it without the UI modules engine.ts reaches. */

/**
 * The topic each of a diagnostic's tasks was picked for (POL 14), by task id. The server walks the roadmap in order and takes
 * one task per topic, skipping a topic only when no task has it (private.pick_diagnostic), so a task's topic is the
 * first one after the previous task's that the task is tagged with. Empty for a quiz without its order (older ones).
 * In English the label is the task's first tag instead (the order still advances by the pick).
 */
export function pickTopics(practice: Pick<DashboardState["practices"][number], "pickOrder" | "questionIds">): Record<string, string> {
  const order = practice.pickOrder ?? [];
  const picked: Record<string, string> = {};
  let from = 0;
  for (const questionId of practice.questionIds) {
    const question = getQuestion(questionId);
    const tags = question ? (question.topicIds ?? [question.topicId]) : [];
    const at = order.findIndex((topicId, index) => index >= from && tags.includes(topicId));
    if (at < 0) continue;
    // English names (and moves) the task's first tag, the skill the student got wrong: a reading task never takes a
    // grammar topic it only carries as a second tag (director, 15 Dec). Maths and Polish keep the pick topic.
    picked[questionId] = question?.subject === "english" ? tags[0] : order[at];
    from = at + 1;
  }
  return picked;
}
