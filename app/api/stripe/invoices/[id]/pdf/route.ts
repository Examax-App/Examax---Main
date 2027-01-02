import { logStripeError } from "@/lib/stripe/client";
import { invoicePdf } from "@/lib/stripe/invoices";
import { billingOpen, clientIp, currentUser } from "@/lib/stripe/request";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * GET /api/stripe/invoices/<id>/pdf — the signed-in user's invoice as "Faktura-Examax-<numer>.pdf", streamed from
 * Stripe (PAY, 13 Dec 2026). A link in Faktury, so a plain GET; it reads only, and only the owner's invoice: anyone
 * else's id answers 404, the same as a missing one.
 */

const TEN_MINUTES = 10 * 60_000;
const notFound = () => new Response("Nie znaleziono faktury.", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!billingOpen()) return new Response(null, { status: 404 });
  const limit = take([{ key: `stripe:invoice-pdf:ip:${clientIp(request)}`, max: 120, windowMs: TEN_MINUTES }]);
  if (!limit.ok) return new Response("Zbyt wiele prób.", { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  try {
    const user = await currentUser();
    if (!user) return new Response("Zaloguj się.", { status: 401, headers: { "Cache-Control": "no-store" } });
    const perUser = await takeLasting([{ key: `stripe:invoice-pdf:user:${user.id}`, max: 30, windowMs: TEN_MINUTES }]);
    if (!perUser.ok) return new Response("Zbyt wiele prób.", { status: 429, headers: { "Retry-After": String(perUser.retryAfter) } });
    const pdf = await invoicePdf({ id: user.id, email: user.email }, (await params).id);
    if (!pdf) return notFound();
    return new Response(pdf.body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${pdf.filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    logStripeError("invoice pdf not read", error);
    return new Response("Nie udało się pobrać faktury.", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
