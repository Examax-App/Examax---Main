import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * E4 (1 Dec 2026): an arrival after sign-in paints ONE arrival screen at most, then the destination. Never a dashboard
 * skeleton (anything aria-busy) or the sidebar before the onboarding, and never a skeleton before Start. On a throttled line (400 ms, 1.5 Mbps: slow 3G's latency; its bandwidth can't carry the unminified dev bundles), so
 * the in-between states last long enough to be caught. E4_FRAMES=<dir> saves the screencast's frames there.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const KEY = "examax:dashboard:v1";

/** Everything painted on the way, in order: the arrival screen, a skeleton, the sidebar, the destination. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __arrival: string[] }).__arrival = seen;
    const note = (kind: string) => seen[seen.length - 1] !== kind && seen.push(kind);
    const look = () => {
      if (document.querySelector(".entry-screen")) note("entry");
      if (document.querySelector('[aria-busy="true"]')) note("skeleton");
      if (document.querySelector('nav[aria-label="Panel Examax"]')) note("sidebar");
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true });
    document.addEventListener("DOMContentLoaded", look);
  });
}

async function slow3g(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (1500 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  return cdp;
}

async function record(cdp: CDPSession, name: string) {
  const dir = process.env.E4_FRAMES;
  if (!dir) return async () => undefined;
  mkdirSync(dir, { recursive: true });
  let count = 0;
  const started = Date.now();
  cdp.on("Page.screencastFrame", async ({ data, sessionId }) => {
    count += 1;
    writeFileSync(`${dir}/${name}-${String(count).padStart(5, "0")}-${Date.now() - started}ms.png`, Buffer.from(data, "base64"));
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined);
  });
  await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  return async () => {
    await cdp.send("Page.stopScreencast").catch(() => undefined);
  };
}

for (const dark of [false, true]) {
  const theme = dark ? "dark" : "light";

  test(`a new account: the arrival screen, then the onboarding, nothing else (${theme})`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "frames and throttling through Chromium's CDP");
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
    // A returning dark account: the shell mirrored its choice into the cookie the server draws the arrival screen with.
    if (dark) await page.context().addCookies([{ name: "examax-theme", value: "dark", url: "http://localhost:3000/dashboard" }]);
    await watch(page);
    if (dark) await page.addInitScript((key) => location.pathname.startsWith("/dashboard") && !localStorage.getItem(key) && localStorage.setItem(key, JSON.stringify({ settings: { appearance: "dark" } })), KEY);
    const cdp = await slow3g(page);
    const stop = await record(cdp, `pending-${theme}`);
    await page.goto("/dashboard/enter");
    await page.waitForURL(/\/dashboard\/onboarding/, { timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 120_000 });
    await page.waitForTimeout(400);
    await stop();
    const seen = await page.evaluate(() => (window as unknown as { __arrival: string[] }).__arrival);
    expect(seen.filter((kind) => kind === "skeleton" || kind === "sidebar"), `painted on the way: ${seen.join(" → ")}`).toEqual([]);
    expect(seen.filter((kind) => kind === "entry").length).toBeLessThanOrEqual(1);
  });

  test(`an onboarded account: the arrival screen, then Start, no skeleton first (${theme})`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "frames and throttling through Chromium's CDP");
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
    // A returning dark account: the shell mirrored its choice into the cookie the server draws the arrival screen with.
    if (dark) await page.context().addCookies([{ name: "examax-theme", value: "dark", url: "http://localhost:3000/dashboard" }]);
    await watch(page);
    await page.addInitScript(
      ({ key, dark }) => location.pathname.startsWith("/dashboard") && !localStorage.getItem(key) && localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free", settings: { appearance: dark ? "dark" : "light" } })),
      { key: KEY, dark },
    );
    const cdp = await slow3g(page);
    const stop = await record(cdp, `onboarded-${theme}`);
    await page.goto("/dashboard/enter");
    await page.waitForURL(/\/dashboard$/, { timeout: 120_000 });
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 120_000 });
    await page.waitForTimeout(400);
    await stop();
    const seen = await page.evaluate(() => (window as unknown as { __arrival: string[] }).__arrival);
    // The arrival screen (at most once) comes before the sidebar; no skeleton ever comes before the sidebar.
    const sidebarAt = seen.indexOf("sidebar");
    expect(seen.slice(0, sidebarAt).filter((kind) => kind === "skeleton"), `painted on the way: ${seen.join(" → ")}`).toEqual([]);
    expect(seen.filter((kind) => kind === "entry").length).toBeLessThanOrEqual(1);
  });
}
