/*
 * Live and sandbox never mix (PAY10, 21 Dec 2026). Where the app runs decides which Stripe it may use, not how it was built:
 *   Vercel's Production (examax.app)      live only
 *   `next dev`, tests                     sandbox only
 *   a production build on localhost       sandbox, only with STRIPE_SANDBOX_ORIGIN set; otherwise nothing
 *   Vercel previews, CI                   nothing
 * Every request goes through lib/stripe/client.ts, which asks here first; the webhook and the checkout's confirmation
 * also check that what Stripe sent is from the same side. No value is read or kept here, so next.config.ts can use it.
 */

export type StripeMode = "live" | "sandbox";
type Env = Record<string, string | undefined>;

/**
 * The test copy: a production build run on this machine with a sandbox key. Its one variable is also where Stripe
 * sends the student back. Only an http://localhost origin counts, and anywhere on Vercel it means nothing.
 */
export function sandboxCopyOrigin(env: Env): string | null {
  if (env.NODE_ENV !== "production" || env.VERCEL || env.VERCEL_ENV || !env.STRIPE_SANDBOX_ORIGIN) return null;
  try {
    const url = new URL(env.STRIPE_SANDBOX_ORIGIN);
    return url.protocol === "http:" && url.hostname === "localhost" && !url.username ? url.origin : null;
  } catch {
    return null;
  }
}

/** The one side of Stripe this place may use; null where it may use neither. */
export function stripeMode(env: Env): StripeMode | null {
  if (env.NODE_ENV !== "production") return "sandbox";
  if (env.VERCEL_ENV === "production") return "live";
  return sandboxCopyOrigin(env) ? "sandbox" : null;
}

/** Which side a key belongs to, by its prefix (sk_, rk_, and the CLI's rkcs_); null for anything else. */
export function keyMode(key: string): StripeMode | null {
  if (/^[a-z]+_live_/.test(key)) return "live";
  return /^[a-z]+_test_/.test(key) ? "sandbox" : null;
}

/** Whether something Stripe sent (an event, a session) is from the side this place uses. */
export const fromOurSide = (livemode: boolean, env: Env) => stripeMode(env) === (livemode ? "live" : "sandbox");

/** The variable a deployment to Vercel's Production with payments on is missing, or null when it can take payments. */
export function missingForPayments(env: Env): string | null {
  if (env.VERCEL_ENV !== "production" || env.STRIPE_CHECKOUT_ENABLED !== "true") return null;
  if (keyMode(env.STRIPE_SECRET_KEY ?? "") !== "live") return "STRIPE_SECRET_KEY";
  if (!env.STRIPE_WEBHOOK_SECRET) return "STRIPE_WEBHOOK_SECRET";
  return env.BILLING_DB_ENABLED === "true" ? null : "BILLING_DB_ENABLED";
}
