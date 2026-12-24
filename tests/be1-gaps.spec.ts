import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, db, sweep, sweepTutor } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * BE1-gaps and BUILDER (23 Dec 2026): what a student makes in one browser is in an empty one, what they delete there is
 * gone in the first after a reload and in SQL, and another student reads none of it. The conversations have their own
 * file (be1-fresh-device). As the sweep student on Max, their second device the same account with nothing saved.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const PAPER = "matura-2025-05-mat-pp";
const TOPICS = ["math.planimetria.pola-i-obwody-figur"];

test.beforeEach(async () => {
  test.setTimeout(240_000);
  for (const table of ["tutor_agents", "practice_templates", "training_sessions"]) expect((await db().from(table).delete().eq("user_id", sweep.id)).error, table).toBeNull();
});
test.afterAll(async () => {
  if (sweep.id) for (const table of ["tutor_agents", "practice_templates", "training_sessions"]) await db().from(table).delete().eq("user_id", sweep.id);
});

/** Another device: a browser with nothing saved, signed in as the sweep student. */
async function freshDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: "http://localhost:3000" }]);
  const page = await context.newPage();
  await asSweep(page);
  return page;
}

/** Opens a page once its first snapshot from the server is in, so the sync is on before anything changes. */
async function open(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET", { timeout: 60_000 });
  await page.goto(path);
  await loaded;
  await page.waitForLoadState("networkidle").catch(() => undefined);
}

const rowsOf = async (table: string, columns: string) => {
  const { data, error } = await db().from(table).select(columns).eq("user_id", sweep.id);
  expect(error, table).toBeNull();
  return (data ?? []) as unknown as Array<Record<string, unknown>>;
};
const link = (settings: object) => `/dashboard/training/new?t=${Buffer.from(JSON.stringify({ v: 1, s: "math", t: TOPICS, d: "mixed", m: "learning", n: 5, ...settings })).toString("base64url")}`;

/** Starts what the builder shows and returns the server's session. */
async function start(page: Page) {
  const answer = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/questions" && response.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const response = await answer;
  expect(response.status(), await response.text()).toBe(200);
  await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 60_000 });
  return ((await response.json()) as { sessionId: string }).sessionId;
}

test("a tutor and a memory note: in an empty browser; deleted there, gone here and in SQL", async ({ page, browser }) => {
  await open(page, "/dashboard/tutor/agents");
  await page.getByRole("button", { name: "Nowy korepetytor" }).click();
  await page.getByPlaceholder("Nazwij korepetytora").fill("Pilnowacz");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Czym się zajmuje").fill("Pilnuje matematyki.");
  await page.getByRole("dialog").getByRole("button", { name: "Utwórz korepetytora" }).click();
  await expect.poll(async () => (await rowsOf("tutor_agents", "name, purpose")).map((row) => row.name), { timeout: 20_000 }).toEqual(["Pilnowacz"]);
  await open(page, "/dashboard/tutor/memory");
  await page.getByRole("button", { name: "Dodaj wpis" }).first().click();
  await page.getByLabel(/^Nowy wpis: /).fill("Zapisane na pierwszym urządzeniu");
  await page.getByLabel(/^Nowy wpis: /).press("Enter");
  await expect.poll(async () => (await rowsOf("tutor_memory", "text")).map((row) => row.text), { timeout: 20_000 }).toContain("Zapisane na pierwszym urządzeniu");

  const second = await freshDevice(browser);
  try {
    await open(second, "/dashboard/tutor/memory");
    const note = second.getByRole("listitem").filter({ hasText: "Zapisane na pierwszym urządzeniu" });
    await expect(note).toBeVisible({ timeout: 30_000 });
    await note.hover();
    await note.getByRole("button", { name: "Usuń wpis" }).click();
    await expect.poll(async () => (await rowsOf("tutor_memory", "text")).map((row) => row.text), { timeout: 20_000 }).not.toContain("Zapisane na pierwszym urządzeniu");
    await open(second, "/dashboard/tutor/agents");
    await second.getByRole("link", { name: "Pilnowacz — ustawienia" }).click({ timeout: 30_000 });
    await expect(second.getByText("Pilnuje matematyki.").first()).toBeVisible();
    await second.locator("main").getByRole("button", { name: "Usuń", exact: true }).click();
    await second.getByRole("dialog").getByRole("button", { name: "Usuń", exact: true }).click();
    await expect.poll(async () => (await rowsOf("tutor_agents", "name")).length, { timeout: 20_000 }).toBe(0);
  } finally {
    await second.context().close();
  }
  await open(page, "/dashboard/tutor/agents");
  await expect(page.getByRole("link", { name: "Pilnowacz — ustawienia" })).toHaveCount(0);
  await open(page, "/dashboard/tutor/memory");
  await expect(page.getByText("Zapisane na pierwszym urządzeniu")).toHaveCount(0);
});

