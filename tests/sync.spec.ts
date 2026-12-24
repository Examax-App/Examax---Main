import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { recordSessions, removeRecordedSessions } from "./devSessions";

/*
 * E2 (round 2026-11-21b): the dashboard's write-through to examax-dev, as the dev test student. Development only; it
 * needs the dev student (.env.cke.local), and is skipped without it. It changes the dev student's own rows, and puts
 * back what it changed.
 */

test.use({ serverSync: true });
test.describe.configure({ mode: "serial" });

const ORIGIN = { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" };

async function snapshot(page: Page) {
  // The parts the store applies (as the app reads them); the full snapshot adds my_history, seconds and megabytes.
  const response = await page.request.get("/api/dashboard/me?parts=core", { headers: ORIGIN });
  return response.ok() ? await response.json() : null;
}

/** Opens a dashboard page and waits for the store to take the server's snapshot. */
async function open(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET");
  await page.goto(path);
  expect((await loaded).status()).toBe(200);
}

async function writeOps(page: Page, ops: unknown[]) {
  const response = await page.request.post("/api/dashboard/me", { headers: { ...ORIGIN, "content-type": "application/json" }, data: { ops } });
  expect(response.ok()).toBe(true);
}

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser is enough for a write to examax-dev");
  await recordSessions(page.context());
  test.skip(!(await snapshot(page)), "no dev backend (dev student) here");
});

/* The dev student, past the onboarding on the server with one exam profile, for the whole file; put back after it. */
let before: { settings: Record<string, unknown>; firstName: string; onboarding: string; activeProfileId: string | null } | null = null;

/** A page outside the fixtures (beforeAll/afterAll) still acts as the dev student: the cookie E4 asks for. */
async function devPage(browser: import("@playwright/test").Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  await recordSessions(context);
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: baseURL ?? "http://localhost:3000" }]);
  return context.newPage();
}

