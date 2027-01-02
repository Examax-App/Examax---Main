import { logStripeError } from "@/lib/stripe/client";
import { listInvoices } from "@/lib/stripe/invoices";
import { billingOpen, clientIp, currentUser, isSameOrigin } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/stripe/invoices — answers { invoices }, the signed-in user's
 * Stripe invoices (lib/stripe/invoices.ts), newest first. It takes no input:
 * the customer comes from the session's user, never from the request.
 */

const TEN_MINUTES = 10 * 60_000;
const MAX_BODY = 16 * 1024;

const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return json({ error: "Niedozwolone źródło zgłoszenia." }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "Zgłoszenie jest za duże." }, 413);

  try {
    const user = await currentUser();
    // Signed out: 401 with no Stripe call. Only this path is limited per IP, generously, since a whole school can share one address.
    if (!user) {
      const limit = take([{ key: `stripe:invoices:ip:${clientIp(request)}`, max: 300, windowMs: TEN_MINUTES }]);
      if (!limit.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(limit.retryAfter) });
      return json({ error: "Zaloguj się." }, 401);
    }

    const perUser = await takeLasting([{ key: `stripe:invoices:user:${user.id}`, max: 30, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return json({ error: "Zbyt wiele prób." }, 429, { "Retry-After": String(perUser.retryAfter) });
    return json({ invoices: await listInvoices({ id: user.id, email: user.email }) });
  } catch (error) {
    logStripeError("invoices not read", error);
    return json({ error: "Nie udało się wczytać faktur." }, 502);
  }
}
