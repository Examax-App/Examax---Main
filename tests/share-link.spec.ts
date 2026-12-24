import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { devStudentEnv, sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";
import { canReadQr, readQr } from "./readQr";
import { asSweep, BASE, db, sweep, sweepTutor } from "./sweepTutor";

/*
 * SHARE-LINK (24 Dec 2026): the builder's QR code and link hold /t/<code>, which opens the form with the same settings
 * for anyone; nothing starts by itself, a sent code never changes, and a wrong one says so in one line. The sweep
 * student sends (Max); the shared dev student is the other person. SHARE_SHOTS=<dir>: the form at 1440 and 390, light
 * and dark.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const SETTINGS = { v: 1, s: "math", t: ["math.liczby.ulamki-zwykle-i-dziesietne", "math.liczby.potegi-i-pierwiastki"], d: "mixed", m: "test", n: 7, p: { shares: [70, 30], order: "sequence" } };
const encoded = (settings: object) => Buffer.from(JSON.stringify(settings)).toString("base64url");
const ADDRESS = new RegExp(`^${BASE}/t/[2-9a-km-np-z]{13}$`);
const form = (page: Page) => page.getByRole("dialog", { name: "Nowy trening" });
const drawn = (page: Page) => form(page).getByRole("img", { name: "Kod QR tego treningu" });
const shares = async () => (await db().from("training_shares").select("code, settings, used_at").eq("owner_id", sweep.id).order("created_at")).data ?? [];
const started = async (id: string) => (await db().from("training_sessions").select("id", { count: "exact", head: true }).eq("user_id", id)).count;
const settingsIn = (url: string) => JSON.parse(Buffer.from(new URL(url).searchParams.get("t")!, "base64url").toString()) as Record<string, unknown>;

/** The builder on these settings, its code drawn. */
async function builder(page: Page, settings: object = SETTINGS) {
  await page.goto(`/dashboard/training/new?t=${encoded(settings)}`);
  await expect(drawn(page)).toBeVisible({ timeout: 60_000 });
}
/** The address the drawn code holds, read off the screen as a camera would. */
async function scan(page: Page, name: string) {
  const picture = test.info().outputPath(`${name}.png`);
  await drawn(page).screenshot({ path: picture, scale: "device" });
  const [address] = readQr(picture);
  expect(address, name).toMatch(ADDRESS);
  return address;
}
/** The link from "Udostępnij", copied. */
async function copy(page: Page) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await form(page).getByRole("button", { name: "Udostępnij", exact: true }).click();
  const share = page.getByRole("dialog", { name: "Udostępnij" });
  await share.getByRole("button", { name: "Kopiuj link" }).click();
  await expect(share.getByRole("button", { name: "Skopiowano" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(await share.getByLabel("Link do treningu").inputValue());
  await share.getByRole("button", { name: "Gotowe" }).click();
  return link;
}
const cookie = (name: string, value: string) => ({ name, value, url: BASE });
/** Another browser: signed out, or as the shared dev student. */
async function other(browser: Browser, signedIn: boolean) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (signedIn) await context.addCookies([cookie("examax-dev-student", "1")]);
  return { context, page: await context.newPage() };
}
const lastCode = (link: string) => link.split("/").at(-1)!;

test.beforeEach(async () => {
  await db().from("training_shares").delete().eq("owner_id", sweep.id);
});
test.afterAll(async () => {
  if (sweep.id) await db().from("training_shares").delete().eq("owner_id", sweep.id);
});

test("the drawn and the downloaded code open the same settings for another student, and nothing starts", async ({ page, browser }) => {
  test.skip(!canReadQr, "macOS's QR reader");
  test.setTimeout(180_000);
  await builder(page);
  await expect(form(page).getByText(/math\./)).toHaveCount(0);
  const address = await scan(page, "drawn-light");
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
  expect(await scan(page, "drawn-dark")).toBe(address);
  const [download] = await Promise.all([page.waitForEvent("download"), form(page).getByRole("button", { name: "Pobierz kod QR" }).click()]);
  const file = test.info().outputPath("downloaded.png");
  await download.saveAs(file);
  expect(readQr(file)).toEqual([address]);
  expect(readFileSync(file).readUInt32BE(16), "the picture's width").toBeGreaterThanOrEqual(1024);
  await expect.poll(async () => (await shares())[0]?.used_at).toBeTruthy();
  expect(await shares()).toHaveLength(1);

  const { context, page: second } = await other(browser, true);
  const { data: users } = await db().auth.admin.listUsers({ perPage: 1000 });
  const theirId = users.users.find((user) => user.email === devStudentEnv()?.email)!.id;
  const before = [await started(sweep.id), await started(theirId)];
  const [opened] = await Promise.all([second.waitForRequest(/\/dashboard\/training\/new\?t=/), second.goto(address)]);
  expect(settingsIn(opened.url())).toMatchObject(SETTINGS);
  await expect(form(second).getByRole("slider", { name: "Liczba zadań" })).toHaveAttribute("aria-valuenow", "7", { timeout: 60_000 });
  // Opened twice: the same again.
  await second.goto(address);
  await expect(form(second)).toBeVisible({ timeout: 60_000 });
  await second.waitForTimeout(2_000);
  await expect(second.getByRole("region", { name: "Pytanie 1" })).toHaveCount(0);
  // Topics by name, also one the other student's exam doesn't have; never a key.
  await expect(form(second).getByText(/math\./)).toHaveCount(0);
  expect([await started(sweep.id), await started(theirId)]).toEqual(before);
  await context.close();
});

test("one code follows the form until it is copied; a sent one never changes", async ({ page, request }) => {
  test.setTimeout(120_000);
  await builder(page);
  const count = form(page).getByRole("slider", { name: "Liczba zadań" });
  await count.focus();
  for (let n = 0; n < 3; n += 1) await count.press("ArrowLeft");
  await expect.poll(async () => (await shares())[0]?.settings.n, { timeout: 15_000 }).toBe(4);
  expect(await shares()).toHaveLength(1);
  const sent = await copy(page);
  expect(sent).toMatch(ADDRESS);
  await count.focus();
  await count.press("ArrowRight");
  await expect.poll(async () => (await shares()).length, { timeout: 15_000 }).toBe(2);
  const [first, next] = await shares();
  expect(first).toMatchObject({ code: lastCode(sent), settings: { n: 4 }, used_at: expect.any(String) });
  expect(next).toMatchObject({ settings: { n: 5 }, used_at: null });
  const opened = await request.get(sent, { maxRedirects: 0 });
  expect(settingsIn(new URL(opened.headers().location, BASE).href).n).toBe(4);
  // What a row holds: the settings alone.
  expect(Object.keys(first.settings).every((key) => ["v", "s", "t", "d", "m", "n", "e", "l", "p", "k", "a"].includes(key))).toBe(true);
});

test("signed out: login, the code kept in a cookie only the server reads, then the form, once", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await builder(page);
  const sent = await copy(page);
  const { context, page: second } = await other(browser, false);
  await second.goto(sent);
  await expect(second).toHaveURL(`${BASE}/login`);
  const [kept] = (await context.cookies(`${BASE}/dashboard`)).filter((entry) => entry.name === "examax-share");
  expect(kept).toMatchObject({ value: lastCode(sent), httpOnly: true, sameSite: "Lax", path: "/dashboard" });
  expect(kept.expires * 1000 - Date.now()).toBeLessThanOrEqual(3_600_000);
  // Signed in from another tab, as an e-mail's link does; every sign-in lands on /dashboard/enter.
  await context.addCookies([cookie("examax-dev-student", "1"), cookie("examax-dev-as", "sweep")]);
  const tab = await context.newPage();
  // The form takes the settings and tidies its address, so they are read from the request.
  const [opened] = await Promise.all([tab.waitForRequest(/\/dashboard\/training\/new\?t=/), tab.goto("/dashboard/enter")]);
  expect(settingsIn(opened.url())).toMatchObject(SETTINGS);
  await expect(form(tab).getByRole("slider", { name: "Liczba zadań" })).toHaveAttribute("aria-valuenow", "7", { timeout: 60_000 });
  expect((await context.cookies(`${BASE}/dashboard`)).some((entry) => entry.name === "examax-share")).toBe(false);
  await tab.goto("/dashboard/enter");
  await expect(tab).toHaveURL(`${BASE}/dashboard`);
  await context.close();
});

test("a wrong code: one line and a button; too many are turned away; a preview gets a neutral title", async ({ page, browser, playwright }) => {
  test.setTimeout(120_000);
  for (const code of ["2222222222222", "x", "2222222222222%2F..", "https%3A%2F%2Fevil.example"]) {
    await page.goto(`/t/${code}`);
    await expect(page.getByRole("heading", { name: "Ten link nie działa" })).toBeVisible({ timeout: 30_000 });
    expect(new URL(page.url()).origin).toBe(BASE);
    await expect(page.getByRole("link", { name: "Przejdź do panelu" })).toHaveAttribute("href", "/dashboard");
  }
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const { context, page: visitor } = await other(browser, false);
  await visitor.goto("/t/2222222222222");
  await expect(visitor.getByRole("link", { name: "Wróć na stronę główną" })).toHaveAttribute("href", "/");
  await context.close();

  await builder(page);
  const code = lastCode(await copy(page));
  const at = (ip: string) => playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-real-ip": ip, "user-agent": "WhatsApp/2.23" } });
  const bot = await at("203.0.113.7");
  const preview = await bot.get(`/t/${code}`);
  expect(preview.status()).toBe(200);
  expect(await preview.text()).not.toMatch(/Sweep|ułamk|Potęgi/i);
  expect((await bot.get(`/t/${code}`, { maxRedirects: 0 })).headers()["x-robots-tag"]).toContain("noindex");
  const guesser = await at("203.0.113.8");
  for (let n = 0; n < 60; n += 1) expect((await guesser.get("/t/3333333333333", { maxRedirects: 0 })).status()).toBe(307);
  // Past the limit even a good code opens nothing.
  expect(new URL((await guesser.get(`/t/${code}`, { maxRedirects: 0 })).headers().location, BASE).pathname).toBe("/t");
});

test("a code that can't be made: one line, nothing to scan or copy; the next change tries again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/dashboard/shares", (route) => route.fulfill({ status: 503, json: { code: "EX503", message: "x" } }));
  await page.goto(`/dashboard/training/new?t=${encoded(SETTINGS)}`);
  await expect(form(page).getByText("Nie udało się utworzyć kodu QR.")).toBeVisible({ timeout: 60_000 });
  await expect(drawn(page)).toHaveCount(0);
  await expect(form(page).getByRole("button", { name: "Pobierz kod QR" })).toBeDisabled();
  await page.unroute("**/api/dashboard/shares");
  const count = form(page).getByRole("slider", { name: "Liczba zadań" });
  await count.focus();
  await count.press("ArrowLeft");
  await expect(drawn(page)).toBeVisible({ timeout: 15_000 });
});

