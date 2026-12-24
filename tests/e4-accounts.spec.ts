import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * E4 (1 Dec 2026): the dashboard acts for the signed-in account only (lib/dashboard/data/account.server.ts). Signed out,
 * every page is the site's own 404 and every route an empty 404, without touching examax-dev; the onboarding opens for
 * a new student and a finished one can't be sent back into it. Two accounts' isolation is proven in pgTAP
 * (supabase/tests/database/e4_accounts.test.sql): Main accounts can't be made from a test (production auth).
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const KEY = "examax:dashboard:v1";

test.describe("signed out", () => {
  test.use({ devStudent: false });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "routing checks, once");
  });

  test("every dashboard page is the site's own 404, and nothing of the dashboard is ever attached", async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __seen: string[] }).__seen = seen;
      new MutationObserver(() => {
        if (document.querySelector('nav[aria-label="Panel Examax"], .entry-screen, [aria-busy="true"]')) seen.push("dashboard");
      }).observe(document, { subtree: true, childList: true });
    });
    const reference = await page.goto("/this-does-not-exist");
    const title = await page.title();
    expect(reference?.status()).toBe(404);
    for (const path of ["/dashboard", "/dashboard/settings", "/dashboard/dev-error", "/dashboard/dev-loading", "/dashboard/onboarding", "/dashboard/enter"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      expect(page.url(), `${path} stays put: no redirect`).toContain(path);
      expect(await page.title(), path).toBe(title);
      expect(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen), path).toEqual([]);
    }
  });

  test("every dashboard route is an empty 404", async ({ request }) => {
    const same = { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" };
    const gets = ["/api/dashboard/me", "/api/dashboard/session", "/api/dashboard/account", "/api/dashboard/practice/usage", "/api/dashboard/simulations/usage", "/api/dashboard/papers", "/api/notify/inbox"];
    for (const path of gets) {
      const response = await request.get(path, { headers: same });
      expect(response.status(), path).toBe(404);
      expect(await response.json(), path).toEqual({});
    }
    const posts: Array<[string, unknown]> = [["/api/dashboard/questions", { subject: "math", count: 5 }], ["/api/notify/subscribe", { endpoint: "https://push.example/x", keys: { p256dh: "k".repeat(40), auth: "a".repeat(16) } }]];
    for (const [path, data] of posts) expect((await request.post(path, { headers: { ...same, "content-type": "application/json" }, data })).status(), path).toBe(404);
  });

  test("the dev student cookie is ignored off localhost", async ({ request }) => {
    const response = await request.get("/api/dashboard/me", { headers: { host: "examax.test", cookie: "examax-dev-student=1", "sec-fetch-site": "same-origin" } });
    expect(response.status()).not.toBe(200);
  });
});

test.describe("write routes", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "HTTP checks, once");
  });

  test("refuse another site", async ({ request }) => {
    for (const path of ["/api/dashboard/questions", "/api/dashboard/attempts", "/api/dashboard/hints"]) {
      const response = await request.post(path, { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: {} });
      expect(response.status(), path).toBe(403);
    }
  });
});

test.describe("onboarding routing", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "routing checks, once");
  });

  test("a new student lands in the onboarding", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL(/\/dashboard\/onboarding$/);
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible();
  });

  test("a finished student opening the onboarding goes to Start", async ({ page }) => {
    await page.addInitScript((key) => {
      if (location.pathname.startsWith("/dashboard") && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free" }));
    }, KEY);
    await page.goto("/dashboard/onboarding");
    await page.waitForURL(/\/dashboard$/);
  });
});

test.describe("an account that changes under an open tab", () => {
  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "routing checks, once");
    await page.addInitScript((key) => {
      if (location.pathname.startsWith("/dashboard") && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free" }));
    }, KEY);
  });

  const comeBack = (page: import("@playwright/test").Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  test("a session that ended goes to /login with this page as next, and keeps the data", async ({ page, context }) => {
    await page.goto("/dashboard/training");
    await expect(page.locator("main")).toBeVisible();
    await context.clearCookies();
    await comeBack(page);
    await page.waitForURL(/\/login\?next=%2Fdashboard%2Ftraining/);
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).not.toBeNull();
  });

  test("an account deleted elsewhere releases this browser's data, then /auth/deleted sends it home", async ({ page }) => {
    await page.goto("/dashboard/training");
    await expect(page.locator("main")).toBeVisible();
    await page.route("**/api/dashboard/session", (route) => route.fulfill({ status: 401, json: { code: "EX401", message: "account_deleted" } }));
    await comeBack(page);
    // /auth/deleted signs out and lands on the home page (2 Dec 2026; /account-deleted waits for admin removals).
    await page.waitForURL((url) => url.pathname === "/");
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("examax:") && key !== "examax:dashboard:sync"))).toEqual([]);
  });

  test("a sign-out noticed in one tab moves the other tab to /login", async ({ page, context }) => {
    await page.goto("/dashboard/training");
    const other = await context.newPage();
    await other.goto("/dashboard/progress");
    await expect(other.locator("main")).toBeVisible();
    await context.clearCookies();
    await comeBack(page);
    await page.waitForURL(/\/login/);
    await other.waitForURL(/\/login\?next=%2Fdashboard%2Fprogress/);
  });
});

