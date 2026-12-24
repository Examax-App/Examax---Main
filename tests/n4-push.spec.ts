import { expect, test as nodeTest } from "@playwright/test";
import type { Page } from "@playwright/test";
import { test } from "./fixtures";
import { pushToAll } from "@/lib/notify/pushSend";
import { devClient } from "@/scripts/cke/env";

/*
 * Brief N4 (8 Dec 2026): push, end to end on localhost, as the dev student. Headless Chromium can't reach a real push
 * service, so only `pushManager.subscribe` is faked (a subscription object with a made-up FCM endpoint); the permission,
 * the service worker (public/sw.js), our subscribe route, the push_subscriptions row, the push event, the click and the
 * unsubscribe are all real. The push sender's transport is faked for the 404/410 rule. Nothing is sent anywhere.
 */

const target = (endpoint: string) => ({ endpoint, p256dh: "k".repeat(40), auth: "a".repeat(16) });

nodeTest("the sender: 404 and 410 mark a subscription gone; other failures keep it", async () => {
  const answers: Record<string, number | null> = { "https://fcm.googleapis.com/fcm/send/ok": null, "https://fcm.googleapis.com/fcm/send/404": 404, "https://fcm.googleapis.com/fcm/send/410": 410, "https://fcm.googleapis.com/fcm/send/500": 500 };
  const seen: string[] = [];
  const result = await pushToAll(Object.keys(answers).map(target), '{"title":"t","body":"b","url":"/dashboard"}', async ({ endpoint }, payload) => {
    seen.push(`${endpoint} ${payload.length}`);
    const status = answers[endpoint];
    if (status) throw Object.assign(new Error("push service"), { statusCode: status });
  });
  expect(result.sent).toBe(1);
  expect(result.gone.sort()).toEqual(["https://fcm.googleapis.com/fcm/send/404", "https://fcm.googleapis.com/fcm/send/410"]);
  expect(seen).toHaveLength(4);
});

nodeTest("the sender: only a browser's push service is ever sent to", async () => {
  const hostile = ["https://169.254.169.254/latest", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com@evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://evil.example/fcm.googleapis.com/", "https://localhost/x"];
  const real = ["https://jmt17.google.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://db5p.notify.windows.com/w/?token=x%3d"];
  const seen: string[] = [];
  const result = await pushToAll([...hostile, ...real].map(target), "{}", async ({ endpoint }) => void seen.push(endpoint));
  expect(seen.sort()).toEqual([...real].sort());
  expect(result.gone.sort()).toEqual([...hostile].sort());
});

/** The part of the service worker's global scope the push and click checks use (the webworker lib clashes with DOM types). */
type WorkerScope = {
  registration: { showNotification: (title: string, options?: NotificationOptions) => Promise<void> };
  clients: unknown;
  dispatchEvent: (event: Event) => boolean;
};

const ENDPOINT = `https://fcm.googleapis.com/fcm/send/n4-spec-${Date.now()}`;

/** The browser's push subscription, faked at PushManager only, kept in localStorage so it survives a navigation. */
async function fakePushService(page: Page) {
  await page.addInitScript((endpoint) => {
    const KEY = "n4:subscription";
    const make = () => ({
      endpoint,
      expirationTime: null,
      options: { userVisibleOnly: true },
      getKey: () => null,
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: `B${"A".repeat(86)}`, auth: "x".repeat(22) } }),
      unsubscribe: async () => {
        localStorage.removeItem(KEY);
        return true;
      },
    });
    // Headless Chromium reads Notification.permission as "denied" even when the context granted it (the Permissions API
    // says "granted"); a real browser agrees with itself, so the page sees the granted state.
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    PushManager.prototype.subscribe = async function () {
      localStorage.setItem(KEY, "1");
      return make() as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function () {
      return (localStorage.getItem(KEY) ? make() : null) as unknown as PushSubscription | null;
    };
  }, ENDPOINT);
}

const rows = async () => {
  const { data } = await (devClient() as unknown as import("@supabase/supabase-js").SupabaseClient).from("push_subscriptions").select("id").eq("endpoint", ENDPOINT);
  return data?.length ?? 0;
};