test.beforeAll(async ({ browser, browserName, baseURL }) => {
  if (browserName !== "chromium") return;
  const page = await devPage(browser, baseURL);
  const snap = await snapshot(page);
  if (snap) {
    before = { settings: snap.settings ?? {}, firstName: snap.profile.firstName ?? "", onboarding: snap.profile.onboarding ?? "pending", activeProfileId: snap.profile.activeExamProfileId ?? null };
    await writeOps(page, [
      { op: "settings", patch: { tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" } },
      { op: "examProfile.put", profile: { id: "spec_profile", exam: "matura", level: "basic", extendedSubject: null, subjects: ["math", "polish", "english"], examDate: "2027-05-04", pace: 5, confidence: 1, createdAt: new Date().toISOString() } },
      { op: "profile", firstName: "Ola", onboarding: "done", activeProfileId: "spec_profile" },
    ]);
  }
  await page.context().close();
});

test.afterAll(async ({ browser, baseURL }) => {
  // The sittings this file started (S1), whatever else happens below.
  await removeRecordedSessions();
  if (!before) return;
  const page = await devPage(browser, baseURL);
  await page.request.delete("/api/dashboard/me/avatar", { headers: ORIGIN });
  await writeOps(page, [
    { op: "profile", firstName: before.firstName, onboarding: before.onboarding, ...(before.activeProfileId ? { activeProfileId: before.activeProfileId } : {}) },
    // Only its own profile goes (with its roadmap edits); the dev student's own profiles stay, and the active one is put
    // back. Sent by the spec's own id: the server keeps it under the same name-based uuid (me.server.ts `serverId`).
    { op: "examProfile.delete", id: "spec_profile" },
    {
      op: "settings",
      patch: { appearance: before.settings.appearance ?? "light", tour_state: before.settings.tour_state ?? "pending", passkey_prompt_state: before.settings.passkey_prompt_state ?? "pending", ai_intro_state: before.settings.ai_intro_state ?? "pending" },
    },
  ]);
  await page.context().close();
});

test.describe("slice 1: settings", () => {
  test("a change is written through, and survives cleared storage", async ({ page }) => {
    await open(page, "/dashboard/settings/appearance");
    const dark = page.getByRole("radio", { name: /Ciemny/ });
    await expect(dark).toBeVisible();

    const written = page.waitForRequest((request) => request.url().endsWith("/api/dashboard/me") && request.method() === "POST");
    await dark.click();
    const body = (await written).postDataJSON();
    expect(body.ops).toContainEqual({ op: "settings", patch: { appearance: "dark" } });
    await expect.poll(async () => (await snapshot(page))?.settings?.appearance).toBe("dark");

    // Another device: nothing in this browser, the server's copy comes back.
    await page.evaluate(() => window.localStorage.clear());
    await open(page, "/dashboard/settings/appearance");
    await expect(page.getByRole("radio", { name: /Ciemny/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveAttribute("data-dashboard-theme", "dark");
  });

  test("the server wins over this browser's copy", async ({ page }) => {
    await writeOps(page, [{ op: "settings", patch: { appearance: "light" } }]);
    await open(page, "/dashboard/settings/appearance");
    await expect(page.getByRole("radio", { name: /Jasny/ })).toHaveAttribute("aria-checked", "true");
  });

  test("a refused write puts the server's value back", async ({ page }) => {
    await open(page, "/dashboard/settings/appearance");
    await expect(page.getByRole("radio", { name: /Jasny/ })).toHaveAttribute("aria-checked", "true");
    await page.route(/\/api\/dashboard\/me(\?|$)/, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 422, json: { code: "EX422", message: "invalid_ops" } }) : route.continue()));
    const reread = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET");
    await page.getByRole("radio", { name: /Ciemny/ }).click();
    await reread;
    await expect(page.getByRole("radio", { name: /Jasny/ })).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("slice 2: profile, onboarding, exam profiles, roadmap, photo", () => {
  // A 1×1 PNG.
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

  test("the server's onboarding decides where the student lands", async ({ page }) => {
    await open(page, "/dashboard/settings");
    await expect(page.getByLabel("Imię", { exact: true })).toHaveValue("Ola");
    await writeOps(page, [{ op: "profile", onboarding: "pending" }]);
    await open(page, "/dashboard");
    await page.waitForURL(/\/dashboard\/onboarding/);
    await writeOps(page, [{ op: "profile", onboarding: "done" }]);
  });

  test("name and photo are written through and come back on another device", async ({ page }) => {
    await open(page, "/dashboard/settings");
    await page.getByLabel("Imię", { exact: true }).fill("Ola Nowa");
    const written = page.waitForRequest((request) => request.url().endsWith("/api/dashboard/me") && request.method() === "POST");
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    expect((await written).postDataJSON().ops).toContainEqual({ op: "profile", firstName: "Ola Nowa" });

    const uploaded = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/me/avatar") && response.request().method() === "POST");
    await page.locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
    expect((await uploaded).status()).toBe(204);
    await expect.poll(async () => (await snapshot(page))?.profile.avatar).toMatch(/^\/api\/dashboard\/me\/avatar\?v=/);

    await page.evaluate(() => window.localStorage.clear());
    await open(page, "/dashboard/settings");
    await expect(page.getByLabel("Imię", { exact: true })).toHaveValue("Ola Nowa");
    const photo = await page.request.get((await snapshot(page)).profile.avatar, { headers: ORIGIN });
    expect(photo.status()).toBe(200);
    expect(photo.headers()["content-type"]).toBe("image/jpeg");
    expect(photo.headers()["cache-control"]).toBe("private, no-store");
  });

  test("a roadmap edit is written through", async ({ page }) => {
    await open(page, "/dashboard/roadmap/chapters?subject=math");
    await page.getByRole("radio", { name: "Edytuj" }).click();
    const known = page.getByRole("button", { name: "Znam" }).first();
    const written = page.waitForRequest((request) => request.url().endsWith("/api/dashboard/me") && request.method() === "POST");
    await known.click();
    const ops = (await written).postDataJSON().ops as Array<{ op: string; change?: string }>;
    expect(ops.some((op) => op.op === "prefs" && op.change === "familiar")).toBe(true);
    await expect.poll(async () => (await snapshot(page))?.prefs.filter((pref: { familiar: boolean }) => pref.familiar).length).toBe(1);

    await page.evaluate(() => window.localStorage.clear());
    await open(page, "/dashboard/roadmap/chapters?subject=math");
    await page.getByRole("radio", { name: "Edytuj" }).click();
    await expect(page.getByRole("button", { name: "Znam" }).first()).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("the dev panel's sample history", () => {
  test("is a local preview: it opens on Start, writes nothing, and the server's data comes back", async ({ page }) => {
    await open(page, "/dashboard");
    const writes: string[] = [];
    page.on("request", (request) => request.url().includes("/api/dashboard/me") && request.method() !== "GET" && writes.push(request.url()));
    const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
    if (!(await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
    await pill.click();
    await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.goto("/dashboard/settings");
    await expect(page).toHaveURL(/\/dashboard\/settings$/);
    expect(writes).toEqual([]);

    await page.getByTitle("Dane podglądu panelu (tylko localhost)").click();
    const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET");
    await page.getByRole("button", { name: "Dane z serwera" }).click();
    expect((await loaded).status()).toBe(200);
    await expect(page.getByLabel("Imię", { exact: true })).toHaveValue(/^Ola/);
  });
});

/* ── B5 (2026-11-26): a running sitting comes back in a new browser ── */

/** Ends every simulation still open on the bank for the dev student, so a sitting can start (and nothing is left running). */
async function endOpenSittings(page: Page) {
  const response = await page.request.get("/api/dashboard/me", { headers: ORIGIN });
  if (!response.ok()) return;
  const me = (await response.json()) as { sessions: Array<{ id: string; kind: string; status: string }> };
  for (const session of me.sessions.filter((candidate) => candidate.kind === "simulation" && candidate.status === "in_progress")) {
    await page.request.post(`/api/dashboard/sessions/${session.id}/finish`, { headers: { ...ORIGIN, "content-type": "application/json" }, data: {} });
  }
}

test("a sitting started here is restored in a new browser: the answer typed and the running clock", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await endOpenSittings(page);
  try {
    await open(page, "/dashboard/simulations?paper=matura-2026-05-pol-pr");
    await page.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click");
    await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click");
    const field = page.locator("textarea").first();
    await field.waitFor({ timeout: 30_000 });
    await field.fill("Zadanie 1: odpowiedź");
    // The answer is saved on the bank a beat after typing stops.
    await page.waitForResponse((response) => response.url().includes("/api/dashboard/attempts") && response.request().method() === "POST", { timeout: 15_000 });

    // A new browser: nothing local, the same student.
    const fresh = await devPage(browser, baseURL);
    const other = fresh.context();
    await fresh.goto("/dashboard/simulations");
    const resume = fresh.getByRole("link", { name: "Wróć do arkusza" }).or(fresh.getByRole("button", { name: "Wróć do arkusza" })).first();
    await expect(resume).toBeVisible({ timeout: 30_000 });
    await expect(fresh.getByText("1 z 1 zadania").first()).toBeVisible();
    await resume.dispatchEvent("click");
    await expect(fresh.locator("textarea").first()).toHaveValue("Zadanie 1: odpowiedź", { timeout: 30_000 });
    // The clock runs from the bank's own start: two readings a few seconds apart differ.
    const clock = fresh.getByRole("timer").first();
    const first = await clock.textContent();
    await fresh.waitForTimeout(2500);
    expect(await clock.textContent()).not.toBe(first);

    // The director's two shapes from before B5, on another paper, while this one is open on the bank: a paper opened on
    // its cover and never started (sealed, no tasks), and a started copy whose bank sitting is gone (tasks, no open
    // session); plus a started one with no tasks. None may read "W toku", on the hero or on a card.
    await fresh.goto("/dashboard/simulations");
    await expect(fresh.getByText("1 z 1 zadania").first()).toBeVisible({ timeout: 30_000 });
    const runningLabels = await fresh.getByText("W toku", { exact: true }).count();
    // Written from a page the app doesn't run on: open, its own save would go over the change.
    await fresh.goto("/site.webmanifest");
    await fresh.evaluate(() => {
      const key = Object.keys(localStorage).find((candidate) => candidate.startsWith("examax:dashboard:v1:"))!;
      const state = JSON.parse(localStorage.getItem(key)!);
      const base = { profileId: state.activeProfileId, startedAt: new Date(Date.now() - 60_000).toISOString(), deadline: new Date(Date.now() + 3_600_000).toISOString(), status: "in_progress", answers: {}, timeMs: {}, flagged: [], current: 0, sealed: false };
      state.simulations.push({ ...base, id: "sim_stale_full", paperId: "matura-2026-05-mat-pp", questionIds: ["00000000-0000-4000-8000-000000000000"] });
      state.simulations.push({ ...base, id: "sim_stale_empty", paperId: "matura-2026-05-mat-pp", questionIds: [] });
      state.simulations.push({ ...base, id: "sim_stale_sealed", paperId: "matura-2026-05-mat-pp", questionIds: [], sealed: true });
      localStorage.setItem(key, JSON.stringify(state));
    });
    await fresh.goto("/dashboard/simulations");
    await expect
      .poll(() => fresh.evaluate(() => {
        const key = Object.keys(localStorage).find((candidate) => candidate.startsWith("examax:dashboard:v1:"))!;
        const sims = JSON.parse(localStorage.getItem(key)!).simulations as Array<{ id: string; status: string }>;
        return sims.filter((sim) => sim.id.startsWith("sim_stale")).map((sim) => `${sim.id}:${sim.status}`).join(",");
      }), { timeout: 30_000 })
      .toBe("sim_stale_full:ended,sim_stale_sealed:in_progress");
    // The hero's running sitting is the bank's open one (1 task), and no card gained a "W toku".
    await expect(fresh.getByText("1 z 1 zadania").first()).toBeVisible();
    await expect(fresh.getByText("W toku", { exact: true })).toHaveCount(runningLabels);
    // The line the director saw on a stale card on 26 Nov.
    await expect(fresh.getByText(/0 z 0 zadań/)).toHaveCount(0);
    await other.close();
  } finally {
    await endOpenSittings(page);
  }
});
