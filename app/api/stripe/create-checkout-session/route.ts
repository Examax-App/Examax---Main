import { createCheckoutSession, ActiveSubscriptionError } from "@/lib/stripe/checkout";
import { StripeConfigError, logStripeError } from "@/lib/stripe/client";
import { isCheckoutPeriod, isCheckoutPlan } from "@/lib/stripe/plans";
import { checkoutEnabled, checkoutOrigin, clientIp, currentUser, devGuestCheckout, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/create-checkout-session — takes { plan, period } and answers
 * { url }, a Checkout Session made for the signed-in user. Nothing else in the
 * body is read: the price, e-mail, customer and return URLs are all the server's.
 * Under `next dev` with a sandbox key, a signed-out visitor gets a guest session
 * instead (devGuestCheckout); production always needs a signed-in user.
 *
 * `from: "onboarding"` (E4c, 2 Dec 2026) returns to the onboarding's plan step instead of Ulepsz plan.
 * It always needs a signed-in user (no guest).
 */

const MAX_BODY_BYTES = 1024;
const TEN_MINUTES = 10 * 60_000;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });
const FAILED = "Nie udało się otworzyć płatności.";
const tooMany = (retryAfter: number) => json({ error: "Zbyt wiele prób. Spróbuj ponownie później." }, 429, { "Retry-After": String(retryAfter) });

export async function POST(request: Request) {
  if (!checkoutEnabled()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const perIp = take([{ key: `stripe:checkout:ip:${clientIp(request)}`, max: 150, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return tooMany(perIp.retryAfter);

  const body = await readJsonBody(request, MAX_BODY_BYTES);
  if (!body || !isCheckoutPlan(body.plan) || !isCheckoutPeriod(body.period) || (body.from !== undefined && body.from !== "onboarding")) return json({ error: "Nieprawidłowe zgłoszenie." }, 400);
  const onboarding = body.from === "onboarding";

  try {
    const user = await currentUser();
    if (!user) {
      if (onboarding || !devGuestCheckout()) return json({ error: "Zaloguj się, aby kontynuować." }, 401);
      const url = await createCheckoutSession({ devGuest: true, plan: body.plan, period: body.period, origin: checkoutOrigin(request) });
      return json({ url });
    }

    const perUser = await takeLasting([{ key: `stripe:checkout:user:${user.id}`, max: 10, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return tooMany(perUser.retryAfter);
    // It costs money to get wrong: no payment is opened while the count can't be read.
    if (perUser.unread) return json({ error: FAILED }, 503);

    const url = await createCheckoutSession({ user: { id: user.id, email: user.email }, plan: body.plan, period: body.period, origin: checkoutOrigin(request), returnTo: onboarding ? "onboarding" : "billing" });
    return json({ url });
  } catch (error) {
    if (error instanceof ActiveSubscriptionError) return json(error.owner === "user" ? { error: "Masz już aktywną subskrypcję.", owner: "user" } : { error: "Na ten adres e-mail jest już aktywna subskrypcja. Napisz do nas: pomoc@examax.app.", owner: "unknown" }, 409);
    logStripeError("checkout session not created", error);
    return json({ error: FAILED }, error instanceof StripeConfigError ? 503 : 500);
  }
}