/* ── The onboarding's reminders and passkey steps (E4, 2 Dec) ── */

/** Walks a new student to "Przypominać Ci o nauce?" the shortest way (the eighth-grade exam, everything else skipped). */
async function toReminders(page: import("@playwright/test").Page) {
  await page.goto("/dashboard/onboarding");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Jan");
  await page.getByLabel("Wiek").fill("14");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
}

/**
 * The browser's answer to the permission prompt. The prompt itself can't be clicked from a test, and headless
 * Chromium has no push service, so the permission and the subscription are stand-ins; the subscription still goes to
 * the app's own POST /api/notify/subscribe (answered here, so the dev student's rows stay untouched).
 */
async function browserAnswers(page: import("@playwright/test").Page, answer: NotificationPermission, start: NotificationPermission = "default") {
  await page.addInitScript(
    ({ answer, start }) => {
      let permission = start;
      Object.defineProperty(Notification, "permission", { get: () => permission });
      Notification.requestPermission = () => {
        if (permission === "default") permission = answer;
        return Promise.resolve(permission);
      };
      const subscription = { endpoint: "https://push.example/e4", toJSON: () => ({ endpoint: "https://push.example/e4", keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } }) };
      PushManager.prototype.subscribe = async () => subscription as unknown as PushSubscription;
      PushManager.prototype.getSubscription = async () => null;
    },
    { answer, start },
  );
  const posted: string[] = [];
  await page.route("**/api/notify/subscribe", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posted.push(route.request().postData() ?? "");
    return route.fulfill({ status: 201, json: { ok: true } });
  });
  return posted;
}

const savedReminders = (page: import("@playwright/test").Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")?.settings?.notifications?.reminders, KEY);

test.describe("onboarding reminders and passkey", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "the onboarding's steps, once");
  });

  test("push allowed: subscribes once, saves the choice, goes on by itself to the plan, with the passkey popup over it", async ({ page }) => {
    test.setTimeout(120_000);
    const posted = await browserAnswers(page, "granted");
    await toReminders(page);
    await page.getByRole("button", { name: "Włącz" }).first().click();
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toBeVisible();
    expect(posted).toHaveLength(1);
    await expect.poll(() => savedReminders(page)).toEqual({ email: false, push: true });
    // Closing the popup closes Start's one-time announcement for good.
    await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: "Może później" }).click();
    await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")?.passkeyPrompt, KEY)).toBe("done");
  });

  test("push dismissed: the popup, Zezwól asks again, Wybierz inną opcję stays on the step", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      // The first two prompts are dismissed, the third (from the popup) allowed.
      let asked = 0;
      let permission: NotificationPermission = "default";
      Object.defineProperty(Notification, "permission", { get: () => permission });
      Notification.requestPermission = () => {
        asked += 1;
        (window as unknown as { __asked: number }).__asked = asked;
        if (asked > 2) permission = "granted";
        return Promise.resolve(permission);
      };
      PushManager.prototype.subscribe = async () => ({ endpoint: "https://push.example/e4", toJSON: () => ({ endpoint: "https://push.example/e4", keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } }) }) as unknown as PushSubscription;
      PushManager.prototype.getSubscription = async () => null;
    });
    await page.route("**/api/notify/subscribe", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 201, json: { ok: true } }) : route.continue()));
    await toReminders(page);
    await page.getByRole("button", { name: "Włącz" }).first().click();
    const popup = page.getByRole("dialog", { name: "Powiadomienia są wyłączone" });
    await expect(popup).toBeVisible();
    await expect(popup.getByText("Odblokuj powiadomienia")).toHaveCount(0);
    await popup.getByRole("button", { name: "Wybierz inną opcję" }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
    await page.getByRole("button", { name: "Włącz" }).first().click();
    await expect(popup).toBeVisible();
    await popup.getByRole("button", { name: "Zezwól" }).click();
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(3);
  });

  test("push blocked: the popup says where to unblock it, and e-mail can still be picked", async ({ page }) => {
    test.setTimeout(120_000);
    await browserAnswers(page, "denied", "denied");
    await toReminders(page);
    await page.getByRole("button", { name: "Włącz" }).first().click();
    const popup = page.getByRole("dialog", { name: "Powiadomienia są wyłączone" });
    await expect(popup.getByText("Odblokuj powiadomienia w ustawieniach strony w przeglądarce.")).toBeVisible();
    await expect(popup.getByRole("button", { name: "Zezwól" })).toBeVisible();
    await popup.getByRole("button", { name: "Wybierz inną opcję" }).click();
    await page.getByRole("button", { name: "Włącz" }).nth(1).click();
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toBeVisible();
    // The store saves a beat after the change (its debounce).
    await expect.poll(() => savedReminders(page)).toEqual({ email: true, push: false });
  });

  test("a failed subscription after Allow shows a line in place, not the popup", async ({ page }) => {
    test.setTimeout(120_000);
    await browserAnswers(page, "granted");
    await page.route("**/api/notify/subscribe", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, json: { code: "EX500" } }) : route.continue()));
    await toReminders(page);
    await page.getByRole("button", { name: "Włącz" }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: "Nie udało się włączyć powiadomień." })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
  });

  test("no push in this browser: only e-mail is offered", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      delete (window as unknown as { PushManager?: unknown }).PushManager;
    });
    await toReminders(page);
    await expect(page.getByText("Powiadomienia push")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Włącz" })).toHaveCount(1);
  });

  test("the passkey popup on localhost: Dodaj closes it in one step, then the plan, and no key saved anywhere", async ({ page }) => {
    test.setTimeout(120_000);
    let registered = 0;
    await page.route("**/auth/v1/**passkey**", (route) => {
      registered += 1;
      return route.abort();
    });
    await toReminders(page);
    await page.getByRole("button", { name: "Może później" }).click();
    // F2: the full-page step is gone; the popup comes up over the plan.
    await expect(page.getByRole("heading", { name: "Zabezpiecz swoje konto" })).toHaveCount(0);
    const popup = page.getByRole("dialog", { name: "Dodaj klucz dostępu" });
    await expect(popup).toBeVisible();
    // O2 (13 Dec 2026): one screen only. Off examax.app, "Dodaj klucz dostępu" closes it like "Może później".
    await popup.getByRole("button", { name: "Dodaj klucz dostępu" }).click();
    await expect(popup).toBeHidden();
    await expect(page.getByText("Klucze dostępu działają tylko na examax.app.")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
    expect(registered).toBe(0);
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")?.security?.passkeys ?? [], KEY)).toEqual([]);
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}")?.passkeyPrompt, KEY)).toBe("done");
  });
});

