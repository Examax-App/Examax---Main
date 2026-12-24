import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * F0 (2 Dec 2026): the way in never loops. A user's real account reloaded without end when the server (onboarding
 * pending) and the browser's copy (done) disagreed. Now a third automatic move inside 10 s — on the server's entry or in
 * the tab — stops on one calm page, "Nie udało się wczytać konta.", with Spróbuj ponownie and Wyloguj się.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const KEY = "examax:dashboard:v1";
const FAILURE = "Nie udało się wczytać konta.";

test("the entry route stops a loop on the failure page instead of redirecting again", async ({ page, request }) => {
  test.setTimeout(120_000);
  // A fresh count, then two entries as a loop would make them.
  expect((await request.get("/dashboard/enter?retry=1", { maxRedirects: 0 })).status()).toBe(307);
  expect((await request.get("/dashboard/enter", { maxRedirects: 0 })).status()).toBe(307);
  const third = await request.get("/dashboard/enter", { maxRedirects: 0 });
  expect(third.status()).toBe(307);
  expect(third.headers().location).toMatch(/\/dashboard$/);
  expect(third.headers()["set-cookie"]).toContain("examax-entry-failed=1");

  // In a browser: the third entry inside 10 s lands on the failure page, and nowhere else.
  const navigations: string[] = [];
  // Full-page loads only (a document request), not the router's own history updates.
  page.on("request", (request) => request.isNavigationRequest() && request.frame() === page.mainFrame() && navigations.push(new URL(request.url()).pathname));
  // Each lands as a loop would; the page may already be moving on when the next starts.
  for (const path of ["/dashboard/enter?retry=1", "/dashboard/enter", "/dashboard/enter"]) await page.goto(path, { waitUntil: "commit" }).catch(() => undefined);
  await expect(page.getByRole("heading", { name: FAILURE })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wyloguj się" })).toBeVisible();
  const before = navigations.length;
  await page.waitForTimeout(3000);
  expect(navigations.slice(before), "nothing moves the page once it stopped").toEqual([]);

  // Spróbuj ponownie starts the count again and opens the panel.
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByRole("heading", { name: FAILURE })).toBeHidden({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/dashboard(\/onboarding)?$/);
});

test("the tab stops its own redirect loop: at most two automatic moves, then the failure page", async ({ page }) => {
  test.setTimeout(120_000);
  // A browser copy that sends Start to the onboarding, and two moves already made in the last seconds (a loop's history).
  await page.addInitScript((key) => {
    if (!location.pathname.startsWith("/dashboard")) return;
    localStorage.setItem(key, JSON.stringify({ onboarding: "pending" }));
    sessionStorage.setItem("examax:dashboard:hops", JSON.stringify([Date.now() - 2000, Date.now() - 1000]));
  }, KEY);
  const navigations: string[] = [];
  page.on("framenavigated", (frame) => frame === page.mainFrame() && navigations.push(new URL(frame.url()).pathname));
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: FAILURE })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  expect(navigations.filter((path) => path.startsWith("/dashboard")).length, "navigations").toBeLessThanOrEqual(2);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("without a loop the tab still moves once: Start to the onboarding for a pending copy", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript((key) => location.pathname.startsWith("/dashboard") && !localStorage.getItem(key) && localStorage.setItem(key, JSON.stringify({ onboarding: "pending" })), KEY);
  await page.goto("/dashboard/enter?retry=1");
  await page.waitForURL(/\/dashboard\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: FAILURE })).toHaveCount(0);
});

test("Wyloguj się goes straight to the landing page: no 404, no account-deleted frame on the way", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    if (!location.pathname.startsWith("/dashboard")) return;
    // The failure page, which carries the dashboard's sign-out (the account menu's for the dev student only notifies).
    sessionStorage.setItem("examax:dashboard:hops", JSON.stringify([Date.now() - 2000, Date.now() - 1000]));
    localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "pending" }));
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: FAILURE })).toBeVisible({ timeout: 60_000 });
  const seen: string[] = [];
  page.on("request", (request) => request.isNavigationRequest() && request.frame() === page.mainFrame() && seen.push(new URL(request.url()).pathname));
  const headings: string[] = [];
  const watch = setInterval(() => void page.locator("h1").first().textContent({ timeout: 200 }).then((text) => text && headings.push(text)).catch(() => undefined), 50);
  await page.getByRole("button", { name: "Wyloguj się" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });
  await page.waitForLoadState("domcontentloaded");
  clearInterval(watch);
  expect(seen, "one full navigation, to the landing page").toEqual(["/"]);
  expect(headings.join(" | ")).not.toMatch(/404|nie istnieje|Konto usunięte/i);
});
