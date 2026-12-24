import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, ask, chatIds, converse, db, field, openDelete, row, sweep, sweepTutor, threadOf } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * BE1, the chats part (CHATS part 2, 20 Dec 2026): the same conversations on every device. The first browser makes them
 * through the app; a second, empty one signs in as the same student. Written before the build, so it fails until the
 * server saves a conversation's title and profile and the browser reads the list back (DATA-CONTRACT §5, gap 7).
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

/** Another device: a browser with nothing saved, signed in as the sweep student. */
async function freshDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: "http://localhost:3000" }]);
  const page = await context.newPage();
  await asSweep(page);
  return page;
}

async function openChat(page: Page, title: string) {
  await page.goto("/dashboard/tutor");
  await page.getByRole("navigation", { name: "Rozmowy" }).getByRole("link", { name: title }).click({ timeout: 30_000 });
}

const chatRow = async (id: string) => (await db().from("ai_chats").select("title, exam_profile_id, purpose, agent_id").eq("id", id).maybeSingle()).data;
const replies = async (chat: string) => (await db().from("ai_messages").select("feedback, reported, action_state").eq("chat_id", chat).eq("role", "assistant").order("created_at")).data ?? [];

test("the server keeps a conversation's title and exam profile from its first message", async ({ page }) => {
  await converse(page, "Wytłumacz mi pochodne");
  const [id] = await chatIds();
  expect(await chatRow(id)).toMatchObject({ title: "Wytłumacz mi pochodne", exam_profile_id: sweep.profileId, purpose: null, agent_id: null });
});

test("an empty second browser shows the same titles, messages, rating and settled proposal", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await converse(page, "Pomóż mi z zadaniem");
  await threadOf(page).getByRole("button", { name: "Dobra odpowiedź" }).last().click({ force: true });
  await page.goto("/dashboard/tutor");
  await ask(page, "#roadmap Przesuń temat na początek");
  await page.getByRole("dialog", { name: /^Korepetytor chce/ }).getByRole("button", { name: "Zezwól" }).click({ timeout: 30_000 });
  await expect(threadOf(page).getByText("Zatwierdzone")).toBeVisible({ timeout: 30_000 });
  await expect(threadOf(page).getByText("Gotowe, ten temat jest teraz pierwszy", { exact: false })).toBeVisible({ timeout: 30_000 });

  const second = await freshDevice(browser);
  try {
    await openChat(second, "Pomóż mi z zadaniem");
    await expect(threadOf(second).getByText("Pomóż mi z zadaniem")).toBeVisible();
    await expect(threadOf(second).getByText("Napisz, nad czym teraz pracujesz", { exact: false })).toBeVisible();
    // Rated once: no thumbs to press again.
    await expect(threadOf(second).getByRole("button", { name: "Dobra odpowiedź" })).toHaveCount(0);

    await openChat(second, "Przesuń temat na początek");
    await expect(threadOf(second).getByText("Zatwierdzone")).toBeVisible();
    // Answered on the first device: there is nothing left to answer here.
    await expect(second.getByRole("dialog", { name: /^Korepetytor chce/ })).toHaveCount(0);
  } finally {
    await second.context().close();
  }
  // Opened again on the first device, the server's copy joins the one here: nothing twice, the rating and the answer kept.
  await page.reload();
  await openChat(page, "Pomóż mi z zadaniem");
  await page.waitForResponse((response) => response.url().includes("parts=chat&")).catch(() => null);
  await expect(threadOf(page).getByText("Pomóż mi z zadaniem")).toHaveCount(1);
  await expect(threadOf(page).getByText("Napisz, nad czym teraz pracujesz", { exact: false })).toHaveCount(1);
  await expect(threadOf(page).getByRole("button", { name: "Dobra odpowiedź" })).toHaveCount(0);
  await openChat(page, "Przesuń temat na początek");
  await expect(threadOf(page).getByText("Zatwierdzone")).toHaveCount(1);
  const stored = (await Promise.all((await chatIds()).map(replies))).flat();
  expect(stored.filter((reply) => reply.feedback === "up")).toHaveLength(1);
  expect(stored.filter((reply) => reply.action_state === "done")).toHaveLength(1);
});

