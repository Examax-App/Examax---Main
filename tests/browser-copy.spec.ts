import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, BASE, db, sweep, sweepTutor } from "./sweepTutor";
import { mergeCopies } from "@/lib/dashboard/mergeCopies";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * What this browser keeps (24 Dec 2026): the tasks of the open sessions and of the most recent finished ones, never all of
 * them (60 sessions were 3.6 million characters), and two tabs that write at the same moment lose nothing of each other's.
 */

test.describe("two tabs' copies merged", () => {
  test("each side's change is kept, down to the field", () => {
    const base = { list: [{ id: "a", current: 1, answers: { x: 1 } as Record<string, number>, drafts: {} as Record<string, string> }, { id: "b", current: 1, answers: {}, drafts: {} }, { id: "gone", current: 0, answers: {}, drafts: {} }], usage: { day: "d", sessions: 1 } };
    const mine = structuredClone(base);
    mine.list[0].current = 3;
    mine.list[0].drafts = { y: "moje" };
    mine.list.unshift({ id: "mine", current: 0, answers: {}, drafts: {} });
    const theirs = structuredClone(base);
    theirs.list[0].answers = { x: 1, z: 2 };
    theirs.list[1].current = 7;
    theirs.list = [{ id: "theirs", current: 0, answers: {}, drafts: {} }, ...theirs.list.filter((item) => item.id !== "gone")];
    theirs.usage.sessions = 2;
    const out = mergeCopies(base, mine, theirs);
    expect(out.list.map((item) => item.id).sort()).toEqual(["a", "b", "mine", "theirs"]);
    expect(out.list.find((item) => item.id === "a")).toEqual({ id: "a", current: 3, answers: { x: 1, z: 2 }, drafts: { y: "moje" } });
    expect(out.list.find((item) => item.id === "b")?.current).toBe(7);
    expect(out.usage).toEqual({ day: "d", sessions: 2 });
  });
});

