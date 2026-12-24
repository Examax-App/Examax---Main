import { dashboardOff, fail, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET ?subject= → ReviewMistakeDTO[] | null: the student's verified mistakes (`review_mistakes` as the dev test
 * student; brief L, 9 Dec 2026), newest first, at most 60: the task ids "Powtórz błędy" reviews, and whether the
 * limit line offers it. Ids and subjects only, never content. Development only; without the dev test student, null,
 * and the dashboard reads the local answers as before.
 */
const SUBJECTS = new Set(["math", "polish", "english"]);

export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "practice:mistakes", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  const subject = new URL(request.url).searchParams.get("subject");
  if (subject !== null && !SUBJECTS.has(subject)) return fail({ code: "EX422", message: "unknown_subject" });
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return json(null);
  const { reviewMistakes } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => reviewMistakes(subject ?? undefined));
}