test.describe("push in the browser", () => {
  test.use({ permissions: ["notifications"] });
  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== "chromium" || Boolean(process.env.E2E_BASE_URL), "Chromium on the local dev server");
    // Seeded once per tab, so a reload keeps the switches the test turned on.
    await page.addInitScript(() => {
      if (sessionStorage.getItem("n4:seeded")) return;
      sessionStorage.setItem("n4:seeded", "1");
      // Every push switch off: with one on and the permission granted, the dashboard's load check (P2) would subscribe
      // before this test's own click does.
      const off = { email: false, push: false };
      const notifications = { verification: off, practice: off, progress: off, reminders: off, features: off, announcements: off };
      window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true, settings: { notifications } }));
    });
    await fakePushService(page);
  });
  test.afterEach(async () => {
    // However the test ended (passed or failed), the made-up endpoint never stays on examax-dev.
    await (devClient() as unknown as import("@supabase/supabase-js").SupabaseClient).from("push_subscriptions").delete().eq("endpoint", ENDPOINT);
  });

  test("permission, subscribe, a push, its click opening the right page, then unsubscribe", async ({ page, context }) => {
    await page.goto("/dashboard/settings/notifications");
    const announcements = page.getByRole("switch", { name: "Ogłoszenia: push" });
    await expect(announcements).toHaveAttribute("aria-checked", "false", { timeout: 30_000 });

    // Subscribe: the worker registers, our route stores this browser's subscription for the dev student.
    const stored = page.waitForResponse((response) => response.url().endsWith("/api/notify/subscribe") && response.request().method() === "POST");
    await announcements.click();
    const storedResponse = await stored;
    // The status only: reading this response's body hangs in Playwright (the route answers 201 with a body it never hands over).
    expect(storedResponse.status()).toBe(201);
    await expect(announcements).toHaveAttribute("aria-checked", "true");
    await expect.poll(rows).toBe(1);

    // A push as the push service delivers it: the worker shows it with the badge and no picture.
    const worker = context.serviceWorkers().find((candidate) => candidate.url().endsWith("/sw.js")) ?? (await context.waitForEvent("serviceworker"));
    await page.reload();
    await expect(page.getByRole("switch", { name: "Ogłoszenia: push" })).toHaveAttribute("aria-checked", "true", { timeout: 30_000 });
    // Headless Chromium can't show a notification (no permission inside the worker), so showNotification is captured;
    // the push and the click are dispatched in the shape the browser gives public/sw.js, and its handlers run as they are.
    const shown = await worker.evaluate(async () => {
      const scope = self as unknown as WorkerScope & { n4Shown?: Array<{ title: string; options: NotificationOptions }> };
      scope.n4Shown = [];
      scope.registration.showNotification = async (title: string, options: NotificationOptions = {}) => void scope.n4Shown!.push({ title, options });
      const pending: Promise<unknown>[] = [];
      const payload = JSON.stringify({ title: "Test powiadomień", body: "Tak wyglądają powiadomienia z Examaksa.", url: "/dashboard/settings/appearance" });
      scope.dispatchEvent(Object.assign(new Event("push"), { data: { json: () => JSON.parse(payload), text: () => payload }, waitUntil: (work: Promise<unknown>) => pending.push(work) }));
      await Promise.all(pending);
      const [first] = scope.n4Shown;
      return first ? { title: first.title, ...first.options } : null;
    });
    expect(shown).toMatchObject({ title: "Test powiadomień", body: "Tak wyglądają powiadomienia z Examaksa.", badge: "/notification-badge.png", data: { url: "/dashboard/settings/appearance" }, lang: "pl" });
    expect(shown).not.toHaveProperty("icon");
    expect(shown).not.toHaveProperty("image");

    // Its click: the open Examax tab goes to the notice's page.
    const clicked = await worker.evaluate(async () => {
      const scope = self as unknown as WorkerScope;
      const pending: Promise<unknown>[] = [];
      let closed = false;
      const notification = { data: { url: "/dashboard/settings/appearance" }, close: () => (closed = true) };
      scope.dispatchEvent(Object.assign(new Event("notificationclick"), { notification, waitUntil: (work: Promise<unknown>) => pending.push(work) }));
      // focus() is allowed only inside a real click; the navigation before it is what the test checks.
      await Promise.allSettled(pending);
      return closed;
    });
    expect(clicked).toBe(true);
    await page.waitForURL("**/dashboard/settings/appearance", { timeout: 15_000 });

    // Unsubscribe: every push switch off, and the subscription leaves this browser and the server.
    await page.goto("/dashboard/settings/notifications");
    await expect(page.getByRole("switch", { name: "Ogłoszenia: push" })).toHaveAttribute("aria-checked", "true", { timeout: 30_000 });
    for (const sw of await page.getByRole("switch", { name: /: push$/ }).all()) {
      if ((await sw.getAttribute("aria-checked")) === "true" && (await sw.isEnabled())) await sw.click();
    }
    await page.waitForTimeout(2000);
    await expect.poll(rows, { timeout: 15_000 }).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("n4:subscription"))).toBeNull();
  });
});