test.describe("on the bank", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
  test.describe.configure({ mode: "serial" });
  test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
  sweepTutor();

  const headers = { origin: BASE, "sec-fetch-site": "same-origin" };
  const region = (page: Page, n: number) => page.getByRole("region", { name: `Pytanie ${n}` });

  test("two practices moved on in two tabs at the same moment: each stays where the student is", async ({ page, context }) => {
    test.setTimeout(200_000);
    await db().from("training_sessions").delete().eq("user_id", sweep.id);
    const start = async () => {
      await page.route("**/api/dashboard/questions", async (route) => {
        const body = JSON.parse(route.request().postData() ?? "{}");
        await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 5, mode: "test" }) });
      });
      await page.goto("/dashboard/training/new");
      await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
      await page.waitForURL(/\/training\/session\//, { timeout: 60_000 });
      await expect(region(page, 1)).toBeVisible({ timeout: 60_000 });
      return page.url();
    };
    const first = await start();
    await start();
    const other = await context.newPage();
    await asSweep(other);
    await other.goto(first);
    await expect(region(other, 1)).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    // Both write inside the same 120 ms, three times over.
    const open = async (tab: Page) => tab.getByRole("button", { name: /^Pytanie \d+ z \d+/ }).click();
    for (const n of [2, 3, 4]) {
      await open(page);
      await open(other);
      await Promise.all([page.getByRole("button", { name: new RegExp(`^Pytanie ${n}(,|$)`) }).waitFor(), other.getByRole("button", { name: new RegExp(`^Pytanie ${n}(,|$)`) }).waitFor()]);
      await Promise.all([page, other].map((tab) => tab.evaluate((label) => { const at = Math.ceil(Date.now() / 1000) * 1000 + 500; return new Promise<void>((done) => setTimeout(() => { [...document.querySelectorAll("button")].find((button) => new RegExp(`^Pytanie ${label}(,|$)`).test(button.getAttribute("aria-label") ?? button.textContent ?? ""))?.click(); done(); }, at - Date.now())); }, n)));
      await expect(region(page, n)).toBeVisible({ timeout: 30_000 });
      await expect(region(other, n)).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1200);
      await expect(region(page, n)).toBeVisible();
      await expect(region(other, n)).toBeVisible();
    }
  });

  test("many finished trainings: the browser keeps the recent ones, and an older one still has its result and its tasks", async ({ page }) => {
    test.setTimeout(400_000);
    await db().from("training_sessions").delete().eq("user_id", sweep.id);
    const subjects = ["english", "polish", "math"];
    const made: string[] = [];
    for (let n = 0; n < 15; n++) {
      const response = await page.request.post("/api/dashboard/questions", { headers, data: { exam: "matura", level: "basic", subject: subjects[n % 3], topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 15, mode: "learning" } });
      const started = (await response.json()) as { sessionId: string; tasks: Array<{ sessionTaskId: string }>; };
      expect(response.ok(), JSON.stringify(started)).toBe(true);
      await page.request.post("/api/dashboard/attempts", { headers, data: { sessionTaskId: started.tasks[0].sessionTaskId, answer: { choice: "A" }, answerRaw: "A", timeMs: 1000 } });
      // Every task shown and the training handed in, written straight into its rows: the routes take ten hand-ins a minute.
      const now = new Date(Date.now() - (15 - n) * 1000).toISOString();
      const shown = await db().from("session_tasks").update({ delivered_at: now }).eq("session_id", started.sessionId).is("delivered_at", null);
      const over = await db().from("training_sessions").update({ status: "completed", finished_at: now }).eq("id", started.sessionId);
      expect([shown.error, over.error]).toEqual([null, null]);
      made.push(started.sessionId);
    }
    const sizes = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((key) => key.startsWith("examax:")).map((key) => [key.replace(/:[0-9a-f-]{36}$/, ""), localStorage.getItem(key)!.length])));
    const held = () => page.evaluate(() => new Set((JSON.parse(localStorage.getItem("examax:cke:v1") ?? "[]") as Array<[string, { sessionId: string }]>).map(([, entry]) => entry.sessionId)).size);
    await page.goto("/dashboard/training/history");
    await expect.poll(held, { timeout: 60_000 }).toBe(made.length);
    const list = () => page.locator("main a[href*='/dashboard/training/']").allInnerTexts();
    await expect.poll(async () => (await list()).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(made.length);
    await page.waitForTimeout(1500);
    const before = await list();
    // As large as each task is once its solution has been read, all of them kept: how a browser stood before the bound.
    await page.evaluate(() => {
      const rows = JSON.parse(localStorage.getItem("examax:cke:v1")!) as Array<[string, { hints?: string[] }]>;
      localStorage.setItem("examax:cke:v1", JSON.stringify(rows.map(([key, entry]) => [key, { ...entry, hints: ["x".repeat(4000)] }])));
    });
    const full = (await sizes())["examax:cke:v1"];
    // The next visit writes the history's page: only the recent ones stay.
    await page.reload();
    await expect.poll(held, { timeout: 60_000 }).toBeLessThan(made.length);
    const kept = await held();
    console.log("kept sessions", kept, "of", made.length, "; before", full, JSON.stringify(await sizes()));
    expect(kept).toBeGreaterThan(3);
    expect((await sizes())["examax:cke:v1"]).toBeLessThan(500_000);

    // The visit after it, before the history has come: the same names and results.
    await page.route((url) => url.searchParams.get("parts") === "history" && !url.searchParams.has("ids"), (route) => route.abort());
    await page.reload();
    await expect.poll(async () => (await list()).length, { timeout: 60_000 }).toBe(before.length);
    expect(await list()).toEqual(before);
    // The oldest one, opened: its tasks are read again.
    const read = page.waitForResponse((response) => response.url().includes(`ids=${made[0]}`));
    await page.goto(`/dashboard/training/session/${made[0]}`);
    expect((await read).ok()).toBe(true);
    await expect(page.getByRole("heading", { level: 1 }).or(page.getByRole("heading", { level: 2 })).first()).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => (await page.locator("main, body").first().innerText()).length, { timeout: 30_000 }).toBeGreaterThan(300);
    await expect(page.getByText("Nie ma takiego treningu")).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath("oldest.png"), fullPage: true });
  });
});
