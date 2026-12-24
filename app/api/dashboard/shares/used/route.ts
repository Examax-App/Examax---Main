import { dashboardOff, fail, notFound, readBody } from "@/lib/dashboard/data/http";

/* POST { code } → { used }: the student copied or downloaded their code, so it keeps these settings for good. Development only until BE2. */
export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const { admit, studentDb } = await import("@/lib/dashboard/data/account.server");
  const refused = await admit(request, "shares:used", { perIp: 300, perUser: 60 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const { isShareCode, markShareUsed } = await import("@/lib/dashboard/data/shares.server");
  const code = (body.value as { code?: unknown } | null)?.code;
  if (!isShareCode(code)) return fail({ code: "EX422", message: "invalid_code" });
  const { answer } = await import("@/lib/dashboard/data/devBankRoute.server");
  const { userId } = await studentDb();
  return answer(async () => ({ used: (await markShareUsed(userId, code)) === true }));
}
