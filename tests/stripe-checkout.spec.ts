import { existsSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/* The upgrade button and the return notice, with the routes mocked: no request here reaches Stripe. /dashboard only runs on the local dev server. */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const CHECKOUT = "**/api/stripe/create-checkout-session";
const STATUS = "**/api/stripe/checkout-status";
/** The plan the app follows with the dev bank on (E5, lib/dashboard/sync.ts followServerPlan): the server's, never Stripe's current-plan. */
const PLAN_READ = "**/api/dashboard/me?parts=ai";

/** A student past the onboarding, on Free: the state the plans page's upgrade buttons appear in. */
async function finishedOnboarding(page: Page) {
  await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free", planKnown: true })));
}

test.beforeEach(async ({ page }) => {
  await finishedOnboarding(page);
});

const upgrade = (page: Page) => page.getByRole("button", { name: "Przejdź na Pro" });

const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_mock";
const PORTAL_URL = "https://billing.stripe.com/p/session/test_mock";
const stripePage = (target: Pick<BrowserContext, "route">) => target.route(/^https:\/\/(checkout|billing)\.stripe\.com\//, (route) => route.fulfill({ contentType: "text/html", body: "<title>Stripe</title>" }));

/** Clicks the upgrade button and answers with the tab that click opened. */
async function clickAndGetTab(page: Page, context: BrowserContext) {
  const opened = context.waitForEvent("page");
  await upgrade(page).click();
  return opened;
}

test("the button loads while the session is made, opens no tab, then an error shows a notice and frees it", async ({ page, context }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(CHECKOUT, async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: "Nie udało się otworzyć płatności." } });
  });

  await page.goto("/dashboard/settings/upgrade");
  const button = upgrade(page);
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  expect(context.pages()).toHaveLength(1);

  release();
  await expect(page.getByText("Nie udało się otworzyć płatności. Spróbuj ponownie.")).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute("aria-busy", "false");
  expect(context.pages()).toHaveLength(1);
});

test("a double click sends only the plan and period, once; no tab opens until the link arrives, then one tab opens on Stripe, with no opener and no blank page", async ({ page, context }) => {
  const bodies: unknown[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(CHECKOUT, async (route) => {
    bodies.push(route.request().postDataJSON());
    await held;
    await route.fulfill({ json: { url: CHECKOUT_URL } });
  });
  await stripePage(context);

  await page.goto("/dashboard/settings/upgrade?period=yearly");
  const urls: string[] = [];
  context.on("page", (tab) => {
    urls.push(tab.url());
    tab.on("framenavigated", (frame) => urls.push(frame.url()));
  });
  await upgrade(page).dblclick();
  await expect(upgrade(page)).toHaveAttribute("aria-busy", "true");
  expect(context.pages()).toHaveLength(1);
  const opened = context.waitForEvent("page");
  release();
  const tab = await opened;
  await tab.waitForURL("https://checkout.stripe.com/**");
  expect(bodies).toEqual([{ plan: "pro", period: "yearly" }]);
  expect(context.pages()).toHaveLength(2);
  expect(urls.filter((url) => !url.startsWith("https://checkout.stripe.com/"))).toEqual([]);
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  expect(page.url()).toContain("/dashboard/settings/upgrade");
  await expect(upgrade(page)).toBeEnabled();
  await expect(upgrade(page)).toHaveAttribute("aria-busy", "false");
});

test("a blocked tab falls back to this tab, so the purchase isn't lost", async ({ page, context }) => {
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.route(CHECKOUT, (route) => route.fulfill({ json: { url: CHECKOUT_URL } }));
  await stripePage(context);
  await page.goto("/dashboard/settings/upgrade");
  await upgrade(page).click();
  await page.waitForURL("https://checkout.stripe.com/**");
  expect(context.pages()).toHaveLength(1);
});

test("refuses to follow a URL that is not Stripe's, and opens no tab", async ({ page, context }) => {
  await page.route(CHECKOUT, (route) => route.fulfill({ json: { url: "https://example.com/phish" } }));
  await page.goto("/dashboard/settings/upgrade");
  await upgrade(page).click();
  await expect(page.getByText("Nie udało się otworzyć płatności. Spróbuj ponownie.")).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  expect(new URL(page.url()).host).toBe(new URL(test.info().project.use.baseURL!).host);
});

test("a signed-out student goes to the login in this tab, and comes back to the plans", async ({ page, context }) => {
  await page.route(CHECKOUT, (route) => route.fulfill({ status: 401, json: { error: "x" } }));
  await page.goto("/dashboard/settings/upgrade");
  await upgrade(page).click();
  await page.waitForURL("**/login?next=/dashboard/settings/upgrade");
  expect(context.pages()).toHaveLength(1);
});

test("an active subscription the page didn't know of goes to the portal's plan switch", async ({ page, context }) => {
  let body: unknown;
  await page.route(CHECKOUT, (route) => route.fulfill({ status: 409, json: { error: "x", owner: "user" } }));
  await page.route("**/api/stripe/sync", (route) => route.fulfill({ json: { result: "synced", change: null } }));
  await page.route("**/api/stripe/create-portal-session", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { url: PORTAL_URL } });
  });
  await stripePage(context);
  await page.goto("/dashboard/settings/upgrade");
  await upgrade(page).click();
  await page.waitForURL("https://billing.stripe.com/**");
  expect(body).toEqual({ flow: "update" });
});

