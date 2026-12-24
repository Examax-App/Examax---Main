import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { test } from "./fixtures";
import { devClient } from "@/scripts/cke/env";

/*
 * Brief P2 (9 Dec 2026): push heals itself when the browser's subscription dies. As the dev student on localhost, in
 * Chromium; as in n4-push, only PushManager is faked (headless Chromium reaches no push service). The worker, our
 * subscribe route and the push_subscriptions rows are real; every made-up endpoint is removed afterwards.
 *
 *   1. The load check (lib/dashboard/push.ts healPush): permission granted and a push switch on → this browser's
 *      subscription is kept on the server, made anew when the browser has none. Nothing is asked.
 *   4. public/sw.js's pushsubscriptionchange: the replacement is subscribed and posted to /api/notify/subscribe.
 */

const RUN = Date.now();
const DEAD = `https://fcm.googleapis.com/fcm/send/p2-dead-${RUN}`;
const LIVE = `https://fcm.googleapis.com/fcm/send/p2-live-${RUN}`;
const FRESH = `https://fcm.googleapis.com/fcm/send/p2-fresh-${RUN}`;
const ROTATED = `https://fcm.googleapis.com/fcm/send/p2-rotated-${RUN}`;
const KEYS = { p256dh: `B${"A".repeat(86)}`, auth: "x".repeat(22) };

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const held = async (endpoint: string) => {
  const { data } = await db().from("push_subscriptions").select("id").eq("endpoint", endpoint);
  return data?.length ?? 0;
};

/**
 * The browser's push subscription, faked at PushManager only: `existing` is what getSubscription answers before any
 * subscribe (null: none), `fresh` what a subscribe makes. Kept in localStorage so a navigation keeps it.
 */
async function fakePushService(page: Page, existing: string | null, fresh: string) {
  await page.addInitScript(
    ({ existing, fresh, keys }) => {
      const KEY = "p2:subscription";
      if (existing && !sessionStorage.getItem("p2:started")) localStorage.setItem(KEY, existing);
      sessionStorage.setItem("p2:started", "1");
      const make = (endpoint: string) => ({
        endpoint,
        expirationTime: null,
        options: { userVisibleOnly: true },
        getKey: () => null,
        toJSON: () => ({ endpoint, expirationTime: null, keys }),
        unsubscribe: async () => {
          localStorage.removeItem(KEY);
          return true;
        },
      });
      // Headless Chromium reads Notification.permission as "denied" even when the context granted it (see n4-push).
      Object.defineProperty(Notification, "permission", { get: () => "granted" });
      // Asking would be a bug here: the load check never asks.
      Notification.requestPermission = async () => {
        (window as unknown as { p2Asked?: boolean }).p2Asked = true;
        return "granted";
      };
      PushManager.prototype.subscribe = async function () {
        localStorage.setItem(KEY, fresh);
        return make(fresh) as unknown as PushSubscription;
      };
      PushManager.prototype.getSubscription = async function () {
        const endpoint = localStorage.getItem(KEY);
        return (endpoint ? make(endpoint) : null) as unknown as PushSubscription | null;
      };
    },
    { existing, fresh, keys: KEYS },
  );
}

/** The dashboard as the dev student, onboarding done, with Ogłoszenia's push switch on (the others off). */
async function seedSwitchOn(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("p2:seeded")) return;
    sessionStorage.setItem("p2:seeded", "1");
    const off = { email: false, push: false };
    const notifications = { verification: off, practice: off, progress: off, reminders: off, features: off, announcements: { email: false, push: true } };
    window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true, settings: { notifications } }));
  });
}

test.describe("push heals itself", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ permissions: ["notifications"] });
  test.beforeEach(async ({ browserName }) => {
    test.skip(browserName !== "chromium" || Boolean(process.env.E2E_BASE_URL), "Chromium on the local dev server");
  });
  test.afterAll(async () => {
    await db().from("push_subscriptions").delete().in("endpoint", [DEAD, LIVE, FRESH, ROTATED]);
  });

  test("the server holds a dead endpoint, the browser a live one: one load keeps the live one", async ({ page, request, baseURL }) => {
    // The dead one, as the server held it before the browser's subscription rotated.
    const seeded = await request.post("/api/notify/subscribe", { data: { endpoint: DEAD, keys: KEYS }, headers: { origin: new URL(baseURL!).origin } });
    expect(seeded.status()).toBe(201);
    expect(await held(LIVE)).toBe(0);

    await seedSwitchOn(page);
    await fakePushService(page, LIVE, FRESH);
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith("/api/notify/subscribe") && req.method() === "POST") posts.push((req.postDataJSON() as { endpoint: string }).endpoint);
    });
    await page.goto("/dashboard");
    await expect.poll(() => held(LIVE), { timeout: 30_000 }).toBe(1);
    expect(posts).toEqual([LIVE]);
    expect(await page.evaluate(() => (window as unknown as { p2Asked?: boolean }).p2Asked ?? false)).toBe(false);
    console.log(`[p2] load-time resubscribe: POST /api/notify/subscribe ${LIVE} → push_subscriptions rows ${await held(LIVE)}`);

    // A reload in the same tab doesn't post again (the endpoint is remembered for the tab's session).
    await page.reload();
    await page.waitForTimeout(3000);
    expect(posts).toEqual([LIVE]);
  });

  test("the browser has none, permission granted and a switch on: a load subscribes and posts", async ({ page }) => {
    await seedSwitchOn(page);
    await fakePushService(page, null, FRESH);
    await page.goto("/dashboard");
    await expect.poll(() => held(FRESH), { timeout: 30_000 }).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem("p2:subscription"))).toBe(FRESH);
    expect(await page.evaluate(() => (window as unknown as { p2Asked?: boolean }).p2Asked ?? false)).toBe(false);
    await page.goto("/dashboard/settings/notifications");
    await expect(page.getByRole("switch", { name: "Ogłoszenia: push" })).toHaveAttribute("aria-checked", "true", { timeout: 30_000 });
  });

  test("the worker's pushsubscriptionchange subscribes again with the old key and posts the new one", async ({ page, context }) => {
    await seedSwitchOn(page);
    await fakePushService(page, FRESH, FRESH);
    await page.goto("/dashboard");
    const worker = context.serviceWorkers().find((candidate) => candidate.url().endsWith("/sw.js")) ?? (await context.waitForEvent("serviceworker"));
    const key = await worker.evaluate(async ({ endpoint, keys }) => {
      type Scope = { registration: { pushManager: { subscribe: (options: PushSubscriptionOptionsInit) => Promise<unknown> } }; dispatchEvent: (event: Event) => boolean };
      const scope = self as unknown as Scope;
      let asked: number[] | null = null;
      scope.registration.pushManager.subscribe = async (options) => {
        asked = Array.from(new Uint8Array(options.applicationServerKey as ArrayBuffer));
        return { endpoint, toJSON: () => ({ endpoint, keys }) };
      };
      const pending: Promise<unknown>[] = [];
      const oldSubscription = { endpoint: "https://fcm.googleapis.com/fcm/send/old", options: { userVisibleOnly: true, applicationServerKey: new Uint8Array([4, 1, 2, 3]).buffer } };
      scope.dispatchEvent(Object.assign(new Event("pushsubscriptionchange"), { oldSubscription, newSubscription: null, waitUntil: (work: Promise<unknown>) => pending.push(work) }));
      await Promise.all(pending);
      return asked;
    }, { endpoint: ROTATED, keys: KEYS });
    expect(key).toEqual([4, 1, 2, 3]);
    await expect.poll(() => held(ROTATED), { timeout: 15_000 }).toBe(1);
  });
});
