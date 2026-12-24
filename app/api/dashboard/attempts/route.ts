import { getQuestion } from "@/lib/dashboard/bank";
import { attemptResultOf, parseSessionTaskId, readAttemptRequest } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";

/*
 * POST AttemptRequest → AttemptResult. Development only. A session task of
 * examax-dev (a uuid) goes to `submit_attempt` as the dev test student: it
 * reads the session's own mode, inserts the attempt first and only then reads
 * the key. A sample-bank session task is graded here, as learning mode.
 */
export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  // Per student, with room for a class behind one school address. The bank's own limits stay behind it.
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "attempts", { perIp: 900, perUser: 120 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const checked = readAttemptRequest(body.value);
  if (!checked.ok) return fail(checked.error);
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if ((await bank.bankReady()) && bank.isUuid(checked.value.sessionTaskId)) {
    const { submitAttempt } = await import("@/lib/dashboard/data/devBank.server");
    return bank.answer(() => submitAttempt(checked.value));
  }
  if (!bank.SAMPLES) return (await bank.bankReady()) ? fail({ code: "EX404", message: "Unknown session task." }) : bank.bankDown();
  const parsed = parseSessionTaskId(checked.value.sessionTaskId);
  const question = parsed ? getQuestion(parsed.taskId) : null;
  if (!question) return fail({ code: "EX404", message: "Unknown session task." });
  return json(attemptResultOf(question, checked.value.answerRaw, "learning"));
}

