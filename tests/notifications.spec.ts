import { expect, test } from "./fixtures";

/*
 * E3 notifications (1 Dec 2026): Ustawienia › Powiadomienia shows only what really sends, and the senders' routes refuse
 * what they must (the tick without CRON_SECRET, a subscription from another site, a forged unsubscribe link). Sending
 * itself is covered by `pnpm notify:mock` (rules) and `pnpm notify:test` (a real e-mail or push). Development only.
 */

test.describe("Ustawienia › Powiadomienia", () => {
  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "one browser is enough for a settings screen");
    // A student past the onboarding (as stripe-checkout.spec seeds it).
    await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max" })));
  });

  test("only the rows that send", async ({ page }) => {
    await page.goto("/dashboard/settings/notifications");
    for (const heading of ["Bezpieczeństwo", "Nauka", "Examax"]) await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    for (const title of ["Ukończony trening", "Postępy", "Przypomnienia o nauce", "Nowe funkcje", "Ogłoszenia"]) {
      await expect(page.getByRole("switch", { name: `${title}: e-mail` })).toBeVisible();
      await expect(page.getByRole("switch", { name: `${title}: push` })).toBeVisible();
    }
    for (const hidden of ["Zmiana hasła", "Alerty logowania", "Propozycje zmian", "Rutyny"]) await expect(page.getByText(hidden)).toHaveCount(0);
  });
});

test.describe("notification routes", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "HTTP checks, once");
  });

  test("the tick needs CRON_SECRET", async ({ request }) => {
    expect((await request.post("/api/notify/tick")).status()).toBe(401);
    expect((await request.post("/api/notify/tick", { headers: { authorization: "Bearer wrong-secret-wrong-secret" } })).status()).toBe(401);
  });

  test("a subscription only from the app's own pages", async ({ request }) => {
    const response = await request.post("/api/notify/subscribe", { headers: { origin: "https://evil.example", "content-type": "application/json" }, data: { endpoint: "https://push.example/x", keys: { p256dh: "k".repeat(40), auth: "a".repeat(16) } } });
    expect(response.status()).toBe(403);
  });

  test("the public key is served, the private one never", async ({ request }) => {
    const body = await (await request.get("/api/notify/subscribe")).text();
    expect(body).not.toContain("VAPID_PRIVATE_KEY");
    expect(Object.keys(JSON.parse(body))).toEqual(["publicKey"]);
  });

  test("a forged unsubscribe link changes nothing", async ({ request }) => {
    const response = await request.post("/api/notify/unsubscribe?t=eyJ1IjoieCJ9.forged");
    expect(await response.text()).toContain("Link jest nieważny");
  });
});
