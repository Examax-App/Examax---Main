import { logStripeError } from "@/lib/stripe/client";
import { ownCompletedCheckout, storeLateCheckout } from "@/lib/stripe/checkout";
import { billingOpen, clientIp, currentUser, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/checkout-status — takes { sessionId } from the billing page
 * and answers { confirmed }: true only for this user's own finished checkout.
 * No customer data leaves here. When the webhook hasn't stored that subscription
 * yet, the server saves it as the webhook would, from Stripe's own answer
 * (storeLateCheckout, PAY2); nothing the browser sends names a plan.
 *
 * A route, not the page's Server Component: the proxy does not cover /dashboard,
 * so the session returning from Stripe can have an expired access token.
 * getUser() then rotates the refresh token, which a Server Component cannot
 * save, and that would sign the customer out. A route handler can save it.
 */

const MAX_BODY_BYTES = 1024;
const TEN_MINUTES = 10 * 60_000;
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,200}$/;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const perIp = take([{ key: `stripe:status:ip:${clientIp(request)}`, max: 300, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return json({ confirmed: false }, 429, { "Retry-After": String(perIp.retryAfter) });

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body || typeof body.sessionId !== "string" || !SESSION_ID.test(body.sessionId)) return json({ error: "Nieprawidłowe zgłoszenie." }, 400);

  try {
    const user = await currentUser();
    if (!user) return json({ confirmed: false }, 401);
    const perUser = await takeLasting([{ key: `stripe:status:user:${user.id}`, max: 30, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return json({ confirmed: false }, 429, { "Retry-After": String(perUser.retryAfter) });
    const session = await ownCompletedCheckout(body.sessionId, user.id);
    // Not stored is not an answer (PAY7): the page asks again, and storing twice changes nothing.
    if (session) await storeLateCheckout(session, user.id);
    return json({ confirmed: !!session });
  } catch (error) {
    logStripeError("checkout status not read", error);
    return json({ confirmed: false }, 500);
  }
}
