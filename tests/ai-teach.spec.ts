import type { Browser, Locator, Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, ask, BASE, db, field, sweep, sweepTutor, threadOf } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";
import { lookShots } from "./shots";
import { storedItems } from "@/lib/ai/actions";
import { layOut, tidy, TITLE_BYTES, type Course } from "@/lib/ai/course";
import { TOPICS } from "@/lib/dashboard/curriculum";

/*
 * AI-TEACH items 3 to 5, on the scripted model: one message gives a full explanation, then the pane, then a course whose
 * steps open once and hold real CKE tasks on roots; it is there after a reload, in Materiały and in another browser.
 * AI-REAL item 9: a step is ticked only once its mistakes are corrected. PAY_SHOTS=<dir> saves the card's look.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const ACCEPTANCE = "Wytłumacz mi wszystko o pierwiastkach, szczególnie to, co jest na egzaminie ósmoklasisty, i zrób mi z tego pełny materiał.";
const pane = (page: Page) => page.getByRole("dialog", { name: /^Korepetytor chce/ });
const tutorCalls = (page: Page, part: string) => {
  const seen: Request[] = [];
  page.on("request", (request) => void (request.url().endsWith("/api/dashboard/tutor") && (request.postData() ?? "").includes(part) && seen.push(request)));
  return seen;
};

type Row = { id: string; chat_id: string; role: string; content: string; action: { items: Array<{ id: string; state: string; type: string; proposal: Course }> } | null; attachments: Array<{ kind: string; ref: string }> | null };
const rows = async () => ((await db().from("ai_messages").select("id, chat_id, role, content, action, attachments").eq("user_id", sweep.id).order("created_at")).data ?? []) as Row[];
const savedCourse = async () => {
  const row = (await rows()).find((entry) => entry.action?.items.some((item) => item.type === "course"))!;
  return { row, item: row.action!.items.find((item) => item.type === "course")! };
};

async function onE8(page: Page) {
  await db().from("profiles").update({ active_exam_profile_id: sweep.secondId }).eq("id", sweep.id);
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
  await page.goto("/dashboard/tutor");
  await expect(field(page)).toBeVisible({ timeout: 30_000 });
}

async function course(page: Page) {
  await onE8(page);
  await ask(page, ACCEPTANCE);
  await expect(pane(page)).toContainText("ułożyć kurs „Pierwiastki”: 3 kroki", { timeout: 40_000 });
  await pane(page).getByRole("button", { name: "Zezwól" }).click();
  await expect(threadOf(page).getByRole("button", { name: /^Krok 1/ })).toBeEnabled({ timeout: 30_000 });
}

async function secondBrowser(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: "http://localhost:3000" }]);
  const page = await context.newPage();
  await asSweep(page);
  return page;
}

test("the acceptance message: explanation, pane, course, steps, Materiały, a reload and a second browser", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await onE8(page);
  await ask(page, ACCEPTANCE);
  const thread = threadOf(page);
  // 1. The explanation first, with its maths and its number line drawn.
  await expect(pane(page)).toBeVisible({ timeout: 40_000 });
  await expect(thread.locator(".katex").first()).toBeVisible();
  await expect(thread.getByRole("img", { name: /^Oś liczbowa/ })).toBeVisible();
  await expect(thread.getByText("Typowy błąd.")).toBeVisible();
  await expect(thread).not.toContainText("```");
  // 2. Nothing is made before the click, and a course is asked about every time.
  expect((await savedCourse()).item.state).toBe("pending");
  await expect(pane(page).getByText("Zapamiętaj wybór")).toHaveCount(0);
  await expect(thread.getByRole("button", { name: /^Krok 1/ })).toHaveCount(0);
  await pane(page).getByRole("button", { name: "Zezwól" }).click();
  const first = thread.getByRole("button", { name: /^Krok 1/ });
  await expect(first).toBeEnabled({ timeout: 30_000 });

  // 3. Three steps of three tasks, none twice, every one in the bank and on roots.
  const { row, item } = await savedCourse();
  const steps = item.proposal.steps;
  expect(steps.map((step) => step.tasks.length)).toEqual([3, 3, 3]);
  const ids = steps.flatMap((step) => step.tasks);
  expect(new Set(ids).size).toBe(9);
  const tagged = (await db().from("task_topics").select("task_id, topics!inner(key), tasks!inner(status)").in("task_id", ids).eq("topics.key", "math.liczby.potegi-i-pierwiastki.pierwiastki").eq("tasks.status", "published")).data ?? [];
  expect(tagged).toHaveLength(9);

  // 4. A step opens once: one call, and the same words after a reload.
  const opens = tutorCalls(page, '"step"');
  await first.click();
  await expect(thread.getByText("Krok 1:", { exact: false }).last()).toBeVisible();
  await expect(thread.getByRole("button", { name: "Rozwiąż zadania kroku 1" }).last()).toBeVisible({ timeout: 30_000 });
  await first.click();
  expect(opens).toHaveLength(1);
  const written = (await rows()).filter((entry) => entry.attachments?.some((attachment) => attachment.ref === `${row.id}:0`));
  expect(written.map((entry) => entry.role)).toEqual(["user", "assistant"]);
  // Asked of the server directly, it reads the same words back and writes nothing.
  const before = await rows();
  const again = await page.request.post("/api/dashboard/tutor", { data: { chatId: row.chat_id, step: { id: row.id, n: 0 } }, headers: { origin: "http://localhost:3000" } });
  expect(again.status()).toBe(200);
  expect(await again.text()).toContain(JSON.stringify(before.at(-1)!.content).slice(1, 60));
  expect(await rows()).toHaveLength(before.length);

  // 5. The step's tasks start as an ordinary training of exactly those tasks.
  const start = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions"));
  await thread.getByRole("button", { name: "Rozwiąż zadania kroku 1" }).last().click();
  const session = (await (await start).json()) as { order?: Array<{ id: string }>; tasks: Array<{ id: string }> };
  expect((session.order ?? session.tasks).map((task) => task.id).sort()).toEqual([...steps[0].tasks].sort());
  await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 30_000 });

  // 6. Materiały has one row for it, after a reload too; it opens the conversation.
  await page.goto("/dashboard/tutor/materials");
  const link = page.getByRole("link", { name: "Otwórz kurs: Pierwiastki" });
  await expect(link).toHaveCount(1, { timeout: 30_000 });
  await page.reload();
  await expect(link).toHaveCount(1, { timeout: 30_000 });
  await link.click();
  await expect(threadOf(page).getByRole("link", { name: "Kontynuuj zadania kroku 1" }).first()).toBeVisible({ timeout: 30_000 });

  // 7. An empty second browser: the row before the conversation was ever opened there, the step's words with no call.
  const second = await secondBrowser(browser);
  try {
    const calls = tutorCalls(second, '"step"');
    await second.goto("/dashboard/tutor/materials");
    const there = second.getByRole("link", { name: "Otwórz kurs: Pierwiastki" });
    await expect(there).toHaveCount(1, { timeout: 30_000 });
    await there.click();
    await expect(threadOf(second).getByText("Dodawać można tylko takie same pierwiastki", { exact: false })).toBeVisible({ timeout: 30_000 });
    await threadOf(second).getByRole("button", { name: /^Krok 1/ }).click();
    expect(calls).toHaveLength(0);
  } finally {
    await second.context().close();
  }
});

test("Nie teraz makes no course: nothing can be opened and Materiały stays empty of it", async ({ page }) => {
  test.setTimeout(120_000);
  await onE8(page);
  await ask(page, ACCEPTANCE);
  await pane(page).getByRole("button", { name: "Nie teraz" }).click({ timeout: 40_000 });
  await expect(threadOf(page).getByText("Odrzucone")).toBeVisible({ timeout: 30_000 });
  await expect(threadOf(page).getByRole("button", { name: /^Krok 1/ })).toHaveCount(0);
  const { row } = await savedCourse();
  const refused = await page.request.post("/api/dashboard/tutor", { data: { chatId: row.chat_id, step: { id: row.id, n: 0 } }, headers: { origin: "http://localhost:3000" } });
  expect(refused.status()).toBe(404);
  await page.goto("/dashboard/tutor/materials");
  await expect(page.getByRole("link", { name: /^Otwórz kurs/ })).toHaveCount(0);
});

test("a task gone from the bank is left out of its step; one in a running simulation, and the plan's limit, say why", async ({ page }) => {
  test.setTimeout(150_000);
  await course(page);
  const { row, item } = await savedCourse();
  const [first, second] = item.proposal.steps;
  // As if one task had been taken out of the bank since: an id the bank doesn't have.
  const gone = "00000000-0000-4000-8000-000000000000";
  const action = row.action!;
  action.items.find((entry) => entry.type === "course")!.proposal.steps[0].tasks = [gone, ...first.tasks.slice(1)];
  expect((await db().from("ai_messages").update({ action }).eq("id", row.id)).error).toBeNull();
  const started = await page.request.post("/api/dashboard/questions", { data: { subject: "math", exam: "e8", topicKeys: [], count: 3, mode: "learning", difficulty: "mixed", taskIds: [gone, ...first.tasks.slice(1)], skipMissing: true }, headers: { origin: "http://localhost:3000" } });
  expect(started.status()).toBe(200);
  const body = (await started.json()) as { order?: Array<{ id: string }>; tasks: Array<{ id: string }> };
  expect((body.order ?? body.tasks).map((task) => task.id)).toEqual(first.tasks.slice(1));

  const tasks = threadOf(page).getByRole("button", { name: "Rozwiąż zadania kroku 2" });
  await page.route("**/api/dashboard/questions", (route) => route.fulfill({ status: 409, json: { code: "EX409", message: "task_in_simulation" } }));
  await tasks.click();
  await expect(page.getByText("Te zadania są w trwającej symulacji.", { exact: false })).toBeVisible();
  await page.unroute("**/api/dashboard/questions");
  await page.route("**/api/dashboard/questions", (route) => route.fulfill({ status: 429, json: { code: "EX429", message: "daily_question_limit" } }));
  await tasks.click();
  await expect(page.getByText("Dzisiejszy limit zadań wykorzystany", { exact: false })).toBeVisible();
  await page.unroute("**/api/dashboard/questions");
  // The button isn't spent: the next press starts them.
  await tasks.click();
  await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 30_000 });
  expect(second.tasks).toHaveLength(3);
});

