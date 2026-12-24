import { dashboardOff, fail, notFound } from "@/lib/dashboard/data/http";

/*
 * GET ?task=<session task id> → [TaskDTO]: one task of a practice, delivered (and counted) the first time it is
 * fetched (`get_session_task` as the dev test student; brief L, 9 Dec 2026). The student's own session only, never
 * a key or a transcript; files as dev-route URLs. A whole session is never read here: a practice fetches the task
 * the student reaches, and a sitting takes its sheet with the start. Development only, examax-dev sessions only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "sessions:tasks", { perIp: 900, perUser: 60 });
  if (refused) return refused;
  const { id } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return notFound();
  if (!bank.isUuid(id)) return fail({ code: "EX422", message: "Not a session id." });
  const task = new URL(request.url).searchParams.get("task");
  if (!task || !bank.isUuid(task)) return fail({ code: "EX422", message: "task must be a session task id." });
  const { sessionTask } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(async () => [await sessionTask(id, task)]);
}
