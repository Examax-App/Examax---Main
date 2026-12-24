import { bankExams, readTopicTotalQuery, sampleTopicCounts } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET ?subject=&exam=&level=&difficulty= → TopicCountDTO[]: published CKE tasks per topic (topic_task_counts as the dev test student),
 * for the builder's "Brak zadań". Development only; without the dev test student, the sample bank's counts.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "topics:counts", { perIp: 600, perUser: 120 });
  if (refused) return refused;
  const checked = readTopicTotalQuery(new URL(request.url).searchParams);
  if (!checked.ok) return fail(checked.error);
  const { subject, exam, level, difficulty } = checked.value;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return bank.SAMPLES ? json(sampleTopicCounts(subject)) : bank.bankDown();
  const { topicCounts } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => topicCounts(bankExams(exam, level), subject, difficulty));
}
