import { z } from "zod";
import { clientIp, devOnly, fail, json, notFound, readBody, sameOrigin } from "@/lib/dashboard/data/http";
import { take } from "@/lib/rateLimit";

/*
 * POST { id } — after an account is deleted (Settings › Bezpieczeństwo › Usuń konto, lib/auth's deleteAccount), its
 * examax-dev copy goes too: the user (every row of theirs cascades) and the photo folder. Deleting the account also
 * ended the session, so the id comes from the page, and it is checked instead of trusted: only an examax-dev user made
 * for a Main account (user_metadata.main_account) whose Main account no longer exists is removed. Anything else is a
 * quiet 204 that changes nothing. Same-origin, rate limited. Development only.
 */
const input = z.object({ id: z.string().uuid() }).strict();

export async function POST(request: Request) {
  if (devOnly()) return notFound();
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  if (!take([{ key: `account:forget:${clientIp(request)}`, max: 5, windowMs: 60_000 }]).ok) return fail({ code: "EX429", message: "rate_limited" });
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const parsed = input.safeParse(body.value);
  if (!parsed.success) return fail({ code: "EX422", message: "invalid_id" });
  const { id } = parsed.data;
  const done = new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  try {
    const { forgetDevCopy } = await import("@/lib/dashboard/data/forget.server");
    return (await forgetDevCopy(id)) ? done : json({ code: "EX500", message: "forget_failed" }, 500);
  } catch {
    return json({ code: "EX500", message: "forget_failed" }, 500);
  }
}
