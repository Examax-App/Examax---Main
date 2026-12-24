import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * Brief E8 (12 Dec 2026): offline mode, docs/private/offline-mode.md §7. One connection state (lib/dashboard/connection.ts),
 * one banner in the main content panel, the outbox (lib/dashboard/sync.ts) for every synced write, nothing that counts
 * offline, held navigations, and a sitting handed in once the connection is back.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only), past the onboarding with one exam
 * profile, put back afterwards. Offline is Playwright's `context.setOffline`. E8_SHOTS=<dir> saves the screenshots.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const TOPIC = "math.liczby.potegi-i-pierwiastki";
const SHOTS = process.env.E8_SHOTS;
let sweepId = "";

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** Everything the spec leaves: sessions (tasks and attempts go with them), mastery, prefs, the profile and the settings it touched. */
async function reset() {
  const client = db();
  await must(client.from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("user_topic_mastery").delete().eq("user_id", sweepId).select("user_id"));
  await must(client.from("user_topic_prefs").delete().eq("user_id", sweepId).select("user_id"));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", reduce_motion: false }).eq("user_id", sweepId);
}

const banner = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const OFFLINE = "Jesteś offline. Zmiany zapiszą się, gdy wrócisz do sieci.";

/** Waits for the page's first /me snapshot, so the sync is on before anything is changed. */
async function open(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET", { timeout: 60_000 });
  await page.goto(path);
  await loaded;
  await page.waitForLoadState("networkidle").catch(() => undefined);
}

/** A client navigation while online (Next's own router), so the page is in Next's history for back and forward. */
async function clientGo(page: Page, path: string) {
  await page.evaluate((url) => (window as unknown as { next: { router: { push: (url: string) => void } } }).next.router.push(url), path);
  await page.waitForURL((url) => url.pathname + url.search === path, { timeout: 60_000 });
}

async function goOffline(page: Page) {
  await page.context().setOffline(true);
  await expect(banner(page, OFFLINE)).toBeVisible({ timeout: 5_000 });
}

/** Back online: "Połączenie wróciło." shows, then the banner leaves. */
async function goOnline(page: Page) {
  await page.context().setOffline(false);
  await expect(banner(page, "Połączenie wróciło.")).toBeVisible({ timeout: 20_000 });
  await expect(banner(page, "Połączenie wróciło.")).toBeHidden({ timeout: 6_000 });
}

/** The banner (and the page under it), in both themes; `name` says the state. No target: the viewport (focus pages). */
async function shoot(page: Page, name: string, target: import("@playwright/test").Locator | null = page.locator("#main").locator("xpath=..")) {
  if (!SHOTS) return;
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
    await page.waitForTimeout(250);
    const width = page.viewportSize()?.width ?? 1440;
    const path = `${SHOTS}/${name}-${width}-${theme}.png`;
    await (target ? target.screenshot({ path }) : page.screenshot({ path }));
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await reset();
  const client = db();
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  test.setTimeout(180_000);
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" }]);
  // The dev toolbar (fixed bottom-right, z-65) and Next's indicator are not the page.
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

test("the banner waits 1.5 s, and a slow or failing /me is never offline", async ({ page }) => {
  // A plan read that answers 500, and a snapshot that takes 5 s: data errors, not a lost connection.
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ status: 500, body: "{}" }));
  await open(page, "/dashboard/settings/billing");
  await page.route("**/api/dashboard/me?parts=core", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    await route.continue();
  });
  await page.getByRole("switch").first().isVisible().catch(() => undefined);
  await page.waitForTimeout(3_000);
  await expect(page.locator("[data-connection]")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // A blip shorter than the debounce never shows it; a longer one does, after 1.5 s.
  await page.context().setOffline(true);
  await page.waitForTimeout(600);
  await expect(page.locator("[data-connection]")).toHaveCount(0);
  await expect(banner(page, OFFLINE)).toBeVisible({ timeout: 3_000 });
  await expect(banner(page, OFFLINE)).toHaveAttribute("aria-live", "polite");
  await page.context().setOffline(false);
  await expect(banner(page, "Połączenie wróciło.")).toBeVisible({ timeout: 20_000 });
  await expect(banner(page, "Połączenie wróciło.")).toBeHidden({ timeout: 6_000 });
});

