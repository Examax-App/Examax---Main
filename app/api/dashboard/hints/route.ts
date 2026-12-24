import { getQuestion } from "@/lib/dashboard/bank";
import { parseSessionTaskId, readHintRequest } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";
import type { HintResult } from "@/lib/dashboard/data/contract";

/*
 * POST HintRequest → HintResult. Development only. On examax-dev, `get_hint`
 * checks hints 1..n-1 came first, the task isn't answered and the mode allows
 * hints; the sample bank answers from the question itself, in the same order.
 */
/** The sample bank's hints given so far, per student and session task (the bank keeps this in session_tasks.hints_used). */
const sampleHints = new Map<string, number>();

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "bank:hints", { perIp: 300, perUser: 30 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const checked = readHintRequest(body.value);
  if (!checked.ok) return fail(checked.error);
  const { sessionTaskId, n } = checked.value;
  const { callerKey, who } = await import("@/lib/dashboard/data/account.server");
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if ((await bank.bankReady()) && bank.isUuid(sessionTaskId)) {
    const { getHint } = await import("@/lib/dashboard/data/devBank.server");
    return bank.answer(async (): Promise<HintResult> => ({ n, text: await getHint(sessionTaskId, n) }));
  }
  if (!bank.SAMPLES) return (await bank.bankReady()) ? fail({ code: "EX404", message: "Unknown session task." }) : bank.bankDown();
  const parsed = parseSessionTaskId(sessionTaskId);
  const question = parsed ? getQuestion(parsed.taskId) : null;
  if (!question) return fail({ code: "EX404", message: "Unknown session task." });
  // In order, as get_hint (F3): hint n only after 1..n-1, counted per student and session task in this server's memory.
  const key = `${callerKey(await who())}:${sessionTaskId}`;
  const given = sampleHints.get(key) ?? 0;
  if (n > given + 1) return fail({ code: "EX422", message: "invalid_hint" });
  if (!question.hints[n - 1]) return fail({ code: "EX404", message: "no_hint" });
  if (sampleHints.size > 10_000) sampleHints.clear();
  sampleHints.set(key, Math.max(given, n));
  const result: HintResult = { n, text: question.hints[n - 1] };
  return json(result);
}

