import { dashboardOff, fail, notFound } from "@/lib/dashboard/data/http";
import type { SessionSolutions } from "@/lib/dashboard/data/me";

/*
 * GET → SessionSolutions: one session's solutions (`session_solutions`), read when its report or review opens
 * (lib/dashboard/solutions.ts). Only tasks delivered and revealed, or in a session that is over; anyone else's
 * session answers 404. Development only, examax-dev sessions only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "bank:solutions", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  const { id } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return notFound();
  if (!bank.isUuid(id)) return fail({ code: "EX422", message: "Not a session id." });
  const { sessionSolutions } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(async (): Promise<SessionSolutions> => ({ solutions: await sessionSolutions(id) }));
}
