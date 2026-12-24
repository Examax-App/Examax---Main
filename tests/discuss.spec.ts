import type { Page } from "@playwright/test";
import { sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";
import { asSweep, BASE, db, field, sweep, sweepTutor } from "./sweepTutor";

/*
 * "Omów" on finished work (23 Dec 2026): one click is one conversation with the message sent and that very training or
 * exam attached. Nothing is sent by an address, a reload or a second click; what can't be sent waits in the composer.
 * The sweep student on the scripted model.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

type Row = { role: string; content: string; attachments: Array<{ kind: string; ref: string; label: string }> | null };
const chats = async () => ((await db().from("ai_chats").select("id").eq("user_id", sweep.id)).data ?? []).length;
const questions = async () => ((await db().from("ai_messages").select("role, content, attachments").eq("user_id", sweep.id).eq("role", "user").order("created_at")).data ?? []) as Row[];
const headers = { origin: BASE };

/** A finished training on the bank, answered through the routes. */
async function training(page: Page, extra: object = {}) {
  const started = (await (await page.request.post("/api/dashboard/questions", { headers, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning", kinds: ["closed_single"], examProfileId: sweep.profileId, ...extra } })).json()) as { sessionId: string; tasks: Array<{ sessionTaskId: string }> };
  await page.request.post("/api/dashboard/attempts", { headers, data: { sessionTaskId: started.tasks[0].sessionTaskId, answer: { choice: "A" }, answerRaw: "A", timeMs: 1000 } });
  expect((await page.request.post(`/api/dashboard/sessions/${started.sessionId}/finish`, { headers })).ok()).toBe(true);
  return started.sessionId;
}
type Started = { sessionId: string; tasks: Array<{ sessionTaskId: string }> };
/** A training of several tasks, only its first one delivered. */
const startedTraining = async (page: Page, count: number) => {
  const response = await page.request.post("/api/dashboard/questions", { headers, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count, mode: "learning", kinds: ["closed_single"], examProfileId: sweep.profileId } });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Started;
};
const answerFirst = async (page: Page, { tasks }: Started) => expect((await page.request.post("/api/dashboard/attempts", { headers, data: { sessionTaskId: tasks[0].sessionTaskId, answer: { choice: "A" }, answerRaw: "A", timeMs: 1000 } })).ok()).toBe(true);
/** One message past the app: the reply's words. */
const sayByHand = async (page: Page, { message, bank, attachment }: { message: string; bank: string; attachment?: object }) =>
  (await (await page.request.post("/api/dashboard/tutor", { headers, data: { chatId: null, message, attachments: [{ kind: "practice", ref: "x", label: "Seria", bank }], ...(attachment ? { attachment } : {}) } })).text())
    .split("\n").filter((line) => line.startsWith("{")).map((line) => (JSON.parse(line) as { v?: string }).v ?? "").join("");
/** This student's copy in the browser. */
const COPY = () => `examax:dashboard:v1:${sweep.id}`;
/** Its page here, opened from Materiały's history. */
const reportOf = async (page: Page, sessionId: string) => {
  await page.goto("/dashboard");
  const id = await page.waitForFunction(([session, key]) => (JSON.parse(localStorage.getItem(key) ?? "{}").practices ?? []).find((practice: { bankSessionId?: string; id: string }) => practice.bankSessionId === session)?.id as string | undefined, [sessionId, COPY()] as const, { timeout: 60_000 });
  const practiceId = (await id.jsonValue()) as string;
  await page.goto(`/dashboard/training/${practiceId}`);
  return practiceId;
};

/** One question on the server with this attachment, answered; still one after a reload. */
async function sentOnce(page: Page, text: string | RegExp, kinds: string[], ref: string) {
  await page.waitForURL(/\/dashboard\/tutor\/chat\//, { timeout: 60_000 });
  await expect.poll(async () => (await questions()).length, { timeout: 30_000 }).toBe(1);
  const [asked] = await questions();
  expect(asked.content).toMatch(text);
  expect(asked.attachments?.map((entry) => entry.kind)).toEqual(kinds);
  expect(asked.attachments?.some((entry) => entry.ref === ref)).toBe(true);
  await expect.poll(async () => ((await db().from("ai_messages").select("id").eq("user_id", sweep.id).eq("role", "assistant")).data ?? []).length, { timeout: 30_000 }).toBe(1);
  await page.reload();
  await expect(field(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2500);
  expect(await questions()).toHaveLength(1);
  expect(await chats()).toBe(1);
}

test.beforeEach(async () => {
  test.setTimeout(240_000);
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
});

test("a training that isn't the latest: a double click sends one message with that training", async ({ page }) => {
  const first = await training(page);
  await training(page);
  const practiceId = await reportOf(page, first);
  await page.getByRole("button", { name: "Omów z Korepetytorem" }).dblclick({ timeout: 60_000 });
  await sentOnce(page, /^Omów mój trening/, ["practice"], practiceId);
  // Back to the report, and forward again: nothing more is sent.
  await page.goBack();
  await page.goForward();
  await page.waitForTimeout(2000);
  expect(await questions()).toHaveLength(1);
});

test("the diagnostic straight after finishing: it is saved before the tutor is asked", async ({ page }) => {
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: "Rozpocznij quiz" }).click({ timeout: 60_000 });
  const map = page.getByRole("button", { name: /Przejdź do pytania/ });
  const total = Number(/z (\d+)/.exec((await map.getAttribute("aria-label", { timeout: 60_000 }))!)![1]);
  await map.click();
  await page.getByRole("button", { name: `Pytanie ${total}`, exact: true }).click();
  await expect(page.getByRole("region", { name: `Pytanie ${total}` })).toBeVisible({ timeout: 60_000 });
  let status = "";
  page.on("request", (request) => {
    if (request.url().endsWith("/api/dashboard/tutor") && (request.postData() ?? "").includes("Omów"))
      void db().from("training_sessions").select("status").eq("user_id", sweep.id).single().then(({ data }) => (status = data?.status as string));
  });
  await page.getByRole("button", { name: "Zakończ test" }).click();
  const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
  if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
  await page.getByRole("button", { name: /^Omów: Omów wynik/ }).click({ timeout: 60_000 });
  const practiceId = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? "{}").practices ?? [])[0].id as string, COPY());
  await sentOnce(page, /^Omów mój quiz diagnostyczny/, ["practice"], practiceId);
  expect(status).toBe("completed");
});

/** A handed-in maths paper with one wrong answer at most; its report open. */
async function exam(page: Page) {
  await page.goto("/dashboard/simulations?paper=matura-2025-05-mat-pp");
  await page.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click", {}, { timeout: 60_000 });
  await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click", {}, { timeout: 60_000 });
  const hand = page.getByRole("button", { name: /^Oddaj/ }).first();
  await expect(hand).toBeVisible({ timeout: 60_000 });
  // Both options tried on two closed tasks: at least a wrong or an unanswered one leaves a note.
  await page.locator('[role=radiogroup][aria-label^="Zadanie"]').first().getByRole("radio").first().click();
  await page.waitForTimeout(1500);
  await hand.click();
  await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
  await page.waitForURL(/\/attempt\/[^/]+\/report/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Pomiń" });
  if (await skip.waitFor({ timeout: 5000 }).then(() => true, () => false)) await skip.click().catch(() => {});
  await expect(page.getByRole("heading", { name: /^Wynik: \d+ z [1-9]\d* pkt$/ })).toBeVisible({ timeout: 60_000 });
  return /attempt\/([^/]+)\/report/.exec(page.url())![1];
}

test("an exam: one message with that exam", async ({ page }) => {
  const attemptId = await exam(page);
  await page.getByRole("button", { name: /Omów z Korepetytorem AI/ }).click();
  await sentOnce(page, /^Omów moją symulację/, ["simulation"], attemptId);
});

test("a task's note on the marked paper: the task named, it and its exam attached", async ({ page }) => {
  const attemptId = await exam(page);
  const note = page.getByRole("complementary", { name: /^Notatka Korepetytora do zadania/ }).first();
  await note.getByRole("button", { name: "Omów" }).click({ timeout: 60_000 });
  await sentOnce(page, /^Omów zadanie \d+ z mojej symulacji/, ["task", "simulation"], attemptId);
});

test("an address sends nothing: ?q= only fills the composer", async ({ page }) => {
  await page.goto(`/dashboard/tutor?q=${encodeURIComponent("Omów mój trening")}`);
  await expect(field(page)).toHaveValue("Omów mój trening", { timeout: 60_000 });
  await page.waitForTimeout(2500);
  expect(await chats()).toBe(0);
});

for (const reason of ["no sessions left", "an exam running"] as const)
  test(`${reason}: nothing is sent, the text and the training wait in the composer with the reason`, async ({ page }) => {
    const id = await training(page);
    if (reason === "an exam running") {
      const other = await page.context().newPage();
      await asSweep(other);
      await other.goto("/dashboard/simulations?paper=matura-2025-05-mat-pp");
      await other.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click", {}, { timeout: 60_000 });
      await other.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click", {}, { timeout: 60_000 });
      await expect(other.getByRole("button", { name: /^Oddaj/ }).first()).toBeVisible({ timeout: 60_000 });
    } else {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
      const { error } = await db().from("ai_usage_daily").upsert({ user_id: sweep.id, day, sessions_used: 500 });
      expect(error).toBeNull();
    }
    await reportOf(page, id);
    await page.getByRole("button", { name: "Omów z Korepetytorem" }).click({ timeout: 60_000 });
    await page.waitForURL(/\/dashboard\/tutor$/, { timeout: 60_000 });
    await expect(field(page)).toHaveValue(/^Omów mój trening/);
    await expect(page.locator("main form")).toContainText(/trening/i);
    await expect(page.getByText(reason === "an exam running" ? "Trwa symulacja. Korepetytor wróci, gdy oddasz arkusz." : "Limit sesji na dziś wykorzystany. Wróć jutro.")).toBeVisible();
    expect(await chats()).toBe(0);
  });

/* ── The results, only after consent (24 Dec 2026) ───────────────────────── */

const pane = (page: Page) => page.getByRole("dialog", { name: "Korepetytor chce zobaczyć Twoją historię nauki" });
const RESULT = /Wynik: [\d,]+ z \d+ pkt/;
const access = async (value: "ask" | "allow" | "deny") => expect((await db().from("user_settings").update({ ai_history_access: value }).eq("user_id", sweep.id)).error).toBeNull();
const replies = async () => ((await db().from("ai_messages").select("content").eq("user_id", sweep.id).eq("role", "assistant").order("created_at")).data ?? []).map((row) => row.content as string);
const discussing = async (page: Page) => {
  await reportOf(page, await training(page));
  await page.getByRole("button", { name: "Omów z Korepetytorem" }).click({ timeout: 60_000 });
  await page.waitForURL(/\/dashboard\/tutor\/chat\//, { timeout: 60_000 });
};
test.afterEach(async () => access("ask"));

test("asked first: nothing said before Zezwól, then the result, and in the next message too", async ({ page }) => {
  await discussing(page);
  await expect(pane(page).getByRole("button", { name: "Zezwól" })).toBeVisible({ timeout: 30_000 });
  expect((await replies()).join("").trim()).toBe("");
  await pane(page).getByRole("button", { name: "Zezwól" }).click();
  await expect(page.getByText(RESULT)).toBeVisible({ timeout: 30_000 });
  // While the reply is still being written the key is "Zatrzymaj" and Enter sends nothing.
  await expect(page.getByRole("button", { name: "Wyślij" })).toBeVisible({ timeout: 30_000 });
  await field(page).fill("A co dalej?");
  await field(page).press("Enter");
  await expect(page.getByText(RESULT)).toHaveCount(2, { timeout: 30_000 });
  // For this conversation only.
  expect((await db().from("user_settings").select("ai_history_access").eq("user_id", sweep.id).single()).data).toEqual({ ai_history_access: "ask" });
});

test("Nie teraz: the tutor goes on without the result", async ({ page }) => {
  await discussing(page);
  await pane(page).getByRole("button", { name: "Nie teraz" }).click({ timeout: 30_000 });
  await expect.poll(async () => (await replies()).filter((text) => text.trim()).length, { timeout: 30_000 }).toBe(1);
  expect((await replies()).join(" ")).not.toMatch(RESULT);
});

test("a page that opens long after the click still shows the reply", async ({ page }) => {
  await access("allow");
  // The tutor's page is held back, so the reply begins well before it is drawn.
  await page.route(/\/dashboard\/tutor\/chat\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue();
  });
  await discussing(page);
  await expect(page.getByText(RESULT)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Myśli…")).toHaveCount(0);
});

test("remembered: Zawsze answers at once with the result, Nigdy at once without it", async ({ page }) => {
  await access("allow");
  await discussing(page);
  await expect(page.getByText(RESULT)).toBeVisible({ timeout: 30_000 });
  await expect(pane(page)).toHaveCount(0);
  await db().from("ai_chats").delete().eq("user_id", sweep.id);
  await access("deny");
  await discussing(page);
  await expect.poll(async () => (await replies()).filter((text) => text.trim()).length, { timeout: 30_000 }).toBe(1);
  expect((await replies()).join(" ")).not.toMatch(RESULT);
  await expect(pane(page)).toHaveCount(0);
});

test("an exam's result after Zezwól", async ({ page }) => {
  await exam(page);
  await page.getByRole("button", { name: /Omów z Korepetytorem AI/ }).click();
  await pane(page).getByRole("button", { name: "Zezwól" }).click({ timeout: 60_000 });
  await expect(page.getByText(/Wynik: [\d,]+ z 50 pkt/)).toBeVisible({ timeout: 30_000 });
});

test("by hand: another student's session, an unfinished one and a made-up id give no result and no question", async ({ page }) => {
  await access("allow");
  const mine = await training(page);
  const open = ((await (await page.request.post("/api/dashboard/questions", { headers, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning" } })).json()) as { sessionId: string }).sessionId;
  const { data: other } = await db().from("training_sessions").select("id").neq("user_id", sweep.id).eq("status", "completed").limit(1).single();
  const say = async (bank: string) => (await page.request.post("/api/dashboard/tutor", { headers, data: { chatId: null, message: "Omów mój trening", attachments: [{ kind: "practice", ref: "x", label: "Seria", bank }] } })).text();
  const joined = (stream: string) => stream.split("\n").filter((line) => line.startsWith("{")).map((line) => (JSON.parse(line) as { v?: string }).v ?? "").join("");
  expect(joined(await say(mine))).toMatch(RESULT);
  for (const bank of [other!.id as string, open, "00000000-0000-4000-8000-00000000abcd"]) expect(joined(await say(bank)), bank === open ? "unfinished" : "not theirs").not.toMatch(RESULT);
  await access("ask");
  for (const bank of [other!.id as string, open]) expect(await say(bank)).not.toContain('"kind":"history"');
  // A result sent along is refused whole.
  expect((await page.request.post("/api/dashboard/tutor", { headers, data: { chatId: null, message: "Omów", attachments: [{ kind: "practice", ref: "x", label: "Seria", results: { points: 50 } }] } })).status()).toBe(422);
});

test("ended after the first of three: that one whole, the others only as unopened, the report's score", async ({ page }) => {
  await access("allow");
  const started = await startedTraining(page, 3);
  await answerFirst(page, started);
  const { results } = (await (await page.request.post(`/api/dashboard/sessions/${started.sessionId}/finish`, { headers })).json()) as { results: Array<{ points: number | null; maxPoints: number }> };
  const sum = (key: "points" | "maxPoints") => results.reduce((total, row) => total + (row[key] ?? 0), 0);
  const { data: rows } = await db().from("session_tasks").select("delivered_at").eq("session_id", started.sessionId);
  expect(rows!.filter((row) => row.delivered_at)).toHaveLength(1);
  // "2" by name as well: never opened, so never whole.
  for (const message of ["Omów mój trening", "Omów zadanie 2"]) {
    const said = await sayByHand(page, { message, bank: started.sessionId });
    expect(said).toContain(`Wynik: ${sum("points")} z ${sum("maxPoints")} pkt`);
    expect(said).toContain("nieotwarte: 2");
    expect(said).toContain(`w całości: ${results.some((row) => row.points) ? 0 : 1}.`);
  }
});

test("a task attached by hand: an unreached one gives nothing; one answered in another training is that one", async ({ page }) => {
  await access("allow");
  const first = await startedTraining(page, 1);
  await answerFirst(page, first);
  await page.request.post(`/api/dashboard/sessions/${first.sessionId}/finish`, { headers });
  const second = await startedTraining(page, 3);
  const { data: rows } = await db().from("session_tasks").select("id, task_id").eq("session_id", second.sessionId).is("delivered_at", null).order("position");
  expect(rows).toHaveLength(2);
  const { data: answered } = await db().from("session_tasks").select("task_id").eq("session_id", first.sessionId).single();
  const beside = (sessionTaskId: string) => sayByHand(page, { message: "Omów to zadanie", bank: first.sessionId, attachment: { kind: "task", sessionTaskId } });
  expect(rows!.map((row) => row.task_id)).not.toContain(answered!.task_id);
  const unreached = await beside(rows![0].id as string);
  expect(unreached).toMatch(RESULT);
  expect(unreached).not.toContain("Obok:");
  // The browser points at the newest session's row: here the same task, not reached yet in the second training.
  expect((await db().from("session_tasks").update({ task_id: answered!.task_id }).eq("id", rows![1].id)).error).toBeNull();
  expect(await beside(rows![1].id as string)).toMatch(/Obok: zadanie [\d.]+, z kluczem/);
});