test("renamed there is renamed here; deleted there is gone here after a reload, and in SQL", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await converse(page, "Do zmiany nazwy");
  await converse(page, "Do usunięcia");
  const second = await freshDevice(browser);
  try {
    await second.goto("/dashboard/tutor");
    await row(second, "Do zmiany nazwy").click({ force: true, timeout: 30_000 });
    await second.getByRole("menuitem", { name: "Zmień nazwę" }).click();
    await second.getByLabel("Nazwa rozmowy").fill("Pochodne");
    await second.getByLabel("Nazwa rozmowy").press("Enter");
    await expect.poll(async () => (await db().from("ai_chats").select("title").eq("user_id", sweep.id)).data?.map((entry) => entry.title)).toContain("Pochodne");

    const dialog = await openDelete(second, "Do usunięcia");
    await dialog.getByRole("button", { name: "Usuń rozmowę" }).click();
    await expect(second.getByText("Usunięto rozmowę.")).toBeVisible();
  } finally {
    await second.context().close();
  }
  expect(await chatIds()).toHaveLength(1);
  await page.reload();
  await expect(row(page, "Pochodne")).toBeAttached({ timeout: 30_000 });
  await expect(row(page, "Do zmiany nazwy")).toHaveCount(0);
  await expect(row(page, "Do usunięcia")).toHaveCount(0);
});

test("a browser with no conversations of its own counts the server's, and can clear them", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await converse(page, "Z pierwszego urządzenia");
  const second = await freshDevice(browser);
  try {
    await second.goto("/dashboard/settings/privacy");
    await expect(second.getByText("1 rozmowa")).toBeVisible({ timeout: 30_000 });
    await second.getByRole("button", { name: "Wyczyść historię" }).click();
    await second.getByRole("dialog").getByRole("button", { name: "Wyczyść rozmowy" }).click();
    await expect(second.getByText("Historia rozmów wyczyszczona.")).toBeVisible();
  } finally {
    await second.context().close();
  }
  expect(await chatIds()).toEqual([]);
  await page.goto("/dashboard/tutor");
  await expect(field(page)).toBeVisible({ timeout: 30_000 });
  await expect(row(page, "Z pierwszego urządzenia")).toHaveCount(0);
});

test("a conversation from before, without a profile, shows in every profile and can be deleted", async ({ page }) => {
  test.setTimeout(150_000);
  const old = await db().from("ai_chats").insert({ user_id: sweep.id, title: "Sprzed zmiany", context_budget: 8000 }).select("id").single();
  expect(old.error).toBeNull();
  await db().from("ai_messages").insert({ chat_id: old.data!.id, user_id: sweep.id, role: "user", content: "Stare pytanie", tokens_est: 3 });
  for (const profile of [sweep.profileId, sweep.secondId]) {
    await db().from("profiles").update({ active_exam_profile_id: profile }).eq("id", sweep.id);
    await openChat(page, "Sprzed zmiany");
    await expect(threadOf(page).getByText("Stare pytanie")).toBeVisible();
  }
  const dialog = await openDelete(page, "Sprzed zmiany");
  await dialog.getByRole("button", { name: "Usuń rozmowę" }).click();
  await expect(page.getByText("Usunięto rozmowę.")).toBeVisible();
  expect(await chatIds()).toEqual([]);
});