test("offline: a setting, the first name and a roadmap pref wait in the outbox, then reach the server", async ({ page }) => {
  // Three pages loaded online, in Next's history; offline the student moves back through them.
  await open(page, "/dashboard/settings/appearance");
  await clientGo(page, "/dashboard/settings");
  await clientGo(page, `/dashboard/roadmap/topics/${TOPIC}`);
  await expect(page.getByRole("button", { name: "Znam ten temat" })).toBeVisible({ timeout: 60_000 });

  await goOffline(page);
  const outboxKey = `examax:dashboard:outbox:${sweepId}`;
  await page.getByRole("button", { name: "Znam ten temat" }).click();
  await page.goBack();
  const first = page.getByLabel("Imię", { exact: true });
  await expect(first).toBeVisible({ timeout: 15_000 });
  await first.fill("Offline");
  await page.getByRole("button", { name: "Zapisz zmiany" }).first().click();
  await page.goBack();
  const motion = page.getByRole("switch", { name: "Ogranicz animacje" });
  await expect(motion).toBeVisible({ timeout: 15_000 });
  await motion.click();
  await expect(motion).toHaveAttribute("aria-checked", "true");

  // Kept in this account's outbox, in order; nothing reached the server.
  const kept = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? "[]") as Array<{ op: { op: string }; slice: string; at: string }>).map((entry) => `${entry.slice}:${entry.op.op}`), outboxKey);
  expect(kept).toEqual(["profile:prefs", "profile:profile", "settings:settings"]);
  expect(((await must(db().from("profiles").select("first_name").eq("id", sweepId).single())) as { first_name: string }).first_name).toBe("Sweep");

  await goOnline(page);
  await expect.poll(async () => ((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(true);
  expect(((await must(db().from("profiles").select("first_name").eq("id", sweepId).single())) as { first_name: string }).first_name).toBe("Offline");
  const prefs = (await must(db().from("user_topic_prefs").select("familiar, topics!inner(key)").eq("user_id", sweepId).eq("topics.key", TOPIC))) as Array<{ familiar: boolean }>;
  expect(prefs.map((row) => row.familiar)).toEqual([true]);
  expect(await page.evaluate((key) => localStorage.getItem(key), outboxKey)).toBeNull();
});

test("a server change made after the offline edit wins", async ({ page }) => {
  await must(db().from("user_settings").update({ reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
  await open(page, "/dashboard/settings/appearance");
  const motion = page.getByRole("switch", { name: "Ogranicz animacje" });
  await expect(motion).toHaveAttribute("aria-checked", "false", { timeout: 30_000 });
  await goOffline(page);
  await motion.click();
  await expect(motion).toHaveAttribute("aria-checked", "true");
  // Another device, later: the server's row changes after the offline edit.
  await page.waitForTimeout(500);
  await must(db().from("user_settings").update({ reduce_motion: false, updated_at: new Date().toISOString() }).eq("user_id", sweepId).select("user_id"));
  await goOnline(page);
  await expect(motion).toHaveAttribute("aria-checked", "false", { timeout: 15_000 });
  await page.waitForTimeout(1_000);
  expect(((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(false);
});

test("two accounts in one browser: the outbox is per account", async ({ page }) => {
  // Another account's change left in this browser: never sent as this student's.
  const other = "00000000-0000-4000-8000-00000000e8e8";
  await page.goto("/dashboard/settings/appearance");
  await page.evaluate((id) => localStorage.setItem(`examax:dashboard:outbox:${id}`, JSON.stringify([{ op: { op: "settings", patch: { reduce_motion: true } }, slice: "settings", at: new Date().toISOString() }])), other);
  await open(page, "/dashboard/settings/appearance");
  await page.waitForTimeout(1_500);
  expect(((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(false);
  expect(await page.evaluate((id) => localStorage.getItem(`examax:dashboard:outbox:${id}`), other)).not.toBeNull();
  // This student's own change offline goes under this student's id.
  await goOffline(page);
  await page.getByRole("switch", { name: "Ogranicz animacje" }).click();
  expect(await page.evaluate((id) => Object.keys(localStorage).filter((key) => key.startsWith("examax:dashboard:outbox:")).sort().map((key) => key.endsWith(id)), sweepId)).toContain(true);
  await goOnline(page);
  await expect.poll(async () => ((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(true);
  expect(await page.evaluate((id) => localStorage.getItem(`examax:dashboard:outbox:${id}`), other)).not.toBeNull();
  await page.evaluate((id) => localStorage.removeItem(`examax:dashboard:outbox:${id}`), other);
  await must(db().from("user_settings").update({ reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
});

test("offline a page link is held: the calm state, then the page once back; a modifier click is not held", async ({ page }) => {
  await open(page, "/dashboard/settings/appearance");
  await goOffline(page);
  const before = page.url();
  await page.getByRole("link", { name: "Roadmapa" }).first().click();
  const heading = page.getByRole("heading", { name: "Ta strona potrzebuje połączenia." });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  expect(page.url()).toBe(before);
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeDisabled();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await shoot(page, "needs-connection");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Online: the held page opens by itself.
  await page.context().setOffline(false);
  await page.waitForURL(/\/dashboard\/roadmap/, { timeout: 30_000 });
  await expect(heading).toHaveCount(0);

  // A modifier click goes to the browser as it is (a new tab), never held.
  await goOffline(page);
  const popup = page.context().waitForEvent("page", { timeout: 5_000 }).catch(() => null);
  await page.getByRole("link", { name: "Ustawienia" }).first().click({ modifiers: [process.platform === "darwin" ? "Meta" : "Control"] });
  await popup.then((opened) => opened?.close());
  await expect(page.getByRole("heading", { name: "Ta strona potrzebuje połączenia." })).toHaveCount(0);
  await goOnline(page);
});

test("practice: Sprawdź and Start wait offline, the answer stays, a map jump fetches nothing until back", async ({ page }) => {
  // The builder's Start, disabled with its tooltip.
  await open(page, "/dashboard/training/new");
  const start = page.getByRole("button", { name: /Rozpocznij trening/ });
  await expect(start).toBeVisible({ timeout: 60_000 });
  await goOffline(page);
  await expect(start).toBeDisabled();
  await goOnline(page);

  // A practice of 5, started online.
  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST", { timeout: 60_000 });
  // Five single-choice maths tasks (as brief L's spec asks the bank).
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 5, mode: "learning" }) });
  });
  await start.click();
  const sessionId = ((await (await started).json()) as { sessionId: string }).sessionId;
  await page.unroute("**/api/dashboard/questions");
  const options = page.getByRole("radiogroup", { name: "Odpowiedzi" });
  await expect(options).toBeVisible({ timeout: 60_000 });
  const delivered = async () => ((await must(db().from("session_tasks").select("position").eq("session_id", sessionId).not("delivered_at", "is", null))) as unknown[]).length;
  await expect.poll(delivered).toBe(1);

  await goOffline(page);
  await options.getByRole("radio").first().click();
  const check = page.getByRole("button", { name: /^Sprawdź/ });
  await expect(check).toBeDisabled();
  await check.locator("xpath=..").hover();
  await expect(page.getByRole("tooltip").filter({ hasText: "Wymaga połączenia" })).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await check.locator("xpath=..").hover();
    if (SHOTS) await page.waitForTimeout(300);
    await shoot(page, "sprawdz-disabled", null);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // A jump to question 3: the skeleton with "Wymaga połączenia", and nothing delivered.
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  await page.getByRole("button", { name: "Pytanie 3", exact: true }).click();
  await expect(page.getByText("Wymaga połączenia", { exact: true })).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await delivered()).toBe(1);

  // Back online: question 3 loads by itself (delivered now), and question 1's picked answer is still there.
  await page.context().setOffline(false);
  await expect(options).toBeVisible({ timeout: 30_000 });
  await expect.poll(delivered).toBe(2);
  await expect(page.getByRole("region", { name: "Pytanie 3" })).toBeVisible();
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  await page.getByRole("button", { name: "Pytanie 1", exact: true }).click();
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 15_000 });
  await expect(options.getByRole("radio").first()).toBeChecked({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /^Sprawdź/ })).toBeEnabled();
});

test("Korepetytor AI: Send waits offline and the text stays", async ({ page }) => {
  await open(page, "/dashboard/tutor");
  const field = page.getByRole("textbox").first();
  await expect(field).toBeVisible({ timeout: 60_000 });
  await field.fill("Pytanie offline");
  await goOffline(page);
  const send = page.getByRole("button", { name: "Wyślij" }).first();
  await expect(send).toBeDisabled();
  await field.press("Enter");
  await expect(field).toHaveValue("Pytanie offline");
  // The chat's own old bar is gone: the shell's banner is the only offline notice.
  await expect(page.getByText("Brak połączenia z internetem")).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(send).toBeEnabled({ timeout: 20_000 });
  await expect(field).toHaveValue("Pytanie offline");
});

test("a sitting offline: answers kept, the clock runs, Oddaj waits and hands in once back", async ({ page }) => {
  await open(page, "/dashboard/simulations?paper=matura-2026-05-pol-pr");
  await page.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click");
  await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click");
  const field = page.locator("textarea").first();
  await field.waitFor({ timeout: 60_000 });
  await expect(banner(page, OFFLINE)).toHaveCount(0);
  const sessionId = ((await must(db().from("training_sessions").select("id").eq("user_id", sweepId).eq("kind", "simulation").eq("status", "in_progress"))) as Array<{ id: string }>)[0].id;

  await goOffline(page);
  await field.fill("Odpowiedź pisana offline");
  const clock = page.getByRole("timer").first();
  const reading = await clock.textContent();
  await page.waitForTimeout(2_500);
  expect(await clock.textContent()).not.toBe(reading);
  await page.getByRole("button", { name: /^Oddaj/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
  await expect(page.getByText("Wyślemy arkusz, gdy wrócisz do sieci.")).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await shoot(page, "banner-offline-sitting", null);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(((await must(db().from("training_sessions").select("status").eq("id", sessionId).single())) as { status: string }).status).toBe("in_progress");

  await page.context().setOffline(false);
  await page.waitForURL(/\/report/, { timeout: 60_000 });
  expect(((await must(db().from("training_sessions").select("status").eq("id", sessionId).single())) as { status: string }).status).not.toBe("in_progress");
  const answers = (await must(db().from("attempts").select("answer_raw").eq("session_id", sessionId))) as Array<{ answer_raw: string }>;
  expect(answers.map((row) => row.answer_raw)).toContain("Odpowiedź pisana offline");
});

test("the banner's three states at 1440 and 390, light and dark; none of its motion under reduced motion", async ({ page }) => {
  await open(page, "/dashboard");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await goOffline(page);
    await shoot(page, "banner-offline");
    // "Łączenie…" lasts while the outbox and the snapshot go: the snapshot is held back for the shot.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/dashboard/me?parts=core", async (route) => {
      await held;
      await route.continue();
    });
    await page.context().setOffline(false);
    await expect(banner(page, "Łączenie…")).toBeVisible({ timeout: 20_000 });
    await shoot(page, "banner-reconnecting");
    release();
    await expect(banner(page, "Połączenie wróciło.")).toBeVisible({ timeout: 20_000 });
    await shoot(page, "banner-back");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await expect(banner(page, "Połączenie wróciło.")).toBeHidden({ timeout: 6_000 });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Height and opacity move in 200 ms; under prefers-reduced-motion nothing moves (transition-property: none).
  const motion = () => page.locator("#main").locator("xpath=..").locator('[role="status"][aria-live="polite"]').first().evaluate((node) => getComputedStyle(node).transitionProperty);
  expect(await motion()).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await motion()).toContain("grid-template-rows");
});
