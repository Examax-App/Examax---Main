import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resetPayments } from "@/lib/billing/reset";
import { clientIp, devOnly, fail, notFound, sameOrigin } from "@/lib/dashboard/data/http";
import { forget, take } from "@/lib/rateLimit";
import { getStripe, logStripeError } from "@/lib/stripe/client";
import { currentUser } from "@/lib/stripe/request";
import { DEV_PROJECT_REF, devClient } from "@/scripts/cke/env";

/*
 * POST /api/dev/reset-payments — the dev panel's "Zacznij od nowa (onboarding)" (23 Dec 2026; development and
 * localhost only, absent from the production build as a .dev.ts route). For the account the Stripe routes act as, never
 * an id from the request: its sandbox customers, its billing rows on examax-dev and its onboarding (lib/billing/reset.ts).
 * 204 when done, 500 when not; anything that isn't exactly this place is a 404.
 */

/** The billing store is examax-dev: either its own setting points there, or there is none and it falls back to it (store.server.ts). */
function storeIsDev() {
  const url = process.env.EXAMAX_BILLING_DB_URL;
  if (!url) return true;
  try {
    return new URL(url).host === `${DEV_PROJECT_REF}.supabase.co`;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (devOnly()) return notFound();
  const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "localhost" && host !== "127.0.0.1") return notFound();
  if (!sameOrigin(request)) return notFound();
  if (!(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_") || !storeIsDev()) return notFound();
  if (!take([{ key: `dev:reset-payments:${clientIp(request)}`, max: 20, windowMs: 60_000 }]).ok) return fail({ code: "EX429", message: "rate_limited" });

  try {
    const user = await currentUser();
    if (!user) return notFound();
    // The student the dashboard shows and the one who pays are the same; if they ever weren't, nothing is wiped.
    const { studentDb } = await import("@/lib/dashboard/data/account.server");
    if ((await studentDb()).userId !== user.id) return notFound();
    await resetPayments(getStripe(), devClient() as unknown as SupabaseClient, { id: user.id, email: user.email });
    // The student's own checkout limit (create-checkout-session), or trying again and again would run into it.
    forget(`stripe:checkout:user:${user.id}`);
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  } catch (error) {
    logStripeError("payments not reset", error);
    return new Response(null, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
