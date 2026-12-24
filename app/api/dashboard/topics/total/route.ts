import { bankExams, readTopicTotalQuery, sampleTaskKinds, sampleTaskTotal } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET ?subject=&exam=&level=&topics=k1,k2&difficulty=&types=&papers=&years=&new=1 → { total }: the tasks a practice on these topics (none: the whole subject)
 * can draw from, each counted once (topic_task_total as the dev test student), for the builder's "Dostępne: N".
 * `&by=kind` → { kinds: { choice, text, numeric, open } }: the same count per kind (topic_task_kinds), for the builder's
 * "Zadania" chips. Development only; without the dev test student, the sample bank's.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "topics:total", { perIp: 600, perUser: 120 });
  if (refused) return refused;
  const checked = readTopicTotalQuery(new URL(request.url).searchParams);
  if (!checked.ok) return fail(checked.error);
  const { subject, exam, level, topicKeys, difficulty, ...picks } = checked.value;
  const byKind = new URL(request.url).searchParams.get("by") === "kind";
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady()) && !bank.SAMPLES) return bank.bankDown();
  if (!(await bank.bankReady())) return json(byKind ? { kinds: sampleTaskKinds(subject, topicKeys) } : { total: sampleTaskTotal(subject, topicKeys) });
  const { taskTotal, taskKinds } = await import("@/lib/dashboard/data/devBank.server");
  if (byKind) return bank.answer(async () => ({ kinds: await taskKinds(bankExams(exam, level), subject, topicKeys, difficulty, picks) }));
  return bank.answer(async () => ({ total: await taskTotal(bankExams(exam, level), subject, topicKeys, difficulty, picks) }));
}
