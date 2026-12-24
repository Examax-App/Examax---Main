import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * POL 25 (16 Dec 2026): the rail bell's blue dot and the notification list read one store (lib/dashboard/inbox.ts
 * useNotices), so reading or clearing updates the dot at once, and a new notice brings it back. The server inbox is
 * mocked here with its own read and clear rules (app/api/notify/inbox), in memory: nothing is written on examax-dev.
 * A new notice "arrives" the way the store learns of one: the tab comes back into view.
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");
// The server inbox is the source only with the sync on (the dev student); nothing here writes, and the inbox is mocked.
test.use({ serverSync: true });

type Item = { id: string; category: string; title: string; body: string; href: string | null; at: string; read: boolean; cleared?: boolean };

let serial = 0;
/** A notice as the inbox route lists it. */
const notice = (title: string): Item => {
  serial += 1;
  return { id: `00000000-0000-4000-8000-${String(serial).padStart(12, "0")}`, category: "features", title, body: "Treść powiadomienia.", href: "/dashboard", at: new Date(Date.now() + serial * 1000).toISOString(), read: false };
};

/** The inbox route, in memory: GET lists what isn't cleared (newest first); POST reads, reads all, or clears all. */
async function mockInbox(page: Page) {
  const items: Item[] = [];
  await page.route("**/api/notify/inbox", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { items: items.filter((item) => !item.cleared).sort((a, b) => b.at.localeCompare(a.at)).map(({ cleared, ...item }) => (void cleared, item)) } });
    const body = route.request().postDataJSON() as { read?: string[]; readAll?: true; clearAll?: true };
    for (const item of items) {
      if (body.readAll || body.read?.includes(item.id)) item.read = true;
      if (body.clearAll) item.cleared = true;
    }
    return route.fulfill({ json: { ok: true } });
  });
  return items;
}

/** The tab comes back into view: the store asks the inbox again. */
const arrive = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }])
  for (const theme of ["light", "dark"] as const)
    test(`the dot follows the list: read, mark all, clear all, reload, a newer notice (${size.width}, ${theme})`, async ({ page, browserName }) => {
      test.skip(browserName !== "chromium", "checked once");
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      // Dark as the shell draws it (the dev student's own appearance setting is left alone).
      const items = await mockInbox(page);
      items.push(notice("Pierwsze powiadomienie"));

      await page.goto("/dashboard/settings");
      if (theme === "dark") await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
      const phone = size.width < 1024;
      const nav = page.getByRole("navigation", { name: "Panel Examax" });
      const openRail = async () => {
        if (!phone) return;
        // The drawer slides in from the left: closed, the bell sits off-screen.
        const box = await bell.boundingBox();
        if (box && box.x >= 0) return;
        await page.getByRole("button", { name: "Otwórz menu" }).click();
        await expect.poll(async () => (await bell.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
      };
      const bell = nav.getByRole("button", { name: /^Powiadomienia/ });
      const list = page.locator("section[aria-labelledby='home-notifications']").last();
      /** The bell's list, opened unless it already is (on a phone Escape may close the drawer and leave the list). */
      const openList = async () => {
        if (await list.isVisible()) return;
        await openRail();
        await bell.click();
        await expect(list).toBeVisible();
      };
      /** The dot as the bell shows it: the rail opened first on a phone. */
      const dot = async (shown: boolean) => {
        if (!(await list.isVisible())) await openRail();
        if (shown) await expect(nav.getByRole("button", { name: "Powiadomienia, nowe" })).toBeAttached({ timeout: 10_000 });
        else await expect(nav.getByRole("button", { name: "Powiadomienia", exact: true })).toBeAttached({ timeout: 10_000 });
      };
      // 1. A new notice: the dot.
      await expect(nav.getByRole("button", { name: "Powiadomienia, nowe" })).toBeAttached({ timeout: 60_000 });

      // 2. Open it in the bell's list: the dot goes at once.
      await openList();
      await list.getByText("Pierwsze powiadomienie").click();
      await dot(false);

      // 3. Two new, then "mark all read": gone.
      items.push(notice("Drugie powiadomienie"), notice("Trzecie powiadomienie"));
      await arrive(page);
      await dot(true);
      await openList();
      await list.getByRole("button", { name: "Wróć do powiadomień" }).click().catch(() => {});
      await list.getByRole("button", { name: "Oznacz wszystkie jako przeczytane" }).click();
      await dot(false);

      // 4. One new, then "Wyczyść wszystkie": gone.
      items.push(notice("Czwarte powiadomienie"));
      await arrive(page);
      await dot(true);
      await openList();
      await list.getByRole("button", { name: "Więcej" }).click();
      await list.getByRole("button", { name: "Wyczyść wszystkie" }).click();
      await dot(false);
      await expect(list.getByText("Nic nowego")).toBeVisible();

      // 5. Reload: still gone.
      await page.reload();
      if (theme === "dark") await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
      await expect(nav.getByRole("button", { name: "Powiadomienia", exact: true })).toBeAttached({ timeout: 60_000 });
      await page.waitForTimeout(1_000);
      await expect(nav.getByRole("button", { name: "Powiadomienia, nowe" })).toHaveCount(0);

      // 6. A newer notice after clearing: the dot is back.
      items.push(notice("Piąte powiadomienie"));
      await arrive(page);
      await dot(true);
      await openRail();
      await page.screenshot({ path: `test-results/pol25-${size.width}-${theme}.png` });
    });