test("a training's own settings: a draft answer, the points, the sheet and the help are the same on another device", async ({ page, browser }) => {
  const help = { explain: "short", hints: "1", similar: "off", chat: "off" };
  await open(page, link({ k: ["text", "open"], a: { points: "hidden", formulas: "hidden", help } }));
  const session = await start(page);
  await page.locator("main textarea, main input[type=text], main input:not([type])").first().fill("Zaczęta odpowiedź");
  await expect.poll(async () => ((await db().from("session_tasks").select("draft_text").eq("session_id", session)).data ?? []).map((row) => row.draft_text), { timeout: 30_000 }).toContain("Zaczęta odpowiedź");
  const kept = (await rowsOf("training_sessions", "filters"))[0].filters as { settings?: object };
  expect(kept.settings).toEqual({ points: "hidden", formulas: "hidden", ...help });

  const second = await freshDevice(browser);
  try {
    await open(second, "/dashboard/recent");
    const title = (await rowsOf("training_sessions", "title"))[0].title as string;
    await second.locator("main").getByText(title).first().click({ timeout: 30_000 });
    await expect(second.locator("main textarea, main input[type=text], main input:not([type])").first()).toHaveValue("Zaczęta odpowiedź", { timeout: 30_000 });
    for (const device of [page, second]) {
      await expect(device.getByRole("heading", { name: /^Zadanie [\d.]+\.$/ })).toHaveCount(1);
      await expect(device.getByRole("button", { name: "Wzory" })).toHaveCount(0);
      await expect(device.getByText("Masz pytanie? Zapytaj Korepetytora")).toHaveCount(0);
    }
  } finally {
    await second.context().close();
  }
});

test("a saved training keeps papers, years, kinds and order, and starts with them on another device", async ({ page, browser }) => {
  await open(page, link({ t: [], n: 3, k: ["choice"], a: { papers: [PAPER], years: [2025], order: "paper" } }));
  await page.getByLabel("Nazwa", { exact: true }).fill("Z jednego arkusza");
  const keep = page.getByRole("switch", { name: "Zapisz jako własny" });
  if ((await keep.getAttribute("aria-checked")) !== "true") await keep.click();
  await start(page);
  await expect.poll(async () => (await rowsOf("practice_templates", "title")).length, { timeout: 20_000 }).toBe(1);

  const second = await freshDevice(browser);
  try {
    await open(second, "/dashboard/training/custom");
    const answer = second.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/questions" && response.request().method() === "POST", { timeout: 60_000 });
    await second.getByRole("listitem").filter({ hasText: "Z jednego arkusza" }).getByRole("button", { name: "Uruchom" }).click({ timeout: 30_000 });
    const { sessionId } = (await (await answer).json()) as { sessionId: string };
    const { data } = await db().from("session_tasks").select("position, tasks!inner(number, type, papers!inner(slug))").eq("session_id", sessionId).order("position");
    const tasks = data as unknown as Array<{ tasks: { number: string; type: string; papers: { slug: string } } }>;
    expect(tasks.length).toBe(3);
    expect(new Set(tasks.map((row) => row.tasks.papers.slug))).toEqual(new Set([PAPER]));
    expect(tasks.every((row) => ["closed_single", "closed_multi", "true_false", "match"].includes(row.tasks.type))).toBe(true);
    const numbers = tasks.map((row) => Number(row.tasks.number.split(".")[0]));
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  } finally {
    await second.context().close();
  }
});

