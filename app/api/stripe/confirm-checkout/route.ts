import { confirmCheckout } from "@/lib/stripe/checkout";
import { logStripeError } from "@/lib/stripe/client";
import { billingOpen, clientIp, currentUser, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/confirm-checkout — E4c (2 Dec 2026): takes { sessionId } from the onboarding's
 * return and answers { status: "paid" | "pending", plan, period } | { status: "refused" | "ended" }. Only a 200 is an
 * answer; any other status means "not known", and the page asks again (PAY7). The server retrieves
 * the session itself and accepts it only for this signed-in user's own complete, paid checkout made by this
 * app; it then writes the plan exactly as the webhook does (lib/stripe/checkout.ts `confirmCheckout`), idempotently.
 *
 * A session from the other side (live on localhost, sandbox on examax.app) is refused (lib/stripe/mode.ts). A route, not the page, for the
 * same reason as checkout-status: the session back from Stripe may need its token refreshed, which only a route saves.
 */

const MAX_BODY_BYTES = 1024;
const TEN_MINUTES = 10 * 60_000;
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,200}$/;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const perIp = take([{ key: `stripe:confirm:ip:${clientIp(request)}`, max: 150, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return json({ status: "unknown" }, 429, { "Retry-After": String(perIp.retryAfter) });

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body || Object.keys(body).some((key) => key !== "sessionId") || typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return json({ error: "Nieprawidłowe zgłoszenie." }, 400);

  try {
    const user = await currentUser();
    if (!user) return json({ status: "unknown" }, 401);
    const perUser = await takeLasting([{ key: `stripe:confirm:user:${user.id}`, max: 20, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return json({ status: "unknown" }, 429, { "Retry-After": String(perUser.retryAfter) });
    return json(await confirmCheckout(body.sessionId, user.id));
  } catch (error) {
    logStripeError("checkout not confirmed", error);
    return json({ status: "unknown" }, 500);
  }
}
