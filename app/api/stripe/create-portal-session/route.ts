import { StripeConfigError, logStripeError } from "@/lib/stripe/client";
import { createPortalSession, isPortalFlow, type PortalFlow } from "@/lib/stripe/portal";
import { billingOpen, checkoutEnabled, checkoutOrigin, clientIp, currentUser, isSameOrigin, readJsonBody } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/create-portal-session — answers { url }, a Customer Portal
 * session for the signed-in user, or 404 when they have no Stripe customer.
 * The body may name only where the portal opens ({ flow: "home" | "update" | "payment" }); the customer and the
 * return URL are the server's.
 */

const TEN_MINUTES = 10 * 60_000;
const MAX_BODY = 1024;

/** The flow named in the body; anything else, or no body, is the portal's home. */
async function flowOf(request: Request): Promise<PortalFlow> {
  const body = await readJsonBody(request, MAX_BODY);
  return isPortalFlow(body?.flow) ? body.flow : "home";
}

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });
const tooMany = (retryAfter: number) => json({ error: "Zbyt wiele prób. Spróbuj ponownie później." }, 429, { "Retry-After": String(retryAfter) });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "Zgłoszenie jest za duże." }, 413);

  const perIp = take([{ key: `stripe:portal:ip:${clientIp(request)}`, max: 150, windowMs: TEN_MINUTES }]);
  if (!perIp.ok) return tooMany(perIp.retryAfter);

  try {
    const user = await currentUser();
    if (!user) return json({ error: "Zaloguj się, aby kontynuować." }, 401);

    const perUser = await takeLasting([{ key: `stripe:portal:user:${user.id}`, max: 10, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return tooMany(perUser.retryAfter);

    const flow = await flowOf(request);
    // Payments off: no way to a new charge, so no plan switch, and the portal opens on one action only.
    const limited = !checkoutEnabled();
    if (limited && flow === "update") return json({ error: "Zmiana planu jest chwilowo niedostępna." }, 403);
    const url = await createPortalSession({ user: { id: user.id, email: user.email }, origin: checkoutOrigin(request), flow, limited });
    if (!url) return json({ error: "Nie znaleziono subskrypcji." }, 404);
    return json({ url });
  } catch (error) {
    logStripeError("portal session not created", error);
    return json({ error: "Nie udało się otworzyć ustawień płatności." }, error instanceof StripeConfigError ? 503 : 500);
  }
}
