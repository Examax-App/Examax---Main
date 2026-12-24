import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * ENTER (18 Dec 2026): "Przejdź do panelu" on the site answers at the click. The dashboard's arrival screen covers the
 * whole page while the entry route decides, and carries on into the dashboard's own without starting again; Back, a
 * second click, a fast third entry, a lost connection and a modifier click all leave a usable page. The signed-in
 * navbar is shown by a session cookie's name that only the page sees (nothing is sent to the real auth server); the
 * dashboard opens as the dev tool student. /dashboard only runs on the local dev server.
 */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");
test.beforeEach(({ browserName }) => test.skip(browserName !== "chromium", "timeline timing checked once"));

const ENTER = /\/dashboard\/enter/;
const SCREEN = ".entry-screen";
type Watched = { __at: { click: number; cover: number }; __starts: number[]; __gaps: number; __doc: number; __frames: string[] };

async function openSite(page: Page, { theme }: { theme?: "dark" } = {}) {
  const csp = (await page.request.get("/")).headers()["content-security-policy"] ?? "";
  const project = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(csp)?.[1];
  expect(project, "the site's auth project, from its CSP").toBeTruthy();
  if (theme) await page.context().addCookies([{ name: "examax-theme", value: theme, url: "http://localhost:3000/" }]);
  await page.addInitScript(
    ({ name }) => {
      if (location.pathname.startsWith("/dashboard")) return;
      const real = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
      Object.defineProperty(document, "cookie", { configurable: true, get: () => `${real.get!.call(document)}; ${name}=x`, set: (value) => real.set!.call(document, value) });
    },
    { name: `sb-${project}-auth-token` },
  );
  await page.addInitScript(() => {
    if (!localStorage.getItem("examax:dashboard:v1")) localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true, settings: { appearance: document.cookie.includes("examax-theme=dark") ? "dark" : "light" } }));
    const w = window as unknown as Watched;
    w.__at = { click: 0, cover: 0 };
    w.__starts = [];
    w.__gaps = 0;
    w.__doc = Math.random();
    w.__frames = [];
    addEventListener(
      "click",
      () => {
        w.__at = { click: performance.now(), cover: 0 };
        // Every painted frame from the click until the dashboard is up: is the screen on view, and does it cover the page?
        w.__frames = [];
        const look = () => {
          const top = document.elementFromPoint(innerWidth / 2, 28);
          const covered = Boolean(top?.closest(".entry-screen"));
          w.__frames.push(covered ? "covered" : location.pathname === "/" ? "site" : "panel");
          if (covered || location.pathname === "/") requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      true,
    );
    new MutationObserver((records) => {
      const screens = records.flatMap(({ addedNodes }) => [...addedNodes]).flatMap((node) => (node instanceof Element ? (node.matches(".entry-screen") ? [node] : [...node.querySelectorAll(".entry-screen")]) : []));
      for (const screen of screens)
        requestAnimationFrame(() => {
          if (!w.__at.cover) w.__at.cover = performance.now();
          const animation = screen.querySelector("path")?.getAnimations()[0];
          if (animation?.currentTime != null) w.__starts.push(Number(document.timeline.currentTime) - Number(animation.currentTime) + Number(animation.effect?.getTiming().delay ?? 0));
        });
      // Between the click and the dashboard, every change of the page leaves a screen on view.
      if (w.__at.cover && location.pathname === "/" && !document.querySelector(".entry-screen")) w.__gaps += 1;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
}

const button = (page: Page) => page.getByRole("link", { name: "Przejdź do panelu" }).first();
const watched = (page: Page) => page.evaluate(() => { const w = window as unknown as Watched; return { wait: w.__at.cover - w.__at.click, starts: w.__starts, gaps: w.__gaps, doc: w.__doc, frames: w.__frames }; });
const inPanel = async (page: Page) => {
  await page.waitForURL(/\/dashboard$/, { timeout: 45_000 });
  await expect(page.locator(SCREEN)).toHaveCount(0, { timeout: 45_000 });
  await expect(page.locator("main")).toBeVisible();
};
/** The frames of one arrival: the screen from the first painted frame (one may still be the click's own), then the panel, never the site again. */
async function expectUnbroken(page: Page, note: string) {
  const { frames, wait, doc } = await watched(page);
  const runs = frames.reduce<Array<[string, number]>>((all, frame) => (all.at(-1)?.[0] === frame ? all.with(-1, [frame, all.at(-1)![1] + 1]) : [...all, [frame, 1]]), []);
  console.log(`${note}: cover after ${wait.toFixed(1)} ms; frames ${runs.map(([name, count]) => `${name}×${count}`).join(" → ")}`);
  expect(wait).toBeGreaterThan(0);
  expect(wait).toBeLessThan(100);
  expect(frames.slice(0, 1).concat(frames.slice(1).filter((frame) => frame === "site")).filter((frame) => frame === "site").length, "frames without the screen").toBeLessThanOrEqual(1);
  expect(frames).toContain("covered");
  return { doc };
}
const hold = (page: Page, ms: number) => page.route(ENTER, async (route) => { await new Promise((resolve) => setTimeout(resolve, ms)); await route.continue(); });

for (const theme of [undefined, "dark"] as const) {
  test(`held for 3 s, ${theme ?? "light"}: covered at once, one unbroken arrival`, async ({ page }, info) => {
    await openSite(page, { theme });
    await hold(page, 3_000);
    const { doc } = await watched(page);
    await button(page).click();
    const screen = page.locator(SCREEN);
    await expect(screen).toHaveCount(1);
    expect((await watched(page)).wait).toBeLessThan(100);
    // Over the navbar too: the topmost element at the button's own corner is the screen.
    expect(await page.evaluate(() => document.elementFromPoint(innerWidth - 60, 28)?.closest(".entry-screen") !== null)).toBe(true);
    await expect(screen).toHaveCSS("background-color", theme ? "rgb(17, 17, 17)" : "rgb(255, 255, 255)");
    await page.waitForTimeout(1_000);
    await page.screenshot({ path: info.outputPath("held.png") });
    await expect(screen).toHaveCount(1);
    await inPanel(page);
    const after = await watched(page);
    expect(after.doc, "one document, through the route handler's 307").toBe(doc);
    await expectUnbroken(page, `held 3 s, ${theme ?? "light"}`);
    expect(after.gaps).toBe(0);
    expect(Math.max(...after.starts) - Math.min(...after.starts), "the mark never restarts").toBeLessThan(120);
    await page.screenshot({ path: info.outputPath("panel.png") });
  });
}

test("Back shows the site, and quick entries one after another never reach the failure screen", async ({ page }) => {
  await openSite(page);
  for (let entry = 0; entry < 4; entry++) {
    await button(page).click();
    await inPanel(page);
    // Each entry has its own screen, up at its own click.
    await expectUnbroken(page, `entry ${entry + 1}`);
    await expect(page.getByText("Nie udało się wczytać konta.")).toHaveCount(0);
    await page.goBack();
    await expect(button(page)).toBeVisible();
    await expect(page.locator(SCREEN)).toHaveCount(0);
    // And none comes by itself.
    await page.waitForTimeout(300);
    await expect(page.locator(SCREEN)).toHaveCount(0);
  }
});

test("Back while it still loads gives the page back, and the next click works", async ({ page }) => {
  await openSite(page);
  await page.goto("/pricing");
  await page.goto("/");
  await hold(page, 2_500);
  await button(page).click();
  await expect(page.locator(SCREEN)).toHaveCount(1);
  await page.goBack();
  await page.waitForURL(/\/pricing$/);
  await expect(page.locator(SCREEN)).toHaveCount(0);
  await page.unroute(ENTER);
  await button(page).click();
  await inPanel(page);
});

test("offline: no screen, one line, the page stays; online again it opens", async ({ page, context }) => {
  await openSite(page);
  await context.setOffline(true);
  await button(page).click();
  await expect(page.getByText("Brak połączenia.")).toBeVisible();
  await expect(page.locator(SCREEN)).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await context.setOffline(false);
  await button(page).click();
  await inPanel(page);
});

test("the connection lost on the way: the screen goes", async ({ page, context }) => {
  await openSite(page);
  await hold(page, 5_000);
  await button(page).click();
  await expect(page.locator(SCREEN)).toHaveCount(1);
  await context.setOffline(true);
  await expect(page.locator(SCREEN)).toHaveCount(0, { timeout: 2_000 });
  await expect(button(page)).toBeVisible();
  await context.setOffline(false);
});

test("a click with ⌘ or Ctrl opens a tab, with no screen here", async ({ page, context }) => {
  await openSite(page);
  const [tab] = await Promise.all([context.waitForEvent("page"), button(page).click({ modifiers: ["ControlOrMeta"] })]);
  await expect(page.locator(SCREEN)).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await tab.close();
});

test("Enter on the keyboard works as a click", async ({ page }) => {
  await openSite(page);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Wczytywanie" })).toHaveCount(1);
  await inPanel(page);
});

test("a phone's menu: the screen covers it, then the panel", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSite(page);
  // The dev panel's pills, on localhost only, lie over the menu's own button at this size.
  await page.addStyleTag({ content: String.raw`.z-\[65\] { display: none !important; }` });
  await hold(page, 1_500);
  await page.getByRole("button", { name: "Otwórz menu" }).click();
  await page.locator("#mobile-menu").getByRole("link", { name: "Przejdź do panelu" }).click();
  await expect(page.locator(SCREEN)).toHaveCount(1);
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath("held-390.png") });
  await inPanel(page);
  await expectUnbroken(page, "phone menu");
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
});