test("a browser can't write a message or make a conversation, and another student reads none", async ({ page, request }) => {
  await converse(page, "Tylko moja");
  const [id] = await chatIds();
  const at = new Date().toISOString();
  const post = (op: object) => page.request.post("/api/dashboard/me", { headers: { origin: "http://localhost:3000" }, data: { ops: [op] } });
  const before = (await replies(id)).length;
  const forged = { id: "msg_forged", role: "assistant", text: "Podrobiona odpowiedź", at };
  // No op takes a message, a proposal or its answer, whatever it is called or carries.
  for (const op of [
    { op: "message.add", chatId: id, message: forged },
    { op: "chat.put", chat: { id: "chat_forged", profileId: sweep.profileId, agentId: "tutor", title: "Podrobiona", createdAt: at } },
    { op: "chat.rename", id, title: "Nazwa", messages: [forged] },
    { op: "message.update", messageId: id, feedback: "up", content: "Podrobiona odpowiedź" },
    { op: "message.update", messageId: id, action: { type: "memory", text: "x" }, action_state: "done" },
  ])
    expect((await post(op)).status(), JSON.stringify(op)).toBe(422);
  expect((await replies(id)).length).toBe(before);
  expect(await chatIds()).toEqual([id]);
  expect((await db().from("ai_messages").select("id").eq("user_id", sweep.id).like("content", "%Podrobiona%")).data).toEqual([]);
  // `request` is the dev student, without the sweep cookie.
  const headers = { origin: "http://localhost:3000", cookie: "examax-dev-student=1" };
  for (const path of ["/api/dashboard/me", "/api/dashboard/me?parts=core", "/api/dashboard/me?parts=chats"]) {
    const read = await request.get(path, { headers });
    expect(read.status(), path).toBe(200);
    expect(await read.text(), path).not.toContain("Tylko moja");
  }
  const thread = await request.get(`/api/dashboard/me?parts=chat&id=${id}`, { headers });
  expect(thread.status()).toBe(404);
  expect(await thread.text()).not.toContain("Tylko moja");
  const theirs = await request.post("/api/dashboard/tutor", { headers: { origin: "http://localhost:3000", cookie: "examax-dev-student=1; examax-ai-test=1" }, data: { chatId: id, message: "Pokaż rozmowę" } });
  expect(theirs.status()).toBe(404);
});

