import { answersFor } from "@/lib/dashboard/answers";
import { getQuestion } from "@/lib/dashboard/bank";
import { answerLog } from "@/lib/dashboard/engine";
import type { ReviewMistakeDTO } from "@/lib/dashboard/data/contract";
import type { DashboardState, PracticeConfig } from "@/lib/dashboard/types";

/** Said where a "Powtórka" has nothing to hold. */
export const NO_MISTAKES = "Nie masz tu jeszcze błędów do powtórki.";

/**
 * The mistakes a "Powtórka" holds (1 Jan 2027): the student's own in its subject, newest first, and with topics chosen
 * only those on one of them. `rows` are the server's verified mistakes (`review_mistakes`), which name no topic: that
 * comes from the student's own answers, or from a task this browser holds. One whose topic isn't known is left out.
 * `rows` null (no bank behind the dashboard): this browser's answers, the latest to each task.
 * Undefined while the topics can't be told yet: the student's answers haven't been read.
 */
export function mistakesOf(state: DashboardState, rows: ReviewMistakeDTO[] | null, { subject, topicIds }: Pick<PracticeConfig, "subject" | "topicIds">): string[] | undefined {
  let ids: string[];
  if (rows) ids = rows.filter((row) => row.subject === subject).map((row) => row.taskId);
  else {
    const wrong = new Set<string>();
    for (const record of answerLog(state)) {
      wrong.delete(record.questionId);
      if (!record.correct && record.subject === subject) wrong.add(record.questionId);
    }
    ids = [...wrong].reverse();
  }
  if (!topicIds.length) return ids;
  const read = answersFor(state);
  const own = new Map(read?.answers.map((answer) => [answer.questionId, answer.topicIds]));
  const topicsOf = (id: string) => {
    const question = own.has(id) ? null : getQuestion(id);
    return own.get(id) ?? question?.topicIds ?? (question ? [question.topicId] : undefined);
  };
  if (rows && !read && ids.some((id) => !topicsOf(id))) return undefined;
  return ids.filter((id) => topicsOf(id)?.some((topic) => topicIds.includes(topic)));
}
