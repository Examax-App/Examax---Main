import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, BASE, db, sweep, sweepTutor } from "./sweepTutor";

/*
 * The arrival is in the student's own theme from its first frame (24 Dec 2026, the user: a white screen for two seconds in
 * dark mode): with no theme cookie, with the right one, and with one another account left. The account's data is held up,
 * so the wait is long enough to see; every frame's colour in the screen's corner is read.
 */

type Theme = "dark" | "light";
const COOKIES = [null, "light", "dark"] as const;

sweepTutor();
test.afterEach(async () => void (await db().from("user_settings").update({ appearance: "light" }).eq("user_id", sweep.id)));

/** Every colour the corner had, in order, with how long it stayed: "dark 1200". */
async function arrive(context: BrowserContext, path: string, until: (page: Page) => Promise<unknown>) {
  const page = await context.newPage();
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: BASE }]);
  await asSweep(page);
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { corner: string[] }).corner = []);
    const look = () => {
      let at: Element | null = document.body && document.elementFromPoint(3, 3);
      while (at && getComputedStyle(at).backgroundColor === "rgba(0, 0, 0, 0)") at = at.parentElement;
      if (document.body?.childElementCount) {
        const [, red] = /(\d+)/.exec(at ? getComputedStyle(at).backgroundColor : "255") ?? [];
        const tone = Number(red) < 70 ? "dark" : "light";
        if (seen.at(-1) !== tone) seen.push(tone);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.route("**/api/dashboard/me?**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    await route.continue().catch(() => {});
  });
  await page.goto(path);
  await until(page);
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => (window as unknown as { corner: string[] }).corner);
  const kept = (await context.cookies(BASE)).find((cookie) => cookie.name === "examax-theme")?.value;
  await page.close();
  return { seen, kept };
}

const start = (page: Page) => page.getByRole("heading", { name: /Dzień dobry|Cześć|Sweep/ }).first().waitFor({ timeout: 45_000 });

for (const [appearance, system, shown] of [
  ["dark", "light", "dark"],
  ["light", "dark", "light"],
  ["system", "dark", "dark"],
  ["system", "light", "light"],
] as Array<[string, Theme, Theme]>)
  test(`${appearance} on a ${system} computer: ${shown} from the first frame, whatever the cookie`, async ({ browser }) => {
    test.setTimeout(150_000);
    const { error } = await db().from("user_settings").update({ appearance }).eq("user_id", sweep.id);
    expect(error).toBeNull();
    for (const cookie of COOKIES) {
      const context = await browser.newContext({ baseURL: BASE, colorScheme: system, viewport: { width: 1280, height: 800 } });
      if (cookie) await context.addCookies([{ name: "examax-theme", value: cookie, url: BASE }]);
      expect(await arrive(context, "/dashboard", start), `cookie: ${cookie}`).toEqual({ seen: [shown], kept: appearance });
      // The same browser again: its own copy is there now.
      expect((await arrive(context, "/dashboard", start)).seen, `again, cookie: ${cookie}`).toEqual([shown]);
      await context.close();
    }
  });

test("dark: the onboarding and the failed account too", async ({ browser }) => {
  test.setTimeout(120_000);
  await db().from("user_settings").update({ appearance: "dark" }).eq("user_id", sweep.id);
  const context = await browser.newContext({ baseURL: BASE, colorScheme: "light", viewport: { width: 1280, height: 800 } });
  await context.addCookies([{ name: "examax-entry-failed", value: "1", url: `${BASE}/dashboard` }]);
  expect((await arrive(context, "/dashboard", (page) => page.getByRole("heading", { name: "Nie udało się wczytać konta." }).waitFor())).seen).toEqual(["dark"]);
  await context.clearCookies();
  // On Free: a paid account's onboarding is finished for it.
  await db().from("user_plans").update({ plan: "free" }).eq("user_id", sweep.id);
  await db().from("profiles").update({ onboarding_state: "pending" }).eq("id", sweep.id);
  expect((await arrive(context, "/dashboard/onboarding", (page) => page.getByRole("heading").first().waitFor({ timeout: 45_000 }))).seen).toEqual(["dark"]);
  // Sent there by the server, or by the shell from any other page.
  expect((await arrive(context, "/dashboard", (page) => page.waitForURL(/onboarding/, { timeout: 45_000 }).then(() => page.getByRole("heading").first().waitFor()))).seen).toEqual(["dark"]);
  await context.close();
});
