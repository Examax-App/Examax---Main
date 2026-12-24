import { gateway } from "ai";

/*
 * POST /api/dev/ai-health — the dev panel's "AI" check (round 2026-11-21, C9).
 * Development only (route.dev.ts, absent from production builds), same origin.
 * It spends no tokens: it asks the AI Gateway for the account's credits
 * (gateway.getCredits(), which generates nothing). It says whether
 * AI_GATEWAY_API_KEY is set (never its value), the one model every plan uses
 * (aiModelId(), lib/ai/gateway.server.ts: AI_MODEL is read only there), and the
 * balance when the gateway returns it. The credits can be fine while every chat is refused (a model or zero retention
 * the account's credit doesn't cover), so it also gives the last real call's outcome since the server started (AI1).
 */

export type AiHealth =
  | { status: "ok"; model: string; balance: string | null; last: { ok: true } | { ok: false; status: number | null; reason: string } | null }
  | { status: "no_key"; keySet: boolean; modelSet: boolean }
  | { status: "rejected"; model: string | null }
  | { status: "unreachable"; model: string | null };

const HEADERS = { "cache-control": "no-store" };

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });

  const keySet = !!process.env.AI_GATEWAY_API_KEY;
  // The default model counts as set: only a thinking variant (refused) leaves none.
  const { aiModelId } = await import("@/lib/ai/gateway.server");
  const model = aiModelId();
  if (!keySet || !model) return Response.json({ status: "no_key", keySet, modelSet: !!model } satisfies AiHealth, { headers: HEADERS });

  try {
    const credits = await gateway.getCredits();
    const { lastAiCall } = await import("@/lib/ai/failure.server");
    return Response.json({ status: "ok", model, balance: credits.balance ?? null, last: lastAiCall() } satisfies AiHealth, { headers: HEADERS });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    const name = error instanceof Error ? error.name : "";
    const rejected = status === 401 || status === 403 || /Authentication/i.test(name);
    return Response.json({ status: rejected ? "rejected" : "unreachable", model } satisfies AiHealth, { headers: HEADERS });
  }
}
