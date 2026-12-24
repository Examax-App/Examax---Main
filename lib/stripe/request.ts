import "server-only";

import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/seo";
import { sandboxCopyOrigin } from "@/lib/stripe/mode";

/*
 * What the browser-facing Stripe routes share. The same-origin and IP checks
 * mirror app/api/contact/route.ts, which cannot export them (a route file may
 * only export its handlers) and belongs to the public site.
 */

/** /dashboard is a 404 in production but API routes are not, so these stay shut there until launch turns them on. */
export const checkoutEnabled = () => process.env.NODE_ENV !== "production" || process.env.STRIPE_CHECKOUT_ENABLED === "true";

/**
 * What belongs to a payment already made: reading the subscription and its invoices, cancelling, changing the card and
 * confirming a checkout paid just before. Open wherever there is a Stripe key, so switching payments off never keeps a
 * student from cancelling; STRIPE_CHECKOUT_ENABLED stops new purchases and plan changes (24 Dec 2026).
 */
export const billingOpen = () => checkoutEnabled() || !!process.env.STRIPE_SECRET_KEY;

/** Checkout without signing in, to try payments on localhost: only under `next dev` and only with a sandbox key. Never in production. */
export const devGuestCheckout = () => process.env.NODE_ENV === "development" && /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "");

export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(request: Request) {
  return request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/** Reads a small JSON object body; null for anything else. The stated size is checked before reading, the real one after. */
export async function readJsonBody(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0 || length > maxBytes) return null;
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > maxBytes) return null;
    const body: unknown = JSON.parse(text);
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in user, checked with Supabase's server; never read from the cookie alone. Under `next dev` only, a dev
 * tool student or sample account open in the browser comes first, as it does on the dashboard, so both always act for
 * the same student (lib/stripe/devUser.server.ts lists the checks). The branch is inlined away in a production build,
 * so that module is never bundled there.
 */
export async function currentUser(): Promise<{ id: string; email?: string } | null> {
  if (process.env.NODE_ENV === "development") {
    const student = await (await import("@/lib/stripe/devUser.server")).devCheckoutUser();
    if (student !== undefined) return student;
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** Where Stripe sends the customer back to. Production is always the site, but for the test copy on localhost (lib/stripe/mode.ts); development only ever a localhost origin. */
export function checkoutOrigin(request: Request) {
  if (process.env.NODE_ENV === "production") return sandboxCopyOrigin(process.env) ?? SITE_URL;
  try {
    const url = new URL(request.headers.get("origin") ?? "");
    if (url.protocol === "http:" && url.hostname === "localhost") return url.origin;
  } catch {
    // Falls through to the default below.
  }
  return "http://localhost:3000";
}
