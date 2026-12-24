# Payments

An upgrade button on `/dashboard/settings/billing/plans` posts `{ plan, period }` to `POST /api/stripe/create-checkout-session`. The route checks the origin, rate limits and the Supabase user and makes a Checkout Session. The button loads until the link is ready, then Stripe opens in a new tab. The plans page stays open behind it and refreshes the plan when the student comes back. If the browser blocks the new tab, which it can because the link arrives after the click, the same tab goes to Stripe.

**What Stripe shows:** the left panel is one colour, Midnight Ink `#0a0a0a`, on every plan (`BRANDING` in `lib/stripe/checkout.ts`). Sessions set `allow_promotion_codes`, which adds Stripe's promo code button and selects its order summary layout: a 42×42 product image beside the plan name. The products carry no description, so the icon and the two lines of text beside it stay level. The image lives on the Stripe products, one per mode. Rebuild it with `python3 scripts/checkout-tiles.py` (dev only, needs Pillow) and upload it by hand.

Stripe's signed events arrive at `POST /api/stripe/webhook`. A plan only ever changes from what Stripe says, never from what the browser sends. The handlers in `lib/stripe/webhooks.ts` store the customer, the subscription and the plan when the billing store is on (`lib/billing/store.server.ts`); otherwise they only log. Back on the billing page, `POST /api/stripe/checkout-status` confirms the user's own finished session. If the webhook hasn't arrived yet, it saves that subscription from Stripe's answer through the same function, so a paying student isn't left on Free.

Environment variables (`.env.example`), all server-only: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CHECKOUT_ENABLED`, which must be `true` for the browser-facing routes to answer in production. Prices come from the lookup keys `examax_{pro,max}_{monthly,yearly}` in the account, checked against `lib/pricing.ts`.

**Live and sandbox never mix** (`lib/stripe/mode.ts`): Vercel's Production takes only a live key, localhost only a sandbox key, and previews neither. The webhook ignores events from the other side. Put a sandbox's values in `.env.development.local`, which `next dev` reads over `.env.local`. A production build tested on localhost needs `STRIPE_SANDBOX_ORIGIN`. A production deployment with payments on fails to build without the live key, the webhook secret and `BILLING_DB_ENABLED`. `pnpm billing:modes` checks all of this with made-up keys.

**Seller and currency:** Managed Payments is off, so Examax is the seller and handles its own tax; review this before going live. Prices are PLN only, with adaptive pricing off, so BLIK shows straight away.

**Terms of service:** checkout shows a line linking the terms and privacy policy above the pay button. There is no required checkbox, because `consent_collection` removes Apple Pay and Link from the page.

**Showing the plan:** with the billing store on (`BILLING_DB_ENABLED=true`), the plan comes from the database, where the webhook keeps it. Without it, `POST /api/stripe/current-plan` reads the signed-in user's subscription from Stripe.

**Managing a subscription:** on the billing page, "Zarządzaj subskrypcją" posts to `POST /api/stripe/create-portal-session` and goes to Stripe's Customer Portal (plan, card, cancelling, invoices). A cancelled plan stays on until the period ends and can be resumed on the billing page. The portal needs a default configuration saved in that Stripe mode (Settings → Billing → Customer portal).

For local testing, pass the sandbox key explicitly, because a bare `stripe` command uses the CLI's own login, which may be the live account:

```bash
stripe listen --api-key <sandbox key> --forward-to localhost:3000/api/stripe/webhook --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,customer.subscription.updated,customer.subscription.deleted,subscription_schedule.created,subscription_schedule.updated,subscription_schedule.released,subscription_schedule.canceled,invoice.paid,invoice.payment_failed,charge.dispute.created,charge.refunded,radar.early_fraud_warning.created
```

Without `stripe listen`, a change made in the portal still reaches the app: coming back to the billing page, the app reads the subscription from Stripe and stores it (`POST /api/stripe/sync`). It does the same after Checkout and once per browser session. `stripe listen` is still needed for renewals and failed payments that happen while nobody is on the page.

The onboarding's checkout paths have an opt-in end-to-end spec that runs against the sandbox and the development database as a test student, never a real account: `E4C=1 pnpm exec playwright test tests/e4c-checkout.spec.ts --workers=1`. Add `E4C_LISTEN=1` to run the webhook listener during it.
