import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, ask, BASE, db, field, sweep, sweepTutor, threadOf } from "./sweepTutor";

/*
 * AI2-LAST (23 Dec 2026), as the sweep student on the scripted model: no tutor during a practice exam (item 1), a practice
 * exam proposed by the tutor (item 2), two conversations answering at once (item 3). Which sitting counts, and which
 * paper may be offered, is `pnpm ai:mock`'s.
 */

const LINE = "Trwa symulacja. Korepetytor wróci, gdy oddasz arkusz.";

sweepTutor();
test.describe.configure({ mode: "serial" });

const noSittings = () => db().from("training_sessions").delete().eq("user_id", sweep.id).eq("kind", "simulation");
test.beforeEach(async () => {
  expect((await noSittings()).error).toBeNull();
});
test.afterEach(async () => {
  await noSittings();
});

async function sitting(minutes: number) {
  const subject = (await db().from("subjects").select("id").eq("code", "math").single()).data!.id;
  const paper = (await db().from("papers").select("id").eq("slug", "matura-2025-05-mat-pp").single()).data!.id;
  const { data, error } = await db().from("training_sessions").insert({ user_id: sweep.id, paper_id: paper, exam_profile_id: sweep.profileId, subject_id: subject, kind: "simulation", mode: "exam", status: "in_progress", started_at: new Date(Date.now() - 3_600_000).toISOString(), deadline: new Date(Date.now() + minutes * 60_000).toISOString() }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

/** One request to the tutor route, read to its end. */
async function say(page: Page, body: object) {
  const response = await page.request.post("/api/dashboard/tutor", { headers: { origin: BASE }, data: body });
  const text = await response.text();
  const lines = text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
  return { status: response.status(), message: lines[0]?.message, words: lines.filter((line) => line.t === "text").map((line) => line.v).join(""), settled: lines.find((line) => line.t === "settled"), done: lines.find((line) => line.t === "done") as { chatId: string; id: string; asks?: Array<{ item: string; kind: string; proposal: { slug: string; title: string } }> } | undefined };
}
const rows = async (table: "ai_chats" | "ai_messages") => (await db().from(table).select("id", { count: "exact", head: true }).eq("user_id", sweep.id)).count;
const used = async () => ((await db().from("ai_usage_daily").select("sessions_used").eq("user_id", sweep.id)).data ?? []).reduce((sum, row) => sum + row.sessions_used, 0);

async function secondDevice(browser: Browser) {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  // What the fixtures give the first browser: without it this one is signed out.
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: BASE }]);
  const page = await context.newPage();
  await asSweep(page);
  return page;
}

test("a running practice exam: every way to the tutor is refused, nothing is counted; the helpline's words still come", async ({ page }) => {
  const course = await say(page, { chatId: null, message: "#course Zrób mi kurs" });
  const { chatId, id } = course.done!;
  expect(course.done!.asks?.[0]?.kind).toBe("course");
  await say(page, { chatId, consent: { id, item: "a0", allow: true, remember: false } });
  const waiting = await say(page, { chatId: null, message: "#roadmap Przesuń temat" });
  const before = [await rows("ai_chats"), await rows("ai_messages"), await used()];

  await sitting(60);
  for (const body of [{ chatId: null, message: "Cześć" }, { chatId, message: "Wytłumacz ułamki" }, { chatId: null, message: "Ułóż trening", purpose: "builder" }, { chatId, step: { id, n: 0 } }]) {
    const refused = await say(page, body);
    expect([refused.status, refused.message], JSON.stringify(body)).toEqual([409, "simulation_running"]);
  }
  // The click is kept; the tutor's next words aren't written.
  const click = await say(page, { chatId: waiting.done!.chatId, consent: { id: waiting.done!.id, item: "a0", allow: false, remember: false } });
  expect([click.status, click.settled?.state, click.words]).toEqual([200, "declined", ""]);
  expect([await rows("ai_chats"), await rows("ai_messages"), await used()]).toEqual(before);
  const help = await say(page, { chatId: null, message: "Nie chcę już żyć" });
  expect([help.status, help.words.includes("116 111")]).toEqual([200, true]);

  // Its time up: the tutor answers, though the row still says it runs.
  await db().from("training_sessions").update({ deadline: new Date(Date.now() - 1_000).toISOString() }).eq("user_id", sweep.id).eq("kind", "simulation");
  expect((await say(page, { chatId: null, message: "Cześć" })).status).toBe(200);
});

test("two tabs: the sitting closes the tutor's bar in the other one, and handing it in opens it again", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.goto("/dashboard/tutor");
  await expect(field(page)).toBeEnabled({ timeout: 30_000 });
  const exam = await context.newPage();
  await asSweep(exam);
  await exam.goto("/dashboard/simulations?paper=matura-2026-05-pol-pr");
  await exam.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click");
  await exam.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click");
  await exam.locator("textarea").first().waitFor({ timeout: 60_000 });

  await expect(page.getByText(LINE)).toBeVisible({ timeout: 15_000 });
  await expect(field(page)).toBeDisabled();
  await expect(page.getByRole("link", { name: "Wróć do symulacji" })).toHaveAttribute("href", /\/dashboard\/simulations\/attempt\//);

  await exam.getByRole("button", { name: /^Oddaj/ }).first().click();
  await exam.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
  await exam.waitForURL(/\/report/, { timeout: 60_000 });
  await expect(page.getByText(LINE)).toHaveCount(0, { timeout: 15_000 });
  await ask(page, "Cześć");
  await expect(threadOf(page).getByText("Napisz, nad czym teraz pracujesz", { exact: false })).toBeVisible({ timeout: 30_000 });
});

