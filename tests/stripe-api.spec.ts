import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import Stripe from "stripe";
import { endsWithPeriod } from "@/lib/billing/ending";

/*
 * The Stripe routes' refusals, plus webhook signatures. Only the development
 * guest checkout test calls Stripe (the sandbox): every other request stops
 * before the API, and an ignored event needs none.
 * Authenticated checkouts are tested by hand against a sandbox (README, "Payments").
 */

const CHECKOUT = "/api/stripe/create-checkout-session";
const STATUS = "/api/stripe/checkout-status";
const PORTAL = "/api/stripe/create-portal-session";
const CHANGE = "/api/stripe/change-plan";
const CURRENT_PLAN = "/api/stripe/current-plan";
const INVOICES = "/api/stripe/invoices";
const WEBHOOK = "/api/stripe/webhook";

/** Only the signing secret is read, and only from the sandbox's file: never .env.local. Absent (CI), the tests that need it skip. */
function webhookSecret() {
  if (process.env.STRIPE_WEBHOOK_SECRET) return process.env.STRIPE_WEBHOOK_SECRET;
  const file = ".env.development.local";
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")).STRIPE_WEBHOOK_SECRET : undefined;
}
const secret = webhookSecret();

/** A fresh address per request, so reruns never meet the per-IP rate limit. */
const fromSite = (baseURL: string | undefined) => ({ origin: new URL(baseURL!).origin, "x-real-ip": `test-${randomBytes(8).toString("hex")}` });

test.describe("create-checkout-session", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST", async ({ request }) => {
    const response = await request.post(CHECKOUT, { headers: { origin: "https://example.com" }, data: { plan: "pro", period: "monthly" } });
    expect(response.status()).toBe(403);
  });

  test("refuses a POST with no origin", async ({ playwright, baseURL }) => {
    const bare = await playwright.request.newContext({ baseURL });
    const response = await bare.post(CHECKOUT, { data: { plan: "pro", period: "monthly" } });
    expect(response.status()).toBe(403);
    await bare.dispose();
  });

  test("does not answer GET", async ({ request }) => {
    expect((await request.get(CHECKOUT)).status()).toBe(405);
  });

  for (const [name, body] of [
    ["a plan outside the list", { plan: "enterprise", period: "monthly" }],
    ["a period outside the list", { plan: "pro", period: "weekly" }],
    ["no plan", { period: "monthly" }],
    ["an array", ["pro", "monthly"]],
  ] as const) {
    test(`answers 400 to ${name}`, async ({ request, baseURL }) => {
      const response = await request.post(CHECKOUT, { headers: fromSite(baseURL), data: body });
      expect(response.status()).toBe(400);
    });
  }

  test("answers 400 to an oversized body, unread", async ({ request, baseURL }) => {
    const response = await request.post(CHECKOUT, { headers: fromSite(baseURL), data: { plan: "pro", period: "monthly", padding: "x".repeat(2048) } });
    expect(response.status()).toBe(400);
  });

  test.describe("signed out", () => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    test.skip(Boolean(process.env.E2E_BASE_URL), "Guest checkout exists only under the local `next dev` with a sandbox key");

    // Under `next dev` with a sandbox key a signed-out POST gets a development guest session (devGuestCheckout), so this one test makes one sandbox session.
    // Production answers 401 instead; that is checked against `next start` by hand.
    test("gets a development guest checkout, and extra fields change nothing", async ({ request, baseURL }) => {
      const response = await request.post(CHECKOUT, {
        headers: fromSite(baseURL),
        data: { plan: "max", period: "monthly", price: "price_attacker", customer: "cus_attacker", customer_email: "attacker@example.com", success_url: "https://example.com", quantity: 99 },
      });
      // The extras neither pass nor fail validation, because they are never read.
      expect(response.status()).toBe(200);
      const { url } = (await response.json()) as { url: string };
      expect(new URL(url).host).toBe("checkout.stripe.com");
    });
  });
});

test.describe("production gate", () => {
  // Against `next start` without STRIPE_CHECKOUT_ENABLED: E2E_BASE_URL=… E2E_PRODUCTION_URL=1 pnpm exec playwright test tests/stripe-api.spec.ts --project=api
  test.skip(!process.env.E2E_PRODUCTION_URL, "Needs a production server with the gate shut");

  for (const path of [CHECKOUT, STATUS, PORTAL, CURRENT_PLAN, CHANGE])
    test(`${path} answers 404`, async ({ request, baseURL }) => {
      const response = await request.post(path, { headers: fromSite(baseURL), data: { plan: "pro", period: "monthly", sessionId: "cs_test_x" } });
      expect(response.status()).toBe(404);
    });
});

test.describe("create-portal-session", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST", async ({ request }) => {
    expect((await request.post(PORTAL, { headers: { origin: "https://example.com" } })).status()).toBe(403);
  });

  test("refuses a POST with no origin", async ({ playwright, baseURL }) => {
    const bare = await playwright.request.newContext({ baseURL });
    expect((await bare.post(PORTAL)).status()).toBe(403);
    await bare.dispose();
  });

  test("does not answer GET", async ({ request }) => {
    expect((await request.get(PORTAL)).status()).toBe(405);
  });

  test("answers 401 when signed out, whatever the body says", async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    const response = await request.post(PORTAL, { headers: fromSite(baseURL), data: { customer: "cus_attacker", return_url: "https://example.com" } });
    expect(response.status()).toBe(401);
  });
});

