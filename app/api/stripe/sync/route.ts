import { settleChangeOf, syncFromStripe } from "@/lib/billing/sync.server";
import { logStripeError } from "@/lib/stripe/client";
import { billingOpen, clientIp, currentUser, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/sync — PAY4 (16 Dec 2026): stores the signed-in user's subscriptions as Stripe has them now
 * (lib/billing/sync.server.ts), so a portal change or a missed webhook never leaves them on the wrong plan.
 * Body { reason: "return" | "session" }: back from the portal or Checkout (the customer is looked up again) or
 * the browser session's first visit (looked up only when none is stored, so a lost payment repairs itself, PAY7). The user is the session's, never the body's. Answers
 * { result, change }, `change` being how a plan change's payment ended on the way back from the bank ("processing",
 * "declined", null, or left out when it couldn't be read; PAY6); the plan itself is read afterwards through /me and current-plan as always.
 */

const MAX_BODY_BYTES = 256;
const TEN_MINUTES = 10 * 60_000;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const perIp = take([{ key: `stripe:sync:ip:${clientIp(request)}`, max: 600, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(perIp.retryAfter) });

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body || Object.keys(body).some((key) => key !== "reason") || (body.reason !== "return" && body.reason !== "session")) return json({ error: "Nieprawidłowe zgłoszenie." }, 400);

  try {
    const user = await currentUser();
    if (!user) return json({ result: "signed-out" }, 401);
    const perUser = await takeLasting([{ key: `stripe:sync:user:${user.id}`, max: 20, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(perUser.retryAfter) });
    // A failed look at the change's payment never stops the plan being read; `change` is then left out: not known.
    const change = body.reason === "return" ? await settleChangeOf(user.id).catch((error) => logStripeError("plan change not settled", error)) : null;
    return json({ result: await syncFromStripe(user.id, { lookFor: { id: user.id, email: user.email }, again: body.reason === "return" }), change });
  } catch (error) {
    logStripeError("plan not synced from Stripe", error);
    return json({ result: "failed" }, 500);
  }
}
