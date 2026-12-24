import { logStripeError } from "@/lib/stripe/client";
import { billingOpen, checkoutEnabled, clientIp, currentUser, isSameOrigin } from "@/lib/stripe/request";
import { currentPlan } from "@/lib/stripe/subscription";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/current-plan — answers { plan, status, periodEnd, cancelAtPeriodEnd, next }, the plan the signed-in
 * user's Stripe subscription gives them, or null when Stripe has no say or
 * nobody is signed in. A read that failed answers 503, never "no plan": the page
 * would hide the date, a failed renewal or a cancellation (23 Dec 2026). It
 * reads only and takes no input. Until there is a subscriptions table this is
 * how the dashboard learns the plan.
 */

const TEN_MINUTES = 10 * 60_000;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);

  const limit = take([{ key: `stripe:plan:ip:${clientIp(request)}`, max: 600, windowMs: TEN_MINUTES }]);
  if (!limit.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(limit.retryAfter) });

  try {
    const user = await currentUser();
    // Signed out is an ordinary answer, not an error: no plan to report, which reveals nothing, and the dashboard keeps its own.
    if (!user) return json({ plan: null });

    const perUser = take([{ key: `stripe:plan:user:${user.id}`, max: 60, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(perUser.retryAfter) });
    const billing = await currentPlan({ id: user.id, email: user.email });
    // periodEnd and cancelAtPeriodEnd let Subskrypcja say "Plan aktywny do …" once a cancellation is scheduled.
    // next is the plan scheduled from periodEnd on (a downgrade made in the portal, PAY3).
    // limited: payments are off, so the portal only cancels or changes the card.
    // status "past_due" lets the plan show "Płatność nie powiodła się" while Stripe retries (PAY, 13 Dec 2026).
    return json(billing ? { plan: billing.plan, status: billing.status, periodEnd: billing.periodEnd, cancelAtPeriodEnd: billing.cancelAtPeriodEnd, next: billing.next, ...(checkoutEnabled() ? {} : { limited: true }) } : { plan: null });
  } catch (error) {
    logStripeError("current plan not read", error);
    return json({ error: "Nie udało się wczytać." }, 503);
  }
}