test("a sitting's note and flag come back when it is taken up in another browser", async ({ page, browser }) => {
  await open(page, `/dashboard/simulations?paper=${PAPER}`);
  await page.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click");
  await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click");
  await page.locator("textarea").first().waitFor({ timeout: 60_000 });
  await page.getByRole("button", { name: "Narzędzia", exact: true }).click();
  await page.getByRole("button", { name: "Notatki", exact: true }).click();
  await page.getByLabel(/^Notatka do zadania/).fill("Wrócić do wzoru");
  await page.getByLabel(/^Notatka do zadania/).press("Enter");
  await page.getByRole("button", { name: /^Zamknij/ }).last().click();
  await page.getByRole("button", { name: "Oznacz na później" }).first().click();
  await expect.poll(async () => (await rowsOf("simulation_notes", "text")).map((row) => row.text), { timeout: 30_000 }).toEqual(["Wrócić do wzoru"]);
  const session = (await rowsOf("training_sessions", "id"))[0].id as string;
  await expect.poll(async () => ((await db().from("session_tasks").select("id").eq("session_id", session).eq("flagged", true)).data ?? []).length, { timeout: 30_000 }).toBe(1);

  const second = await freshDevice(browser);
  try {
    await open(second, `/dashboard/simulations?paper=${PAPER}`);
    await second.getByRole("link", { name: "Wróć do arkusza" }).last().click({ timeout: 30_000 });
    await second.locator("textarea").first().waitFor({ timeout: 60_000 });
    await second.getByRole("button", { name: "Narzędzia", exact: true }).click();
    await second.getByRole("button", { name: "Notatki", exact: true }).click();
    await expect(second.getByText("Wrócić do wzoru")).toBeVisible();
    await expect(second.getByText("Do sprawdzenia", { exact: true }).first()).toBeVisible();
  } finally {
    await second.context().close();
  }
});

test("another student reads none of it, and Free is refused the Pro settings", async ({ page, request }) => {
  await open(page, link({ a: { points: "hidden" } }));
  await page.getByLabel("Nazwa", { exact: true }).fill("Tylko mój trening");
  await start(page);
  await expect.poll(async () => (await rowsOf("training_sessions", "title"))[0]?.title, { timeout: 20_000 }).toBe("Tylko mój trening");
  // `request` is the dev student, without the sweep cookie.
  const headers = { origin: "http://localhost:3000", cookie: "examax-dev-student=1" };
  for (const parts of ["core", "history", `activity&profile=${sweep.profileId}`]) {
    const read = await request.get(`/api/dashboard/me?parts=${parts}`, { headers });
    expect(await read.text(), parts).not.toContain("Tylko mój trening");
  }
  expect((await db().from("user_plans").update({ plan: "free" }).eq("user_id", sweep.id)).error).toBeNull();
  try {
    const ask = (extra: object) => page.request.post("/api/dashboard/questions", { headers: { origin: "http://localhost:3000" }, data: { subject: "math", exam: "matura", level: "basic", topicKeys: [], count: 3, mode: "learning", ...extra } });
    for (const extra of [{ papers: [PAPER] }, { years: [2025] }]) {
      const refused = await ask(extra);
      expect(await refused.text(), JSON.stringify(extra)).toContain("EX403");
    }
    expect((await ask({ order: "random", settings: { points: "hidden" } })).status()).toBe(200);
  } finally {
    await db().from("user_plans").update({ plan: "max" }).eq("user_id", sweep.id);
  }
});