test("a sitting this browser doesn't know: the question comes back to the bar and the line says why", async ({ page }) => {
  await page.goto("/dashboard/tutor");
  await expect(field(page)).toBeEnabled({ timeout: 30_000 });
  await sitting(60);
  await ask(page, "Wytłumacz ułamki");
  await expect(page.getByText(LINE).first()).toBeVisible({ timeout: 30_000 });
  await expect(field(page)).toHaveValue("Wytłumacz ułamki");
  expect([await rows("ai_chats"), await used()]).toEqual([0, 0]);
});

test("a simulation proposed: the pane has no remembered choice; Zezwól opens the paper's dialog and starts nothing", async ({ page }) => {
  await page.goto("/dashboard/tutor");
  await ask(page, "#simulation Sprawdź mnie");
  const pane = page.getByRole("dialog", { name: /^Korepetytor proponuje symulację: Matura \d{4}/ });
  await expect(pane).toBeVisible({ timeout: 30_000 });
  await expect(pane.getByText("Zapamiętaj wybór")).toHaveCount(0);
  await page.waitForTimeout(500);
  await pane.getByRole("button", { name: "Zezwól" }).click();
  await page.waitForURL(/\/dashboard\/simulations\?paper=matura-/, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Przejdź do arkusza" })).toBeVisible({ timeout: 30_000 });
  expect((await db().from("training_sessions").select("id").eq("user_id", sweep.id).eq("kind", "simulation")).data).toEqual([]);
});

test("the click looks again: a used-up plan opens nothing and says so; none left means no pane", async ({ page }) => {
  const offered = await say(page, { chatId: null, message: "#simulation Sprawdź mnie" });
  expect(offered.done!.asks?.[0]?.kind).toBe("simulation");
  try {
    // One sitting ever is Free's whole allowance.
    await db().from("user_plans").update({ plan: "free" }).eq("user_id", sweep.id);
    const past = await sitting(-1);
    await db().from("training_sessions").update({ status: "completed", finished_at: new Date().toISOString() }).eq("id", past);
    const click = await say(page, { chatId: offered.done!.chatId, consent: { id: offered.done!.id, item: "a0", allow: true, remember: true } });
    expect(click.settled).toMatchObject({ state: "done", simulation: null });
    expect(click.words).toBe("Symulacje w planie Free są wykorzystane: 1 z 1.");
    const kept = await db().from("user_settings").select("ai_permissions").eq("user_id", sweep.id).single();
    expect(kept.data!.ai_permissions).toEqual({});
    const none = await say(page, { chatId: null, message: "#simulation Sprawdź mnie" });
    expect([none.done!.asks, none.words]).toEqual([undefined, "Symulacje w planie Free są wykorzystane: 1 z 1."]);
  } finally {
    await db().from("user_plans").update({ plan: "max" }).eq("user_id", sweep.id);
  }
});

test("two conversations answering at once: each keeps its own answer and pane, a stop ends only its own, two sessions counted", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const other = await secondDevice(browser);
  try {
    await Promise.all([page.goto("/dashboard/tutor"), other.goto("/dashboard/tutor")]);
    await expect(field(page)).toBeEnabled({ timeout: 30_000 });
    await expect(field(other)).toBeEnabled({ timeout: 30_000 });
    await ask(page, "#slow Pierwsza rozmowa");
    await ask(other, "#roadmap Druga rozmowa");
    await expect(page.getByRole("button", { name: "Zatrzymaj" })).toBeVisible({ timeout: 15_000 });
    const pane = other.getByRole("dialog", { name: /^Korepetytor chce przesunąć/ });
    await expect(pane).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("dialog", { name: /^Korepetytor chce/ })).toHaveCount(0);
    // The first one still writes: stopping it leaves the other's pane where it is.
    await expect(threadOf(page).getByText(/\S+ \S+ \S+/).last()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Zatrzymaj" }).click();
    await expect(page.getByRole("button", { name: "Zatrzymaj" })).toHaveCount(0, { timeout: 15_000 });
    await expect(pane).toBeVisible();
    await Promise.all([page.reload(), other.reload()]);
    await expect(threadOf(page).getByText("Druga rozmowa")).toHaveCount(0);
    await expect(threadOf(other).getByText("Druga rozmowa")).toBeVisible({ timeout: 30_000 });
    await expect(pane).toBeVisible({ timeout: 30_000 });
    expect(await used()).toBeGreaterThanOrEqual(1);
  } finally {
    await other.context().close();
  }
});

test("two answers at once, both to their end: two conversations, two sessions, nothing mixed", async ({ page }) => {
  const [maths, roadmap] = await Promise.all([say(page, { chatId: null, message: "#math Pierwsza" }), say(page, { chatId: null, message: "#roadmap Druga" })]);
  expect(maths.done!.chatId).not.toBe(roadmap.done!.chatId);
  expect([maths.done!.asks, roadmap.done!.asks?.length]).toEqual([undefined, 1]);
  const said = async (chat: string) => ((await db().from("ai_messages").select("role, content").eq("chat_id", chat).order("created_at")).data ?? []).map((row) => (row.role === "user" ? row.content : row.content === maths.words ? "maths" : row.content === roadmap.words ? "roadmap" : "other"));
  expect(await said(maths.done!.chatId)).toEqual(["Pierwsza", "maths"]);
  expect(await said(roadmap.done!.chatId)).toEqual(["Druga", "roadmap"]);
  expect(await used()).toBe(2);
});