/* ── One browser, two accounts (E4, 2 Dec) ── */

test.describe("another account on the same browser", () => {
  // The real load: the snapshot's user id decides whose copy the browser opens (adoptOwner). Nothing is written.
  test.use({ serverSync: true });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "routing checks, once");
  });

  test("never sees the previous account's drafts or notices; each account's own copy stays keyed to it", async ({ page }) => {
    const previous = "00000000-0000-4000-8000-0000000000aa";
    await page.addInitScript((previous) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("examax:dashboard:owner", previous);
      localStorage.setItem(`examax:dashboard:v1:${previous}`, JSON.stringify({ onboarding: "done" }));
      localStorage.setItem(`examax:dashboard:pending-settings:${previous}`, JSON.stringify({ since: new Date().toISOString(), patch: { ai_tone: "direct" } }));
      localStorage.setItem("examax:dashboard:essay-draft", "A's essay");
      localStorage.setItem("examax:dashboard:training-draft", JSON.stringify({ title: "A's builder" }));
      localStorage.setItem("examax:dashboard:notifications-read", JSON.stringify(["a-notice"]));
      localStorage.setItem("examax:ai-groups", JSON.stringify({ a: 1 }));
    }, previous);
    await page.goto("/dashboard/settings");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("examax:dashboard:owner"))).not.toBe(previous);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("examax:")));
    for (const loose of ["examax:dashboard:essay-draft", "examax:dashboard:training-draft", "examax:dashboard:notifications-read", "examax:ai-groups"]) expect(keys, loose).not.toContain(loose);
    // A's own copy and A's queued settings wait under A's id, for A only.
    expect(keys).toContain(`examax:dashboard:v1:${previous}`);
    expect(keys).toContain(`examax:dashboard:pending-settings:${previous}`);
  });
});

/* ── Settings › the photo (E4, 2 Dec): its own pending state, the toast after the server's answer ── */

test.describe("the profile photo", () => {
  test.use({ serverSync: true });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "once");
  });

  for (const [status, toast] of [
    [204, "Zdjęcie profilowe zmienione."],
    [413, "Nie udało się zapisać zdjęcia. Spróbuj ponownie."],
  ] as const) {
    test(`an upload answered ${status} ends in "${toast}", with the button busy until then`, async ({ page }) => {
      let release: () => void = () => undefined;
      const answered = new Promise<void>((resolve) => (release = resolve));
      // The dev student's real photo stays untouched: the upload is answered here, after a beat.
      await page.route("**/api/dashboard/me/avatar", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await answered;
        return route.fulfill({ status, body: status === 204 ? undefined : JSON.stringify({ code: "EX413" }) });
      });
      await page.goto("/dashboard/settings");
      const button = page.getByRole("button", { name: "Zmień zdjęcie" });
      await expect(button).toBeEnabled();
      await page.locator('input[type="file"]').setInputFiles("public/favicon-96x96.png");
      await expect(button).toBeDisabled();
      await expect(page.getByText(toast)).toHaveCount(0);
      release();
      await expect(page.getByText(toast)).toBeVisible();
      await expect(button).toBeEnabled();
    });
  }
});
