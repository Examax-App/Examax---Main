import { test as base, expect } from "@playwright/test";

/**
 * Every browser test also fails on an uncaught error in the page.
 *
 * And a test's own `page.goto` first waits until the app has no router request (`?_rsc=`) in flight. The app's client
 * navigations keep streaming their RSC payload after the page has painted; a test that navigates away mid-stream makes
 * WebKit reject the cancelled fetch ("Load failed"), which Next reports as an uncaught page error. That was the webkit
 * flake of 21 Nov: an artefact of the test cutting the app off, not a fault a student can meet in the same way.
 */
const DEV_COOKIE = (baseURL: string) => ({ name: "examax-dev-student", value: "1", url: baseURL });

export const test = base.extend<{ noPageErrors: void; settledGoto: void; serverSync: boolean; syncSwitch: void; noPaidAi: void; devStudent: boolean; devStudentCookie: void }>({
  /**
   * The dashboard acts for the signed-in account (E4). Tests act as the fixed dev test student instead, through the
   * dev-only cookie lib/dashboard/data/account.server.ts honours on localhost, set in the storage state so the browser
   * and the `request` fixture both carry it; `test.use({ devStudent: false })` runs signed out, as a visitor would.
   */
  devStudent: [true, { option: true }],
  devStudentCookie: [
    async ({ context, devStudent, baseURL }, provide) => {
      if (devStudent && baseURL) await context.addCookies([DEV_COOKIE(baseURL)]);
      await provide();
    },
    { auto: true },
  ],
  request: async ({ playwright, baseURL, devStudent }, provide) => {
    const request = await playwright.request.newContext({ baseURL, storageState: devStudent && baseURL ? { cookies: [{ ...DEV_COOKIE(baseURL), domain: new URL(baseURL).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const }], origins: [] } : undefined });
    await provide(request);
    await request.dispose();
  },
  /**
   * The dashboard's write-through to examax-dev (lib/dashboard/sync.ts) is off in every test unless the test asks for it
   * (`test.use({ serverSync: true })`): tests seed the browser's store and must not write the dev student's rows, and
   * the server's plan and simulation usage don't override what they seed.
   */
  serverSync: [false, { option: true }],
  syncSwitch: [
    async ({ page, serverSync }, provide) => {
      if (!serverSync) {
        await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:sync", "off"));
        // The dev student's plan and Arkusze (/simulations/usage) stay out too: the test's seeded plan and its own
        // sittings decide, as without the dev backend (the route answers null then). One shared dev student can't
        // hold every test's plan at once.
        await page.route("**/api/dashboard/simulations/usage", (route) => route.fulfill({ json: null }));
        // Likewise Zadania dziś (/practice/usage): the seeded practices are counted, not the dev student's.
        await page.route("**/api/dashboard/practice/usage", (route) => route.fulfill({ json: null }));
        // And the mistakes "Powtórz błędy" reviews (/practice/mistakes, brief L): the seeded answers decide.
        await page.route("**/api/dashboard/practice/mistakes**", (route) => route.fulfill({ json: null }));
        // And the plan the app follows (/me?parts=ai, its one plan read, E5): the seeded plan stands.
        await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ json: null }));
      }
      await provide();
    },
    { auto: true },
  ],
  /**
   * No test reaches the real model (AI1, 15 Dec 2026): `.env.local` has a gateway key, so a message sent from a page
   * would be a paid call. Pages are told the tutor is unavailable, as without a key, unless the test asks for
   * the scripted model (the cookie examax-ai-test, read only here: the route's default in development, 22 Dec 2026) or
   * routes the tutor itself (a page's own route goes before this one). The real model's cookie is never let through.
   */
  noPaidAi: [
    async ({ context }, provide) => {
      await context.route("**/api/dashboard/tutor", async (route) => {
        const cookies = (await route.request().allHeaders()).cookie ?? "";
        if (/(?:^|;\s*)examax-ai-test=1(?:;|$)/.test(cookies) && !cookies.includes("examax-ai-real=")) return route.continue();
        const probe = (route.request().postData() ?? "").includes('"probe"');
        return route.fulfill(probe ? { json: { available: false } } : { status: 503, json: { code: "EX503", message: "ai_unavailable" } });
      });
      await provide();
    },
    { auto: true },
  ],
  settledGoto: [
    async ({ page }, provide) => {
      const pending = new Set<import("@playwright/test").Request>();
      const rsc = (request: import("@playwright/test").Request) => request.url().includes("_rsc=");
      page.on("request", (request) => rsc(request) && pending.add(request));
      page.on("requestfinished", (request) => pending.delete(request));
      page.on("requestfailed", (request) => pending.delete(request));
      const goto = page.goto.bind(page);
      page.goto = async (...args: Parameters<typeof goto>) => {
        await expect.poll(() => pending.size, { message: "the app's router requests settle before the test navigates" }).toBe(0);
        return goto(...args);
      };
      await provide();
    },
    { auto: true },
  ],
  noPageErrors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => {
        /* Sanity's live-update stream only allows origins on its CORS list; pages render without it. */
        if (!error.message.includes("/data/live/events")) errors.push(error.message);
      });
      await provide();
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
