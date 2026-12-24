import { headers } from "next/headers";
import { clientIp, devOnly, fail, notFound, sameOrigin } from "@/lib/dashboard/data/http";
import { take } from "@/lib/rateLimit";
import { warsawDay } from "@/lib/ai/context.server";
import { tutorContext } from "@/lib/ai/store.server";

/*
 * POST /api/dev/ai-limits — the dev panel's "Wyzeruj limity AI" (LIMIT, 19 Dec 2026; development and localhost only,
 * absent from the production build as a .dev.ts route). For the signed-in student on examax-dev, whose id comes from
 * the session and never from the request: today's AI sessions to 0, and the remembered permissions and the history's
 * choice back to "Pytaj". Conversations, memory, the month's tokens, practice and the plan stay. 204.
 */
export async function POST(request: Request) {
  if (devOnly()) return notFound();
  const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "localhost" && host !== "127.0.0.1") return notFound();
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  if (!take([{ key: `dev:ai-limits:${clientIp(request)}`, max: 20, windowMs: 60_000 }]).ok) return fail({ code: "EX429", message: "rate_limited" });
  try {
    const ctx = await tutorContext();
    const [day, choices] = await Promise.all([
      ctx.service.from("ai_usage_daily").update({ sessions_used: 0 }).eq("user_id", ctx.userId).eq("day", warsawDay()),
      ctx.student.from("user_settings").update({ ai_permissions: {}, ai_history_access: "ask" } as never).eq("user_id", ctx.userId),
    ]);
    if (day.error || choices.error) return new Response(null, { status: 500, headers: { "cache-control": "no-store" } });
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  } catch {
    return fail({ code: "EX401", message: "not_signed_in" });
  }
}
