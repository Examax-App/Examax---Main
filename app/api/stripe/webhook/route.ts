import type Stripe from "stripe";
import { StripeConfigError, getStripe, logStripeError } from "@/lib/stripe/client";
import { fromOurSide } from "@/lib/stripe/mode";
import { handleStripeEvent } from "@/lib/stripe/webhooks";
import { readCapped } from "@/lib/dashboard/data/http";

/** Far above any event Stripe sends; anyone can post here, and the signature is checked only once the body is read. */
const MAX_BODY_BYTES = 1024 * 1024;

/*
 * POST /api/stripe/webhook — Stripe's signature on the raw body is the only
 * check, with no bypass anywhere. Bad signature 400; unset configuration 503;
 * a handler's error 500, so Stripe retries; anything else 200. An event from the
 * other side (sandbox on examax.app, live on localhost) is answered 200 and
 * changes nothing (lib/stripe/mode.ts).
 */

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    logStripeError("webhook refused", new StripeConfigError("STRIPE_WEBHOOK_SECRET"));
    return new Response(null, { status: 503 });
  }

  let stripe: Stripe;
  try {
    stripe = getStripe();
  } catch (error) {
    logStripeError("webhook refused", error);
    return new Response(null, { status: 503 });
  }

  const body = await readCapped(request, MAX_BODY_BYTES);
  if (!body) return new Response(null, { status: 413 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(Buffer.from(body), signature, secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!fromOurSide(event.livemode === true, process.env)) {
    console.warn(`[stripe] webhook ${event.id} ${event.type} ignored: ${event.livemode ? "live" : "sandbox"} event on the wrong side`);
    return new Response(null, { status: 200 });
  }

  try {
    await handleStripeEvent(event);
    return new Response(null, { status: 200 });
  } catch (error) {
    logStripeError(`webhook ${event.id} ${event.type} failed`, error);
    return new Response(null, { status: 500 });
  }
}