test.describe("change-plan", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST, and GET", async ({ request }) => {
    expect((await request.post(CHANGE, { headers: { origin: "https://example.com" }, data: {} })).status()).toBe(403);
    expect((await request.get(CHANGE)).status()).toBe(405);
  });

  test("answers 401 when signed out, whatever the body says", async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    const response = await request.post(CHANGE, { headers: fromSite(baseURL), data: { customer: "cus_attacker", target: { plan: "max", period: "monthly", price: "price_attacker" } } });
    expect(response.status()).toBe(401);
  });
});

test.describe("current-plan", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST", async ({ request }) => {
    expect((await request.post(CURRENT_PLAN, { headers: { origin: "https://example.com" } })).status()).toBe(403);
  });

  test("does not answer GET", async ({ request }) => {
    expect((await request.get(CURRENT_PLAN)).status()).toBe(405);
  });

  test("answers no plan when signed out", async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    const response = await request.post(CURRENT_PLAN, { headers: fromSite(baseURL) });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ plan: null });
  });
});

test.describe("invoices", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST", async ({ request }) => {
    expect((await request.post(INVOICES, { headers: { origin: "https://example.com" } })).status()).toBe(403);
  });

  test("does not answer GET", async ({ request }) => {
    expect((await request.get(INVOICES)).status()).toBe(405);
  });

  test("answers 401 when signed out, with no invoices", async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    const response = await request.post(INVOICES, { headers: fromSite(baseURL) });
    expect(response.status()).toBe(401);
    expect(await response.json()).not.toHaveProperty("invoices");
  });

  test("refuses a body over 16 KB", async ({ request, baseURL }) => {
    const response = await request.post(INVOICES, { headers: { ...fromSite(baseURL), "content-type": "application/json" }, data: { pad: "x".repeat(17 * 1024) } });
    expect(response.status()).toBe(413);
  });
});

test.describe("checkout-status", () => {
  test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "This server has the production gate shut");

  test("refuses another site's POST", async ({ request }) => {
    const response = await request.post(STATUS, { headers: { origin: "https://example.com" }, data: { sessionId: "cs_test_abc" } });
    expect(response.status()).toBe(403);
  });

  test("answers 400 to anything but a session ID", async ({ request, baseURL }) => {
    const response = await request.post(STATUS, { headers: fromSite(baseURL), data: { sessionId: "../../v1/customers" } });
    expect(response.status()).toBe(400);
  });

  test("answers 401 signed out, and confirms nothing", async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.CI), "CI has no Supabase project to ask");
    const response = await request.post(STATUS, { headers: fromSite(baseURL), data: { sessionId: "cs_test_abc" } });
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ confirmed: false });
  });
});

test.describe("webhook", () => {
  test("answers 400 to a missing signature", async ({ request }) => {
    const response = await request.post(WEBHOOK, { data: {} });
    expect(response.status()).toBe(400);
  });

  test("does not answer GET", async ({ request }) => {
    expect((await request.get(WEBHOOK)).status()).toBe(405);
  });

  test.describe("with the signing secret", () => {
    test.skip(!secret, "No sandbox signing secret here");
    test.skip(Boolean(process.env.E2E_PRODUCTION_URL), "A production server has its own secret");

    const payload = (type: string) => JSON.stringify({ id: `evt_test${randomBytes(8).toString("hex")}`, object: "event", type, data: { object: { id: "x", object: "unknown" } } });
    const sign = (body: string, signWith = secret!) => Stripe.webhooks.generateTestHeaderString({ payload: body, secret: signWith });
    const send = (request: import("@playwright/test").APIRequestContext, body: string, signature: string) => request.post(WEBHOOK, { headers: { "stripe-signature": signature, "content-type": "application/json" }, data: body });

    test("answers 400 to a signature from another secret", async ({ request }) => {
      const body = payload("customer.subscription.updated");
      expect((await send(request, body, sign(body, `${secret}x`))).status()).toBe(400);
    });

    test("answers 400 to a body changed after signing", async ({ request }) => {
      const body = payload("customer.subscription.updated");
      expect((await send(request, `${body} `, sign(body))).status()).toBe(400);
    });

    test("answers 400 to an expired signature", async ({ request }) => {
      const body = payload("customer.subscription.updated");
      const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: secret!, timestamp: Math.floor(Date.now() / 1000) - 3600 });
      expect((await send(request, body, signature)).status()).toBe(400);
    });

    test("answers 200 to a valid signature", async ({ request }) => {
      const body = payload("customer.subscription.updated");
      expect((await send(request, body, sign(body))).status()).toBe(200);
    });

    test("answers 200 to an event it does not handle", async ({ request }) => {
      const body = payload("product.created");
      expect((await send(request, body, sign(body))).status()).toBe(200);
    });
  });
});

/* ── A cancelled subscription, however Stripe says it (PAY2; lib/billing/ending.ts) ── */

test("a subscription ends with its period: cancel_at_period_end, or cancel_at by the period's end", () => {
  const periodEnd = 1_800_038_056;
  expect(endsWithPeriod({ cancel_at_period_end: true, cancel_at: null }, periodEnd)).toBe(true);
  // The Customer Portal's way: cancel_at at the period's end, the flag left false.
  expect(endsWithPeriod({ cancel_at_period_end: false, cancel_at: periodEnd }, periodEnd)).toBe(true);
  // Later than this period: it renews first.
  expect(endsWithPeriod({ cancel_at_period_end: false, cancel_at: periodEnd + 86_400 }, periodEnd)).toBe(false);
  // Neither (also after a resume), and a date with no period to compare it to.
  expect(endsWithPeriod({ cancel_at_period_end: false, cancel_at: null }, periodEnd)).toBe(false);
  expect(endsWithPeriod({ cancel_at_period_end: false, cancel_at: periodEnd }, null)).toBe(false);
});