test("someone else's subscription under the same e-mail shows the server's line and opens nothing", async ({ page, context }) => {
  const error = "Na ten adres e-mail jest już aktywna subskrypcja. Napisz do nas: pomoc@examax.app.";
  await page.route(CHECKOUT, (route) => route.fulfill({ status: 409, json: { error, owner: "unknown" } }));
  await page.goto("/dashboard/settings/upgrade");
  await upgrade(page).click();
  await expect(page.getByText(error)).toBeVisible();
  expect(context.pages()).toHaveLength(1);
});

test("coming back to the plans page after opening checkout refreshes the plan, and focus asks nothing before that", async ({ page, context }) => {
  let asked = 0;
  let plan: string | null = null;
  await page.route(PLAN_READ, async (route) => {
    asked += 1;
    await route.fulfill({ json: { plan, ai: null } });
  });
  await page.route(CHECKOUT, (route) => route.fulfill({ json: { url: CHECKOUT_URL } }));
  await stripePage(context);
  const focus = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await page.goto("/dashboard/settings/upgrade");
  await expect(upgrade(page)).toBeEnabled();
  await expect.poll(() => asked).toBeGreaterThan(0);
  const before = asked;
  await focus();
  await page.waitForTimeout(200);
  expect(asked).toBe(before);

  const tab = await clickAndGetTab(page, context);
  await tab.waitForURL("https://checkout.stripe.com/**");
  plan = "pro";
  await focus();
  await expect(upgrade(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Przejdź na Max" })).toBeVisible();
});

test.describe("managing a plan from the billing page", () => {
  const PORTAL = "**/api/stripe/create-portal-session";

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true })));
    await page.goto("/dashboard/settings/billing");
  });
  const end = (page: Page) => page.getByRole("button", { name: "Zarządzaj subskrypcją" });

  test("goes to the portal's home in this tab, with only that in the request", async ({ page, context }) => {
    let body: string | null = "unset";
    await page.route(PORTAL, async (route) => {
      body = route.request().postData();
      await route.fulfill({ json: { url: PORTAL_URL } });
    });
    await stripePage(page);
    await end(page).click();
    await page.waitForURL("https://billing.stripe.com/**");
    expect(body).toBe(JSON.stringify({ flow: "home" }));
    expect(context.pages()).toHaveLength(1);
  });

  for (const status of [404, 401])
    // No customer or no account: nothing to manage. The plan has one writer, the server (E5), so no local "end plan" dialog.
    test(`a ${status} says there is no subscription to manage, and changes no plan`, async ({ page }) => {
      await page.route(PORTAL, (route) => route.fulfill({ status, json: { error: "x" } }));
      await end(page).click();
      await expect(page.getByText("Nie masz aktywnej subskrypcji. Nowy plan wybierzesz w „Ulepsz plan”.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible();
    });

  test("an error shows a notice", async ({ page }) => {
    await page.route(PORTAL, (route) => route.fulfill({ status: 500, json: { error: "x" } }));
    await end(page).click();
    await expect(page.getByText("Nie udało się otworzyć ustawień płatności. Spróbuj ponownie.")).toBeVisible();
  });

  test("refuses to follow a URL that is not Stripe's", async ({ page }) => {
    await page.route(PORTAL, (route) => route.fulfill({ json: { url: "https://example.com/phish" } }));
    await end(page).click();
    await expect(page.getByText("Nie udało się otworzyć ustawień płatności. Spróbuj ponownie.")).toBeVisible();
  });
});

