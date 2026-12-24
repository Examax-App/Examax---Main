import { pickForRequest, readQuestionsRequest, sessionTaskIdOf, taskOf } from "@/lib/dashboard/data/map";
import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";
import type { QuestionsResponse } from "@/lib/dashboard/data/contract";

/*
 * POST QuestionsRequest → QuestionsResponse. Development only. With the dev
 * test student set up it calls `start_session` on examax-dev as that student
 * and returns the session's tasks (`get_session_tasks`, signed file URLs);
 * otherwise it proves the wire format from the sample bank. Tasks carry
 * public content only — no answer, hints or solution.
 */
export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  // Per student, with room for a class behind one school address. The bank's own limits stay behind it.
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "questions", { perIp: 300, perUser: 30 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const checked = readQuestionsRequest(body.value);
  if (!checked.ok) return fail(checked.error);
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (await bank.bankReady()) {
    const { startSession } = await import("@/lib/dashboard/data/devBank.server");
    return bank.answer(async () => startSession(bank.sessionFilters(checked.value.skipMissing ? await bank.published(checked.value) : checked.value)));
  }
  if (!bank.SAMPLES) return bank.bankDown();
  const sessionId = crypto.randomUUID();
  const response: QuestionsResponse = { sessionId, tasks: pickForRequest(checked.value).map((question, index) => taskOf(question, sessionTaskIdOf(sessionId, question.id), index + 1)) };
  return json(response);
}

