import { dashboardOff, fail, notFound, readBody } from "@/lib/dashboard/data/http";
import type { TaskDTO } from "@/lib/dashboard/data/contract";

/*
 * POST { sessionTaskId } → { task: TaskDTO | null }: "Daj inny przykład" on a bank session
 * (`add_session_task` as the dev test student): a canonical CKE task on the same concept, then the same topic,
 * put right after the given one; null when the bank has none left. Public content only, never a key.
 * Development only, examax-dev sessions only.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "bank:similar", { perIp: 200, perUser: 20 });
  if (refused) return refused;
  const { id } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return notFound();
  if (!bank.isUuid(id)) return fail({ code: "EX422", message: "Not a session id." });
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const sessionTaskId = (body.value as { sessionTaskId?: unknown } | null)?.sessionTaskId;
  if (typeof sessionTaskId !== "string" || !bank.isUuid(sessionTaskId)) return fail({ code: "EX422", message: "sessionTaskId must be a session task id." });
  const { addSimilarTask } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(async (): Promise<{ task: TaskDTO | null }> => ({ task: await addSimilarTask(id, sessionTaskId) }));
}
