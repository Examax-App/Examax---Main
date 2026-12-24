/*
 * `pnpm billing:modes` — live and sandbox Stripe never mix (lib/stripe/mode.ts, PAY10). Every place the app can run
 * against every kind of key, through the app's own client, webhook route and checkout confirmation. The keys are made
 * up and the network is shut, so nothing reaches Stripe or a database.
 */
import http from "node:http";
import https from "node:https";
import Stripe from "stripe";

let calls = 0;
const shut = () => {
  calls++;
  throw new Error("network shut");
};
globalThis.fetch = shut as unknown as typeof fetch;
https.request = shut as unknown as typeof https.request;
http.request = shut as unknown as typeof http.request;

const { getStripe } = await import("@/lib/stripe/client");
const { missingForPayments, sandboxCopyOrigin } = await import("@/lib/stripe/mode");
const { checkoutOrigin } = await import("@/lib/stripe/request");
const { confirmCheckout, ownCompletedCheckout } = await import("@/lib/stripe/checkout");
const { POST } = await import("@/app/api/stripe/webhook/route");

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

const COPY = "http://localhost:3100";
const NAMES = ["NODE_ENV", "VERCEL", "VERCEL_ENV", "STRIPE_SANDBOX_ORIGIN", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_CHECKOUT_ENABLED", "BILLING_DB_ENABLED"];
const place = (env: Record<string, string>) => {
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, env);
};

const PLACES = [
  { name: "next dev", env: { NODE_ENV: "development" }, takes: "sandbox", back: "http://localhost:3000" },
  { name: "next dev with Vercel's variables pulled", env: { NODE_ENV: "development", VERCEL: "1", VERCEL_ENV: "production" }, takes: "sandbox", back: "http://localhost:3000" },
  { name: "test copy on localhost", env: { NODE_ENV: "production", STRIPE_SANDBOX_ORIGIN: COPY }, takes: "sandbox", back: COPY },
  { name: "production build on localhost, CI", env: { NODE_ENV: "production" }, takes: null, back: "https://examax.app" },
  { name: "Vercel preview", env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" }, takes: null, back: "https://examax.app" },
  { name: "Vercel preview with the copy's variable", env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview", STRIPE_SANDBOX_ORIGIN: COPY }, takes: null, back: "https://examax.app" },
  { name: "Vercel Production", env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" }, takes: "live", back: "https://examax.app" },
  { name: "Vercel Production with the copy's variable", env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", STRIPE_SANDBOX_ORIGIN: COPY }, takes: "live", back: "https://examax.app" },
] as const;
const KEYS = { sandbox: ["sk_test_madeup", "rk_test_madeup", "rkcs_test_madeup"], live: ["sk_live_madeup", "rk_live_madeup"], neither: ["madeup", "pk_madeup"] };

const accepts = () => {
  try {
    getStripe();
    return true;
  } catch {
    return false;
  }
};

const SECRET = "whsec_madeup";
const lines: string[] = [];
for (const level of ["info", "warn", "error"] as const) console[level] = (...args: unknown[]) => void lines.push(args.join(" "));
/** "ignored", or "handled" when the event went on to its handler (which may then fail on the shut network). */
async function webhook(livemode: boolean) {
  const payload = JSON.stringify({ id: "evt_madeup", object: "event", type: "charge.refunded", livemode, data: { object: { id: "ch_madeup" } } });
  lines.length = 0;
  const { status } = await POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }) } }));
  if (status === 503) return "refused";
  return lines.some((line) => line.includes("wrong side")) ? "ignored" : "handled";
}

for (const { name, env, takes, back } of PLACES) {
  place(env);
  for (const [side, keys] of Object.entries(KEYS))
    for (const key of keys) {
      process.env.STRIPE_SECRET_KEY = key;
      check(`${name}: ${key} ${side === takes ? "works" : "is refused"}`, accepts(), side === takes);
    }
  check(`${name}: Stripe sends the student back to ${back}`, checkoutOrigin(new Request("http://localhost/x", { headers: { origin: "https://example.com" } })), back);

  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  process.env.STRIPE_SECRET_KEY = takes === "live" ? "sk_live_madeup" : "sk_test_madeup";
  for (const livemode of [false, true]) check(`${name}: a ${livemode ? "live" : "sandbox"} event`, await webhook(livemode), takes === null ? "refused" : (takes === "live") === livemode ? "handled" : "ignored");
  if (takes === null) continue;

  // A finished but unpaid checkout of the student's own: "pending" when it is from this side, so nothing is written.
  for (const livemode of [false, true]) {
    const session = { id: "cs_madeup", livemode, status: "complete", payment_status: "unpaid", client_reference_id: "student", integration_identifier: "examax_upgrade_qvhtmzkr", metadata: {}, subscription: { status: "incomplete", items: { data: [{ price: { lookup_key: "examax_pro_monthly" } }] } } };
    getStripe().checkout.sessions.retrieve = (async () => session) as never;
    const ours = (takes === "live") === livemode;
    const side = livemode ? "live" : "sandbox";
    check(`${name}: confirming a ${side} checkout`, await confirmCheckout("cs_madeup", "student").then((answer) => answer.status, (error: Error) => error.message), ours ? "pending" : "refused");
    check(`${name}: the billing page and a ${side} checkout`, Boolean(await ownCompletedCheckout("cs_madeup", "student")), ours);
  }
}

for (const origin of ["https://examax.app", "https://localhost:3100", "http://localhost.example.com", "http://127.0.0.1:3100", "nonsense", ""]) check(`the copy's variable refuses "${origin}"`, sandboxCopyOrigin({ NODE_ENV: "production", STRIPE_SANDBOX_ORIGIN: origin }), null);

const ready = { VERCEL_ENV: "production", STRIPE_CHECKOUT_ENABLED: "true", STRIPE_SECRET_KEY: "sk_live_madeup", STRIPE_WEBHOOK_SECRET: SECRET, BILLING_DB_ENABLED: "true" };
check("build with payments on and everything set", missingForPayments(ready), null);
check("build with a sandbox key", missingForPayments({ ...ready, STRIPE_SECRET_KEY: "sk_test_madeup" }), "STRIPE_SECRET_KEY");
for (const name of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BILLING_DB_ENABLED"]) check(`build without ${name}`, missingForPayments({ ...ready, [name]: undefined }), name);
check("build with payments off", missingForPayments({ VERCEL_ENV: "production" }), null);
check("a preview's build", missingForPayments({ VERCEL_ENV: "preview", STRIPE_CHECKOUT_ENABLED: "true" }), null);

console.log(failed ? `\n${failed} failed` : `\nAll checks passed (${calls} calls stopped at the shut network)`);
process.exit(failed ? 1 : 0);
