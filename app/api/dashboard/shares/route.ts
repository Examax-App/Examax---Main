import { dashboardOff, fail, notFound, readBody } from "@/lib/dashboard/data/http";

/*
 * POST { t, code? } → { code }: the short link for the builder's settings (`t`, as an older share link carries them).
 * `code` is the one this builder already has: it follows the form until someone uses it, then a new one is made.
 * Development only until BE2.
 */
export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const { admit, studentDb } = await import("@/lib/dashboard/data/account.server");
  const refused = await admit(request, "shares:save", { perIp: 300, perUser: 60 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const { t, code } = (body.value ?? {}) as { t?: unknown; code?: unknown };
  const { isShareCode, saveShare } = await import("@/lib/dashboard/data/shares.server");
  if (typeof t !== "string" || (code !== undefined && !isShareCode(code))) return fail({ code: "EX422", message: "invalid_share" });
  const { answer } = await import("@/lib/dashboard/data/devBankRoute.server");
  const { userId } = await studentDb();
  let invalid = false;
  const response = await answer(async () => {
    const saved = await saveShare(userId, t, code ?? null);
    invalid = !saved;
    return { code: saved };
  });
  return invalid && response.ok ? fail({ code: "EX422", message: "invalid_settings" }) : response;
}
