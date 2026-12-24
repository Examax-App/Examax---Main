import { expect, test } from "@playwright/test";
import { fromOurSide, keyMode, missingForPayments, stripeMode } from "@/lib/stripe/mode";

/*
 * Real payments on examax.app only, the sandbox never there (the user, 24 Dec 2026). The rules alone, with made-up keys:
 * no server and no Stripe call.
 */

const site = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", STRIPE_CHECKOUT_ENABLED: "true", BILLING_DB_ENABLED: "true", STRIPE_WEBHOOK_SECRET: "x" };
const allowed = (env: Record<string, string>, key: string) => {
  const mode = stripeMode(env);
  return !!mode && keyMode(key) === mode;
};

const CASES: Array<[string, unknown, unknown]> = [
  ["examax.app + test key: refused", allowed(site, "sk_test_x"), false],
  ["examax.app + restricted test key: refused", allowed(site, "rk_test_x"), false],
  ["examax.app + live key: works", allowed(site, "sk_live_x"), true],
  ["examax.app + test key: the build stops", missingForPayments({ ...site, STRIPE_SECRET_KEY: "sk_test_x" }), "STRIPE_SECRET_KEY"],
  ["examax.app + no webhook secret: the build stops", missingForPayments({ ...site, STRIPE_SECRET_KEY: "sk_live_x", STRIPE_WEBHOOK_SECRET: "" }), "STRIPE_WEBHOOK_SECRET"],
  ["examax.app + no billing store: the build stops", missingForPayments({ ...site, STRIPE_SECRET_KEY: "sk_live_x", BILLING_DB_ENABLED: "" }), "BILLING_DB_ENABLED"],
  ["examax.app + all live: the build goes on", missingForPayments({ ...site, STRIPE_SECRET_KEY: "sk_live_x" }), null],
  ["examax.app + the sandbox variable by mistake: still live only", allowed({ ...site, STRIPE_SANDBOX_ORIGIN: "http://localhost:3200" }, "sk_test_x"), false],
  ["examax.app: a sandbox payment event gives nothing", fromOurSide(false, site), false],
  ["examax.app: a live payment event counts", fromOurSide(true, site), true],
  ["Vercel preview + any key: nothing", allowed({ ...site, VERCEL_ENV: "preview" }, "sk_live_x") || allowed({ ...site, VERCEL_ENV: "preview" }, "sk_test_x"), false],
  ["localhost + live key: refused, no real charge by accident", allowed({ NODE_ENV: "development" }, "sk_live_x"), false],
];

for (const [what, got, wanted] of CASES) test(what, () => expect(got).toBe(wanted));
