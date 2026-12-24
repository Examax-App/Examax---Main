import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * PAY5 (16 Dec 2026): every billing date carries its year, in Warsaw time (lib/billing/dates.ts). A yearly plan ends a
 * year from now, and "15 grudnia" alone read as yesterday. A stored subscription ending next year, mocked as the
 * subscription read answers it (and Faktury's list), so Stripe isn't asked and nothing is written:
 *   Subskrypcja's next payment, the scheduled change, "Plan aktywny do", the cancellation line, the sidebar's short
 *   line (one line at 390) and Faktury's dates.
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");

const END = "2027-12-15T09:00:00.000Z";
const INVOICE = "2026-12-15T09:00:00.000Z";
type Subscription = { status: string; periodEnd: string; cancelAtPeriodEnd: boolean; next: { plan: "pro" | "max"; period: "monthly" | "yearly" } | null };

async function student(page: Page, subscription: Subscription) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("examax:dashboard:v1")) localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true }));
  });
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ json: { plan: "max", ai: null } }));
  await page.route("**/api/stripe/sync", (route) => route.fulfill({ json: { result: "synced" } }));
  await page.route("**/api/stripe/current-plan", (route) => route.fulfill({ json: { plan: "max", ...subscription } }));
  await page.route("**/api/stripe/invoices", (route) => route.fulfill({ json: { invoices: [{ id: "in_pay5", number: "EXA-0001", created: INVOICE, total: 79900, status: "paid", hostedInvoiceUrl: null, invoicePdf: null }] } }));
}

const plain: Subscription = { status: "active", periodEnd: END, cancelAtPeriodEnd: false, next: null };

test.beforeEach(({ browserName }) => test.skip(browserName !== "chromium", "checked once"));

test("the next payment and Faktury show the year", async ({ page }) => {
  await student(page, plain);
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText("Następna płatność: 15 grudnia 2027.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("cell", { name: "15 gru 2026" })).toBeVisible();
});

test("a change at the period's end shows the year", async ({ page }) => {
  await student(page, { ...plain, next: { plan: "pro", period: "monthly" } });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText("Od 15 grudnia 2027 plan Pro, 49 zł miesięcznie.")).toBeVisible({ timeout: 60_000 });
});

test("a cancellation shows the year, in Subskrypcja and on one line in the sidebar at 390", async ({ page }) => {
  await student(page, { ...plain, cancelAtPeriodEnd: true });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText(/^Subskrypcja anulowana\. Plan Max działa do 15 grudnia 2027, bez kolejnych opłat\./).first()).toBeVisible({ timeout: 60_000 });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Otwórz menu" }).click();
  const line = page.getByRole("navigation", { name: "Panel Examax" }).getByText(/^Plan Max do 15 gru 2027\./);
  await expect(line).toBeVisible({ timeout: 10_000 });
  const lineHeight = await line.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
  expect((await line.boundingBox())!.height).toBeLessThanOrEqual(lineHeight + 1);
});