test("calls made by hand: another student's code is neither changed nor closed, and only a training is saved", async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE, "sec-fetch-site": "same-origin", cookie: "examax-dev-student=1; examax-dev-as=sweep" } });
  const { data: users } = await db().auth.admin.listUsers({ perPage: 1 });
  const stranger = users.users.find((user) => user.id !== sweep.id)?.id ?? (await db().auth.admin.listUsers({ perPage: 2 })).data.users.find((user) => user.id !== sweep.id)!.id;
  const theirs = (await db().rpc("save_training_share", { p_user: stranger, p_settings: { v: 1 } })).data as string;
  try {
    const saved = await request.post("/api/dashboard/shares", { data: { t: encoded(SETTINGS), code: theirs } });
    expect((await saved.json()).code).not.toBe(theirs);
    expect(await (await request.post("/api/dashboard/shares/used", { data: { code: theirs } })).json()).toEqual({ used: false });
    expect((await db().from("training_shares").select("settings, used_at").eq("code", theirs).single()).data).toEqual({ settings: { v: 1 }, used_at: null });
    for (const body of [{}, { t: 5 }, { t: "x" }, { t: encoded({ v: 1, s: "history" }) }, { t: "a".repeat(5000) }, { t: encoded(SETTINGS), code: "x" }])
      expect((await request.post("/api/dashboard/shares", { data: body })).status(), JSON.stringify(body).slice(0, 40)).toBe(422);
    // What isn't a training's setting never reaches the row.
    const { code } = await (await request.post("/api/dashboard/shares", { data: { t: encoded({ ...SETTINGS, name: "Ala", user_id: stranger }) } })).json();
    const row = (await shares()).find((entry) => entry.code === code)!;
    expect(row.settings).not.toHaveProperty("name");
    expect(row.settings).not.toHaveProperty("user_id");
  } finally {
    await db().from("training_shares").delete().eq("code", theirs);
  }
});

test("pictures: the form and the wrong code's page", async ({ page }) => {
  test.skip(!process.env.SHARE_SHOTS, "SHARE_SHOTS=<dir>");
  test.setTimeout(180_000);
  await asSweep(page);
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await builder(page);
    await drawn(page).scrollIntoViewIfNeeded();
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${process.env.SHARE_SHOTS}/share-form-${width}-${theme}.png` });
      if (canReadQr) expect(await scan(page, `${width}-${theme}`)).toMatch(ADDRESS);
    }
    await page.goto("/t/x");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.SHARE_SHOTS}/share-wrong-${width}.png` });
  }
});
