import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * The dev panel's test tools (2b, 2 Dec 2026; localhost only): "Powiadomienia" (app/api/dev/notify-test) and
 * "Ekran wejścia". The route never takes an address from the request, and nothing here sends a real notice: the
 * dev test student has a reserved address, and push isn't asked for.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const ORIGIN = { origin: "http://localhost:3000", "content-type": "application/json" };

test.describe("the notify test route", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "HTTP checks, once");
  });

  test("refuses another site, unknown fields (an address included) and an empty ask", async ({ request }) => {
    expect((await request.post("/api/dev/notify-test", { headers: { ...ORIGIN, origin: "https://evil.example" }, data: { email: true } })).status()).toBe(403);
    expect((await request.post("/api/dev/notify-test", { headers: ORIGIN, data: { email: true, to: "someone@example.com" } })).status()).toBe(422);
    expect((await request.post("/api/dev/notify-test", { headers: ORIGIN, data: {} })).status()).toBe(422);
  });

  test("an e-mail goes only to the student's own address; the test student has none to send to", async ({ request }) => {
    const response = await request.post("/api/dev/notify-test", { headers: ORIGIN, data: { email: true } });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(["no_address", "not_set_up", "limited"]).toContain(body.email);
    expect(body.push).toBe("skipped");
    expect(JSON.stringify(body)).not.toContain("@");
  });

  test.describe("signed out", () => {
    test.use({ devStudent: false });
    test("is an empty 404", async ({ request }) => {
      const response = await request.post("/api/dev/notify-test", { headers: ORIGIN, data: { email: true } });
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({});
    });
  });
});

test("Ekran wejścia plays over the page, slowed ×4 on request, and Esc fades it out", async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || isMobile, "the dev toolbar, once on desktop");
  await page.addInitScript(() => localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free" })));
  await page.goto("/dashboard/settings");
  const pill = page.getByRole("button", { name: "Ekran wejścia" });
  const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByLabel("Zwolnij ×4").check();
  await page.getByRole("button", { name: "Pokaż" }).click();
  const screen = page.locator(".entry-screen");
  await expect(screen).toBeVisible();
  await expect(screen).toHaveAttribute("style", /--entry-speed: 4/);
  await page.keyboard.press("Escape");
  await expect(screen).toHaveCount(0);
});