test("a Free student past the session's messages opens the other steps; nothing else, and not past the month", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await course(page);
  const { row } = await savedCourse();
  const chat = async () => (await db().from("ai_chats").select("session_closed_at, refusals").eq("id", row.chat_id).single()).data!;
  const sessions = async () => (await db().from("ai_usage_daily").select("sessions_used").eq("user_id", sweep.id)).data;
  const post = (data: object) => page.request.post("/api/dashboard/tutor", { data: { chatId: row.chat_id, ...data }, headers: { origin: "http://localhost:3000" } });
  const step = (n: number) => post({ step: { id: row.id, n } });
  // The tutor's words after "Zezwól" are in before the session is made to end.
  await expect.poll(async () => (await rows()).filter((entry) => entry.role === "assistant").length, { timeout: 30_000 }).toBe(2);
  const closedAt = new Date().toISOString();
  expect((await db().from("ai_chats").update({ session_closed_at: closedAt }).eq("id", row.chat_id)).error).toBeNull();
  await db().from("user_plans").update({ plan: "free" }).eq("user_id", sweep.id);
  const before = await sessions();
  try {
    await page.reload();
    const thread = threadOf(page);
    const second = thread.getByRole("button", { name: /^Krok 2/ });
    await expect(page.locator("[data-limit]")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await expect(second).toBeEnabled();
    await second.click();
    await expect(thread.getByText("Dodawać można tylko takie same pierwiastki", { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Wyślij" })).toBeDisabled({ timeout: 15_000 });
    expect((await post({ message: "A co dalej?" })).status()).toBe(410);
    expect((await step(3)).status()).toBe(404);
    expect(Date.parse((await chat()).session_closed_at)).toBe(Date.parse(closedAt));
    expect(await sessions()).toEqual(before);

    const other = await secondBrowser(browser);
    try {
      await other.goto("/dashboard/tutor/materials");
      await other.getByRole("link", { name: "Otwórz kurs: Pierwiastki" }).click({ timeout: 30_000 });
      await expect(threadOf(other).getByText("Dodawać można tylko takie same pierwiastki", { exact: false })).toBeVisible({ timeout: 30_000 });
      await expect(threadOf(other).getByRole("button", { name: /^Krok 3/ })).toBeEnabled();
    } finally {
      await other.context().close();
    }

    // The month's tokens spent, or everyone's day: an unwritten step is refused, the written one still reads.
    const limits = (await db().rpc("ai_settings")).data as { plans: { free: { monthly_tokens: number } } };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
    // Free's month is more than everyone's day, so it is spent on another day of this month.
    const earlier = `${today.slice(0, 8)}${today.endsWith("-01") ? "02" : "01"}`;
    for (const [day, tokens, message] of [[earlier, Number(limits.plans.free.monthly_tokens), "ai_monthly_limit"], [today, 100_000_000, "ai_token_limit"]] as const) {
      const usage = await db().from("ai_usage_daily").upsert({ user_id: sweep.id, day, tokens_used: tokens }, { onConflict: "user_id,day" });
      expect(usage.error).toBeNull();
      const spent = await step(0);
      expect(spent.status()).toBe(429);
      expect(await spent.json()).toMatchObject({ message });
      expect((await step(1)).status()).toBe(200);
      await db().from("ai_usage_daily").update({ tokens_used: 0 }).eq("user_id", sweep.id);
    }

    // Closed by the guard: no step opens, here or by asking the server.
    await db().from("ai_chats").update({ refusals: 3 }).eq("id", row.chat_id);
    expect((await step(0)).status()).toBe(410);
    await page.reload();
    await expect(threadOf(page).getByRole("button", { name: /^Krok 3/ })).toBeDisabled({ timeout: 30_000 });
    await expect(threadOf(page).getByRole("button", { name: /^Krok 2/ })).toBeEnabled();
  } finally {
    await db().from("ai_usage_daily").update({ tokens_used: 0 }).eq("user_id", sweep.id);
    await db().from("user_plans").update({ plan: "max" }).eq("user_id", sweep.id);
  }
});

test("a stopped step is written again in full: one explanation, here and in a second browser", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await course(page);
  const thread = threadOf(page);
  const { row } = await savedCourse();
  const own = async () => (await rows()).filter((entry) => entry.content.startsWith("Krok 1:") || entry.content.includes("W tym kroku pracujemy"));
  await thread.getByRole("button", { name: /^Krok 1/ }).click();
  await expect(thread.getByText("W tym kroku pracujemy", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Zatrzymaj" }).click();
  const again = thread.getByRole("button", { name: "Napisz w całości" });
  await expect(again).toBeVisible({ timeout: 15_000 });
  const stub = await own();
  expect(stub).toHaveLength(2);
  expect(stub[1].content).not.toContain("Typowy błąd");
  expect(stub[1].attachments).toMatchObject([{ ref: `${row.id}:0`, cut: true }]);

  // The card opens it again too; here its own button does.
  await again.click();
  await expect(thread.getByText("Dodawać można tylko takie same pierwiastki", { exact: false })).toBeVisible({ timeout: 40_000 });
  await expect(again).toHaveCount(0);
  await expect(thread.getByText("W tym kroku pracujemy", { exact: false })).toHaveCount(1);
  await expect.poll(async () => (await own()).map((entry) => entry.id).includes(stub[1].id), { timeout: 15_000 }).toBe(false);
  const whole = await own();
  expect(whole).toHaveLength(2);
  expect(whole.map((entry) => entry.id)).not.toContain(stub[1].id);
  expect(whole[1].content).toContain("Typowy błąd");
  expect(whole[1].attachments?.[0]).not.toHaveProperty("cut");

  const second = await secondBrowser(browser);
  try {
    const calls = tutorCalls(second, '"step"');
    await second.goto("/dashboard/tutor/materials");
    await second.getByRole("link", { name: "Otwórz kurs: Pierwiastki" }).click({ timeout: 30_000 });
    await expect(threadOf(second).getByText("Dodawać można tylko takie same pierwiastki", { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(threadOf(second).getByText("W tym kroku pracujemy", { exact: false })).toHaveCount(1);
    await threadOf(second).getByRole("button", { name: /^Krok 1/ }).click();
    expect(calls).toHaveLength(0);
  } finally {
    await second.context().close();
  }
});

test("several requests in one reply: one pane after another, a double click answers one", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/dashboard/tutor");
  await ask(page, "#several Przesuń temat, ułóż trening i zapamiętaj");
  await expect(pane(page)).toContainText("na początek roadmapy", { timeout: 40_000 });
  const box = (await pane(page).getByRole("button", { name: "Zezwól" }).boundingBox())!;
  await page.waitForTimeout(600);
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 20 });
  await expect(pane(page)).toContainText("ułożyć trening", { timeout: 30_000 });
  const states = async () => (await rows()).flatMap((entry) => entry.action?.items ?? []).map((entry) => `${entry.type}:${entry.state}`);
  expect(await states()).toEqual(["roadmap:done", "create_practice:pending", "memory:pending"]);
  await pane(page).getByRole("button", { name: "Nie teraz" }).click();
  await expect(pane(page)).toContainText("zapisać notatkę", { timeout: 30_000 });
  // The tutor goes on only after the last answer.
  expect((await rows()).filter((entry) => entry.role === "assistant")).toHaveLength(1);
  await pane(page).getByRole("button", { name: "Zezwól" }).click();
  await expect.poll(async () => (await rows()).filter((entry) => entry.role === "assistant").length, { timeout: 30_000 }).toBe(2);
  expect(await states()).toEqual(["roadmap:done", "create_practice:declined", "memory:done"]);
  await expect(pane(page)).toHaveCount(0);
});

test("Zatrzymaj ends the reply: what was written stays, here and on the server", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/dashboard/tutor");
  await ask(page, "#long Wytłumacz mi ułamki");
  await expect(threadOf(page).getByText("Ułamki i pierwiastki")).toBeVisible({ timeout: 40_000 });
  await page.getByRole("button", { name: "Zatrzymaj" }).click();
  await expect(page.getByRole("button", { name: "Wyślij" })).toBeVisible({ timeout: 10_000 });
  await expect(threadOf(page).getByText("Ułamki i pierwiastki")).toBeVisible();
  const reply = async () => (await rows()).find((entry) => entry.role === "assistant");
  await expect.poll(reply, { timeout: 10_000 }).toBeTruthy();
  expect((await reply())!.content.length).toBeLessThan(3_000);
  await expect(threadOf(page).getByRole("button", { name: "Dalej" })).toBeVisible();
  // Before its first word: the question comes back to the field and nothing is kept.
  await page.goto("/dashboard/tutor");
  await ask(page, "#slow Wytłumacz mi deltę");
  await page.getByRole("button", { name: "Zatrzymaj" }).click();
  await expect(field(page)).toHaveValue(/Wytłumacz mi deltę/, { timeout: 15_000 });
  expect((await rows()).filter((entry) => entry.content.includes("deltę"))).toHaveLength(0);
});

test("the words arrive without raw maths or jumps, and the view lets go when the student scrolls up", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/dashboard/tutor");
  await expect(field(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const seen = { raw: [] as string[], shrunk: 0, frames: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    let height = 0;
    const look = () => {
      const reply = [...document.querySelectorAll<HTMLElement>('main li[id^="message-"]')].at(-1);
      if (reply) {
        const copy = reply.cloneNode(true) as HTMLElement;
        for (const hidden of copy.querySelectorAll(".katex")) hidden.remove();
        const raw = /.{0,15}(?:[$\\]|```).{0,15}/.exec(copy.textContent ?? "")?.[0];
        if (raw && seen.raw.length < 5) seen.raw.push(raw);
        const now = reply.getBoundingClientRect().height;
        seen.shrunk = Math.max(seen.shrunk, height - now);
        height = now;
        seen.frames += 1;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await ask(page, "#math Wytłumacz mi ułamki");
  await expect(page.getByRole("button", { name: "Wyślij" })).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => (window as unknown as { seen: { raw: string[]; shrunk: number; frames: number } }).seen);
  expect(seen.frames).toBeGreaterThan(30);
  expect(seen.raw).toEqual([]);
  // "Myśli…" gives way to the first words; nothing after that may take room back.
  expect(seen.shrunk).toBeLessThan(8);

  await ask(page, "#long Wytłumacz mi ułamki");
  const left = () => threadOf(page).evaluate((node) => {
    let box = node.parentElement!;
    while (box.scrollHeight <= box.clientHeight + 1 || getComputedStyle(box).overflowY === "visible") box = box.parentElement!;
    return { top: Math.round(box.scrollTop), end: Math.round(box.scrollHeight - box.scrollTop - box.clientHeight) };
  });
  await expect(page.getByRole("button", { name: "Zatrzymaj" })).toBeVisible();
  await page.waitForTimeout(2_500);
  expect((await left()).end).toBeLessThan(60);
  await threadOf(page).hover();
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(300);
  const held = await left();
  await page.waitForTimeout(1_500);
  const later = await left();
  expect(Math.abs(later.top - held.top)).toBeLessThan(3);
  expect(later.end).toBeGreaterThan(held.end);
});

test("the largest course fits its column beside a roadmap change and a training", async ({ page }) => {
  await page.goto("/dashboard/tutor");
  const long = Object.values(TOPICS).sort((a, b) => b.id.length + b.name.length - a.id.length - a.name.length);
  // Fixed ids, the mixed step's own five first: ties go by id, so no step loses a task to another and all five are full.
  const pool = (n: number) => ({ key: `t.${n}`, name: long[n].name, tasks: Array.from({ length: 5 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(((n + 1) % 5) * 10 + i).padStart(12, "0")}`, difficulty: "hard", main: true, seen: false, year: 2026 })) });
  const own = [0, 1, 2, 3].map(pool);
  const whole = { ...pool(4), key: "t", tasks: [...own.flatMap((entry) => entry.tasks), ...pool(4).tasks] };
  const wide = "ł".repeat(120);
  const steps = layOut(own.map(({ key }) => ({ title: wide, about: wide.repeat(2), key })), new Map([whole, ...own].map((entry) => [entry.key, entry])), "t")!;
  expect(steps.flatMap((step) => step.tasks)).toHaveLength(25);
  const action = storedItems([
    { id: "a0", state: "declined", ask: { type: "course", proposal: { title: tidy(wide, TITLE_BYTES), subject: "english", exam: "matura", level: "extended", topic: { key: long[0].id, name: long[0].name }, steps } } },
    { id: "a1", state: "declined", ask: { type: "roadmap", proposal: { change: "prioritize", keys: long.slice(0, 5).map((topic) => topic.id) } } },
    { id: "a2", state: "declined", ask: { type: "create_practice", proposal: { subject: "english", exam: "matura", level: "extended", topicKeys: long.slice(0, 10).map((topic) => topic.id), difficulty: "medium", count: 60, mode: "learning" } } },
  ]);
  const chat = await db().from("ai_chats").insert({ user_id: sweep.id, title: "Rozmiar", context_budget: 8000 }).select("id").single();
  const saved = await db().from("ai_messages").insert({ chat_id: chat.data!.id, user_id: sweep.id, role: "assistant", content: "Kurs", tokens_est: 1, action, action_state: "declined" });
  expect(saved.error).toBeNull();
});

test("a course with quizzes is one pane; a step is ticked only when its mistakes are corrected and its tasks finished, everywhere", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await onE8(page);
  // One request, one course: its steps are the quizzes.
  await ask(page, "Create a full course about square roots. Create me multiple quizzes about them and make sure I understand them 100%.");
  await expect(pane(page)).toContainText("ułożyć kurs „Pierwiastki”: 3 kroki", { timeout: 40_000 });
  await pane(page).getByRole("button", { name: "Zezwól" }).click();
  const thread = threadOf(page);
  await expect(thread.getByRole("button", { name: /^Krok 1/ })).toBeEnabled({ timeout: 30_000 });
  expect((await rows()).flatMap((entry) => entry.action?.items ?? []).map((entry) => entry.type)).toEqual(["course"]);

  // Finished trainings as the server keeps them: one step's with a task wrong, another's ended before its last task.
  const { item } = await savedCourse();
  const { steps, title } = item.proposal;
  const known = (await db().from("tasks").select("id, type, choices, max_points, subject_id:papers!inner(subject_id)").in("id", steps.flatMap((step) => step.tasks))).data as unknown as Array<{ id: string; type: string; choices: Array<{ key: string }>; max_points: number; subject_id: { subject_id: string } }>;
  const keyOf = async (id: string) => ((await db().from("task_solutions").select("answer").eq("task_id", id).single()).data as { answer: { choice: string } }).answer.choice;
  const closedIn = (step: Course["steps"][number]) => known.find((task) => task.type === "closed_single" && step.tasks.includes(task.id));
  const [n, m] = steps.flatMap((step, index) => (closedIn(step) ? [index] : []));
  const closed = closedIn(steps[n])!;
  const unreached = closedIn(steps[m])!;
  const right = await keyOf(closed.id);
  const at = new Date().toISOString();
  const finished = async (index: number, special: string, answered: boolean) => {
    const session = await db().from("training_sessions").insert({ user_id: sweep.id, exam_profile_id: sweep.secondId, kind: "practice", mode: "learning", subject_id: closed.subject_id.subject_id, status: "completed", started_at: at, finished_at: at, title: steps[index].title, origin: "ai", reason: `Kurs „${title}”`, filters: { exams: ["e8"], difficulty: "mixed", count: steps[index].tasks.length } }).select("id").single();
    expect(session.error).toBeNull();
    const order = [...steps[index].tasks.filter((id) => id !== special), special];
    const placed = await db().from("session_tasks").insert(order.map((task_id, position) => ({ session_id: session.data!.id, task_id, position: position + 1, delivered_at: answered || task_id !== special ? at : null }))).select("id, task_id");
    expect(placed.error).toBeNull();
    const saved = await db().from("attempts").insert(placed.data!.filter((entry) => answered || entry.task_id !== special).map((entry) => {
      const correct = entry.task_id !== special;
      const given = correct ? right : closed.choices.find((choice) => choice.key !== right)!.key;
      return { user_id: sweep.id, task_id: entry.task_id, session_id: session.data!.id, session_task_id: entry.id, try_number: 1, is_first: true, answer: { choice: given }, answer_raw: given, status: "graded", correct, points: correct ? known.find((task) => task.id === entry.task_id)!.max_points : 0, time_ms: 1000 };
    }));
    expect(saved.error).toBeNull();
  };
  await finished(n, closed.id, true);
  await finished(m, unreached.id, false);
  const usage = async () => {
    // Asked as the page asks: without its own origin the route refuses, and two refusals would look like no change.
    const answer = (await (await page.request.get("/api/dashboard/practice/usage", { headers: { origin: BASE } })).json()) as { questions?: number };
    expect(answer.questions).toEqual(expect.any(Number));
    return answer as { questions: number };
  };
  const before = await usage();

  // Its score, no tick, and one way on.
  const step = (on: Page, index = n) => threadOf(on).getByRole("listitem").filter({ has: on.getByRole("button", { name: new RegExp(`^Krok ${index + 1}`) }) }).last();
  const tick = (on: Page, index = n) => step(on, index).locator("svg.lucide-check");
  await page.reload();
  const repeat = step(page).getByRole("button", { name: `Powtórz błędy z kroku ${n + 1}` });
  await expect(repeat).toBeVisible({ timeout: 30_000 });
  await expect(step(page).getByRole("link", { name: new RegExp(`^Wynik kroku ${n + 1}`) })).toBeVisible();
  await expect(tick(page)).toHaveCount(0);
  // Ended early: the task never answered is the way on, not a mistake.
  const rest = step(page, m).getByRole("button", { name: `Dokończ zadania kroku ${m + 1}` });
  await expect(rest).toBeVisible();
  await expect(tick(page, m)).toHaveCount(0);
  const score = await step(page, m).getByRole("link", { name: new RegExp(`^Wynik kroku ${m + 1}`) }).innerText();
  await step(page).scrollIntoViewIfNeeded();
  await lookShots(page, "course-mistakes");

  // Each opens a training of exactly its task; answered right, it is finished.
  const solve = async (button: Locator, task: typeof closed) => {
    const start = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions"));
    await button.click();
    const begun = (await (await start).json()) as { order?: Array<{ id: string }>; tasks: Array<{ id: string }> };
    expect((begun.order ?? begun.tasks).map((entry) => entry.id)).toEqual([task.id]);
    await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 30_000 });
    const options = page.getByRole("radiogroup", { name: "Odpowiedzi" });
    await expect(options).toBeVisible({ timeout: 30_000 });
    const key = await keyOf(task.id);
    await options.getByRole("radio").nth(task.choices.findIndex((choice) => choice.key === key)).click();
    const saved = page.waitForResponse((response) => response.url().includes("/api/dashboard/attempts") && response.request().method() === "POST");
    await page.getByRole("button", { name: /^Sprawdź/ }).click();
    expect((await saved).status()).toBe(200);
    await page.getByRole("button", { name: "Zakończ trening" }).click();
  };
  await solve(repeat, closed);
  expect(await usage()).toEqual(before);

  // Ticked here, after a reload, and in a browser that has nothing (the count in Materiały: scripts/ai/tutor-mock.mts).
  await page.goto("/dashboard/tutor/materials");
  const link = (on: Page) => on.getByRole("link", { name: "Otwórz kurs: Pierwiastki" });
  await link(page).click({ timeout: 30_000 });
  await expect(tick(page)).toBeVisible({ timeout: 30_000 });
  await expect(step(page).getByRole("button", { name: /^Powtórz błędy/ })).toHaveCount(0);
  await page.reload();
  await expect(tick(page)).toBeVisible({ timeout: 30_000 });
  await step(page).scrollIntoViewIfNeeded();
  await lookShots(page, "course-understood");
  // The task left counts toward the day, as any delivered one; the step then has its tick and still its own score.
  await solve(rest, unreached);
  expect((await usage()).questions).toBe(before.questions + 1);
  await page.goto("/dashboard/tutor/materials");
  await link(page).click({ timeout: 30_000 });
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(tick(page, m)).toBeVisible({ timeout: 30_000 });
    await expect(step(page, m).getByRole("link", { name: new RegExp(`^Wynik kroku ${m + 1}`) })).toHaveText(score);
    await expect(step(page, m).getByRole("button", { name: /^Dokończ/ })).toHaveCount(0);
  }
  const second = await secondBrowser(browser);
  try {
    await second.goto("/dashboard/tutor/materials");
    await link(second).click({ timeout: 30_000 });
    await expect(tick(second)).toBeVisible({ timeout: 30_000 });
    await expect(tick(second, m)).toBeVisible();
  } finally {
    await second.context().close();
  }
});
