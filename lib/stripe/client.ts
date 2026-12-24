import "server-only";

import Stripe from "stripe";
import { keyMode, stripeMode } from "@/lib/stripe/mode";

/*
 * The one Stripe client. Built on first use, so a build or a route that never
 * reaches Stripe needs no key. Every missing setting throws StripeConfigError,
 * which names the variable and never holds a value.
 *
 * Key guard: a key from the wrong side of Stripe throws before any request
 * (lib/stripe/mode.ts): live only on Vercel's Production, sandbox only on
 * localhost. .env.local holds a live key, so `next dev` runs on
 * .env.development.local's sandbox key instead (README, "Payments").
 */

const API_VERSION = "2026-10-28.endive";

export class StripeConfigError extends Error {
  constructor(
    readonly variable: string,
    problem = "is not set or not valid (see .env.example)",
  ) {
    super(`${variable} ${problem}.`);
    this.name = "StripeConfigError";
  }
}

let client: { key: string; stripe: Stripe } | null = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeConfigError("STRIPE_SECRET_KEY");
  const mode = stripeMode(process.env);
  if (!mode) throw new StripeConfigError("STRIPE_SECRET_KEY", "is not used here: payments run only on Vercel's Production and on localhost");
  if (keyMode(key) !== mode) throw new StripeConfigError("STRIPE_SECRET_KEY", `is refused: only a ${mode} key works here`);
  if (client?.key !== key) client = { key, stripe: new Stripe(key, { apiVersion: API_VERSION, timeout: 20_000 }) };
  return client.stripe;
}

/** Logs what a failure was, never what it carried: no message, because Stripe's can quote e-mails and parameters. */
export function logStripeError(context: string, error: unknown) {
  if (error instanceof StripeConfigError) console.error(`[stripe] ${context}: ${error.message}`);
  else if (error instanceof Stripe.errors.StripeError) console.error(`[stripe] ${context}: type=${error.type} code=${error.code ?? "none"} request=${error.requestId ?? "none"}`);
  else console.error(`[stripe] ${context}: ${error instanceof Error ? error.name : "unknown error"}`);
}
