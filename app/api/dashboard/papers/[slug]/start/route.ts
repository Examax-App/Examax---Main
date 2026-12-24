import { dashboardOff, fail, notFound, readBody } from "@/lib/dashboard/data/http";

/*
 * POST { as: "simulation" | "training", examProfileId? } → QuestionsResponse: a paper started as a simulation (exam mode: the paper's
 * time, no hints, the key at hand-in) or as a training from the paper (no clock). Development only. Tasks carry public
 * content only — no answer, hints or solution.
 */
const SLUG = /^[a-z0-9-]{1,80}$/;

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (dashboardOff()) return notFound();
  // Per student, with room for a class behind one school address. The bank's own limits stay behind it.
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "papers-start", { perIp: 150, perUser: 10 });
  if (refused) return refused;
  const { slug } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return notFound();
  if (!SLUG.test(slug)) return fail({ code: "EX422", message: "Not a paper." });
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const { as, examProfileId } = (body.value ?? {}) as { as?: unknown; examProfileId?: unknown };
  if (as !== "simulation" && as !== "training") return fail({ code: "EX422", message: "as must be simulation or training." });
  // The session belongs to the active exam profile, as a practice does (questions/route.ts).
  if (examProfileId !== undefined && !(typeof examProfileId === "string" && /^[\w.:-]{1,64}$/.test(examProfileId))) return fail({ code: "EX422", message: "examProfileId is not an id." });
  const { startPaper } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => startPaper(slug, as, examProfileId));
}