test.describe("the plan Stripe reports", () => {
  const PLAN = PLAN_READ;
  const stored = (page: Page) => page.evaluate(() => JSON.parse(window.localStorage.getItem("examax:dashboard:v1") ?? "{}").plan);

  test("a Pro subscription shows Pro as the current plan, not Free", async ({ page }) => {
    await page.route(PLAN, (route) => route.fulfill({ json: { plan: "pro", ai: null } }));
    await page.goto("/dashboard/settings/upgrade");
    await expect(upgrade(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Przejdź na Max" })).toBeVisible();
    await expect.poll(() => stored(page)).toBe("pro");
  });

  test("a cancelled subscription goes back to Free", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true })));
    await page.route(PLAN, (route) => route.fulfill({ json: { plan: "free", ai: null } }));
    await page.goto("/dashboard/settings/billing");
    await expect(page.getByRole("heading", { name: "Plan Free" })).toBeVisible();
  });

  for (const [name, fulfil] of [["no plan", { json: { plan: null, ai: null } }], ["signed out", { status: 401, json: { error: "x" } }]] as const)
    test(`${name} leaves the preview's plan alone`, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true })));
      await page.route(PLAN, (route) => route.fulfill(fulfil));
      await page.goto("/dashboard/settings/billing");
      await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();
    });
});

test("a confirmed return says the payment was taken, offers the portal and clears the URL", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(STATUS, async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { confirmed: true } });
  });
  await page.goto("/dashboard/settings/billing?session_id=cs_test_mock");
  await expect(page.getByRole("heading", { name: "Płatność przyjęta" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zarządzaj subskrypcją" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ulepsz", exact: true })).toHaveCount(0);
  expect(new URL(page.url()).search).toBe("");
  expect(bodies).toEqual([{ sessionId: "cs_test_mock" }]);
});

test("back from Ulepsz plan, a check that keeps failing says so, keeps the address, and can be tried again", async ({ page }) => {
  let failing = true;
  await page.route(STATUS, (route) => (failing ? route.fulfill({ status: 500, json: { confirmed: false } }) : route.fulfill({ json: { confirmed: true } })));
  await page.goto("/dashboard/settings/billing?session_id=cs_test_mock");
  await expect(page.getByText("Nie możemy jeszcze potwierdzić płatności. Sprawdzimy to ponownie.")).toBeVisible({ timeout: 30_000 });
  expect(new URL(page.url()).search).toBe("?session_id=cs_test_mock");
  failing = false;
  await page.getByRole("button", { name: "Sprawdź ponownie" }).click();
  await expect(page.getByRole("heading", { name: "Płatność przyjęta" })).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("someone else's session shows no notice, and still clears the URL", async ({ page }) => {
  let answered = false;
  await page.route(STATUS, async (route) => {
    await route.fulfill({ json: { confirmed: false } });
    answered = true;
  });
  await page.goto("/dashboard/settings/billing?session_id=cs_test_other");
  await expect.poll(() => answered).toBe(true);
  await expect.poll(() => new URL(page.url()).search).toBe("");
  await expect(page.getByText("Płatność przyjęta")).toHaveCount(0);
});

test("a plain visit to the billing page asks nothing", async ({ page }) => {
  let asked = false;
  await page.route(STATUS, async (route) => {
    asked = true;
    await route.abort();
  });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText("Plan Free")).toBeVisible();
  expect(asked).toBe(false);
});