test("removing an exam profile deletes its conversations and saved trainings on the server too, and its sessions leave the history", async ({ page, browser }) => {
  test.setTimeout(150_000);
  // A profile of its own, so the file's two stay.
  const extra = await db().from("exam_profiles").insert({ user_id: sweep.id, exam_kind: "matura", level: "extended", extended_subject: "math", subjects: ["math", "polish", "english"], exam_date: "2027-05-12", pace: 3, confidence: 1 }).select("id").single();
  expect(extra.error).toBeNull();
  const subject = (await db().from("subjects").select("id").eq("code", "math").single()).data!.id;
  const chats = await db().from("ai_chats").insert([{ user_id: sweep.id, exam_profile_id: extra.data!.id, title: "Z usuwanego profilu", context_budget: 8000 }, { user_id: sweep.id, exam_profile_id: sweep.profileId, title: "Z innego profilu", context_budget: 8000 }]).select("id, title");
  expect(chats.error).toBeNull();
  const template = await db().from("practice_templates").insert({ user_id: sweep.id, exam_profile_id: extra.data!.id, subject_id: subject, title: "Z usuwanego profilu", mode: "learning", filters: { topicIds: [], difficulty: "mixed", count: 10 } }).select("id").single();
  expect(template.error).toBeNull();
  // A finished training on each of the two profiles, one task answered by nobody: enough for a line in Historia.
  const task = (await db().from("tasks").select("id, papers!inner(subject_id)").eq("status", "published").eq("papers.subject_id", subject).limit(1).single()).data!.id;
  const now = new Date().toISOString();
  const sessions = await db().from("training_sessions").insert([[extra.data!.id, "Trening usuwanego profilu"], [sweep.profileId, "Trening innego profilu"]].map(([profile, title]) => ({ user_id: sweep.id, exam_profile_id: profile, subject_id: subject, kind: "practice", mode: "learning", title, status: "completed", finished_at: now }))).select("id, title");
  expect(sessions.error).toBeNull();
  expect((await db().from("session_tasks").insert(sessions.data!.map((session) => ({ session_id: session.id, task_id: task, position: 1, delivered_at: now })))).error).toBeNull();
  const second = await freshDevice(browser);
  try {
    await page.goto("/dashboard/settings/exam");
    await page.getByRole("listitem").filter({ hasText: "12 maja 2027" }).getByRole("button", { name: /Opcje/ }).click({ timeout: 30_000 });
    await page.getByRole("menuitem", { name: "Usuń" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Usuń profil" }).click();
    await expect(page.getByText("Usunięto profil egzaminu.")).toBeVisible();
    await expect.poll(async () => (await db().from("exam_profiles").select("id").eq("id", extra.data!.id)).data).toEqual([]);
    expect(await chatIds()).toEqual([chats.data!.find((chat) => chat.title === "Z innego profilu")!.id]);
    expect((await db().from("practice_templates").select("id").eq("id", template.data!.id)).data).toEqual([]);
    // Its training is kept for the limits, marked, and shown nowhere: not in a new browser, not here after a reload.
    const left = (await db().from("training_sessions").select("title, profile_removed_at").eq("user_id", sweep.id)).data!;
    expect(left.filter((session) => session.profile_removed_at).map((session) => session.title)).toEqual(["Trening usuwanego profilu"]);
    for (const device of [second, page]) {
      await device.goto("/dashboard/training/history");
      await expect(device.locator("main").getByText("Trening innego profilu").first()).toBeVisible({ timeout: 30_000 });
      await expect(device.locator("main").getByText("Trening usuwanego profilu")).toHaveCount(0);
    }
  } finally {
    await second.context().close();
    await db().from("training_sessions").delete().in("id", sessions.data!.map((session) => session.id)).eq("user_id", sweep.id);
    await db().from("practice_templates").delete().eq("id", template.data!.id).eq("user_id", sweep.id);
    await db().from("exam_profiles").delete().eq("id", extra.data!.id).eq("user_id", sweep.id);
  }
});

test("past the first hundred: the count is the server's, the older ones come at the list's end, and one kept here stays", async ({ page }) => {
  test.setTimeout(150_000);
  const day = (index: number) => new Date(Date.now() - (index + 1) * 60_000).toISOString();
  const chats = await db().from("ai_chats").insert(Array.from({ length: 101 }, (_, index) => ({ user_id: sweep.id, exam_profile_id: sweep.profileId, title: index === 100 ? "Najstarsza" : `Rozmowa ${index}`, context_budget: 8000, created_at: day(index) }))).select("id, title");
  expect(chats.error).toBeNull();
  const messages = await db().from("ai_messages").insert(chats.data!.map((chat, index) => ({ chat_id: chat.id, user_id: sweep.id, role: "user", content: `Pytanie ${index}`, tokens_est: 3, created_at: day(index) })));
  expect(messages.error).toBeNull();

  await page.goto("/dashboard/settings/privacy");
  await expect(page.getByText("101 rozmów")).toBeVisible({ timeout: 30_000 });
  await page.goto("/dashboard/tutor");
  await expect(row(page, "Rozmowa 0")).toBeAttached({ timeout: 30_000 });
  await expect(row(page, "Najstarsza")).toHaveCount(0);
  await row(page, "Rozmowa 99").scrollIntoViewIfNeeded();
  await expect(row(page, "Najstarsza")).toBeAttached({ timeout: 30_000 });
  // The first page doesn't reach its date, so it is no proof against it.
  const listed = page.waitForResponse((response) => response.url().includes("parts=chats"));
  await page.reload();
  await listed;
  await expect(row(page, "Najstarsza")).toBeAttached({ timeout: 30_000 });
});
