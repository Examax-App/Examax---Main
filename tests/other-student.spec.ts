import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { APIRequestContext, PlaywrightWorkerArgs } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devStudentEnv, sweepStudentEnv, type DevStudentEnv } from "@/scripts/cke/env";
import { BASE, db, sweep, sweepTutor } from "./sweepTutor";

/**
 * SEC2 item 9 (21 Dec 2026): one student never reads or changes another's data. The sweep student owns one of
 * everything; the dev student asks for each by its real id, through the app's routes and straight at the Data API and
 * Storage with their own key. Every row of the owner's is compared before and after. examax-dev only; mock model.
 */

sweepTutor();

const HEADERS = { origin: BASE, "sec-fetch-site": "same-origin" };
const SECRET = "tylko-dla-wlasciciela";
/** The dev student, whatever the page's own cookies say. */
const OTHER = { ...HEADERS, cookie: "examax-dev-student=1; examax-ai-test=1" };

const signIn = async (env: DevStudentEnv) => {
  const client = createClient(env.url, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: env.email, password: env.password });
  if (error) throw new Error("sign-in failed");
  return { client: client as SupabaseClient, id: data.user.id };
};
const must = async <T>(call: PromiseLike<{ data: T; error: { message: string } | null }>) => {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data;
};

const OWNED = ["activity_events", "ai_chats", "ai_messages", "attempts", "exam_profiles", "notifications", "practice_templates", "push_subscriptions", "saved_tasks", "simulation_notes", "training_sessions", "tutor_agents", "tutor_memory", "user_plans", "user_settings", "user_topic_prefs"];
const ids = { session: "", task: "", bankTask: "", chat: "", message: "", memory: "", agent: "", template: "", note: "", notice: "", push: "", attempt: "", photo: "" };
let other: { client: SupabaseClient; id: string };
let request: APIRequestContext;

/** Everything the owner has, as text. */
async function owned() {
  const rows: Record<string, unknown> = { profile: await must(db().from("profiles").select("*").eq("id", sweep.id)), tasks: await must(db().from("session_tasks").select("*").eq("session_id", ids.session).order("id")) };
  for (const table of OWNED) rows[table] = ((await must(db().from(table).select("*").eq("user_id", sweep.id))) as unknown[]).map((row) => JSON.stringify(row)).sort();
  rows.photos = ((await db().storage.from("avatars").list(sweep.id)).data ?? []).map((file) => file.name);
  return rows;
}

/** One row of the owner's. */
const one = async (table: string, row: object) => ((await must(db().from(table).insert({ user_id: sweep.id, ...row }).select("id").single())) as { id: string }).id;

test.beforeEach(async ({ playwright }) => {
  if (!ids.session) await setUp(playwright);
  // The shared setup empties the conversations before each test.
  ids.chat = await one("ai_chats", { title: SECRET, exam_profile_id: sweep.profileId });
  ids.message = await one("ai_messages", { chat_id: ids.chat, role: "assistant", content: SECRET, action: { type: "memory", text: SECRET }, action_state: "pending" });
});

async function setUp(playwright: PlaywrightWorkerArgs["playwright"]) {
  await must(db().from("user_plans").update({ plan: "max" }).eq("user_id", sweep.id).select("plan"));
  const owner = await signIn(sweepStudentEnv()!);
  other = await signIn(devStudentEnv()!);
  request = await playwright.request.newContext({ baseURL: BASE });
  ids.session = (await must(owner.client.rpc("start_session", { p_kind: "practice", p_mode: "learning", p_subject: "math", p_filters: { exams: ["mp"], count: 2 }, p_exam_profile_id: sweep.profileId }))) as string;
  await must(owner.client.rpc("get_session_tasks", { p_session_id: ids.session }));
  const tasks = (await must(db().from("session_tasks").select("id, task_id").eq("session_id", ids.session).order("position"))) as Array<{ id: string; task_id: string }>;
  ids.task = tasks[0].id;
  ids.bankTask = tasks[0].task_id;
  await must(db().from("session_tasks").update({ draft_text: SECRET }).eq("id", ids.task).select("id"));
  const subject = ((await must(db().from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  ids.agent = await one("tutor_agents", { name: SECRET, face: "owl" }).catch(() => one("tutor_agents", { name: SECRET, face: "round" }));
  ids.template = await one("practice_templates", { exam_profile_id: sweep.profileId, title: SECRET, subject_id: subject, mode: "learning", filters: {} });
  ids.note = await one("simulation_notes", { session_task_id: ids.task, text: SECRET });
  ids.memory = await one("tutor_memory", { section: "learning", text: SECRET });
  ids.notice = await one("notifications", { category: "announcements", slot: `other-${ids.session}`, title: SECRET, body: SECRET, href: "/dashboard" });
  ids.push = await one("push_subscriptions", { endpoint: `https://fcm.googleapis.com/fcm/send/${ids.session}`, p256dh: SECRET, auth: SECRET });
  ids.photo = `${sweep.id}/${crypto.randomUUID()}.png`;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  expect((await db().storage.from("avatars").upload(ids.photo, png, { contentType: "image/png" })).error).toBeNull();
  await must(db().from("profiles").update({ avatar_path: ids.photo }).eq("id", sweep.id).select("id"));
}

test.afterAll(async () => {
  await request?.dispose();
  if (!ids.session) return;
  await db().storage.from("avatars").remove([ids.photo]);
  await db().from("profiles").update({ avatar_path: null }).eq("id", sweep.id);
  for (const table of ["notifications", "push_subscriptions", "practice_templates", "tutor_agents", "saved_tasks"]) await db().from(table).delete().eq("user_id", sweep.id);
  // Whatever an attack left on the dev student's side.
  await db().from("ai_chats").delete().eq("user_id", other.id).eq("title", "obcy");
  await db().from("tutor_agents").delete().eq("user_id", other.id).eq("name", "obcy");
  await db().from("practice_templates").delete().eq("user_id", other.id).eq("title", "obcy");
});

test("through the app's routes", async () => {
  test.setTimeout(120_000);
  const before = await owned();
  const seen: Array<[string, string]> = [];
  const call = async (name: string, method: "get" | "post", path: string, data?: object) => {
    const answer = await request[method](path, { headers: OTHER, ...(data ? { data } : {}) });
    const text = await answer.text();
    expect(text, name).not.toContain(SECRET);
    // Nor the database's own words: a table, a policy, a constraint.
    expect(text, name).not.toMatch(/violates|row-level|constraint|relation|"(42|23)\w{3}"/);
    seen.push([name, `${answer.status()} ${text.replace(/[0-9a-f-]{36}/g, "<id>").slice(0, 110)}`]);
    return answer;
  };
  const gone = crypto.randomUUID();
  /** Asked for the owner's id and for one that doesn't exist: the same status and the same words. */
  const alike = async (name: string, method: "get" | "post", path: (id: string) => string, data?: (id: string) => object) => {
    const mine = await call(name, method, path(name.startsWith("task") ? ids.task : name.startsWith("chat") ? ids.chat : ids.session), data?.(ids.task));
    const none = await call(`${name}, no such id`, method, path(gone), data?.(gone));
    expect.soft([mine.status(), await mine.text()], name).toEqual([none.status(), await none.text()]);
    expect(mine.status(), name).toBeGreaterThanOrEqual(400);
  };
  await alike("session tasks", "get", (id) => `/api/dashboard/sessions/${id}/tasks?task=${ids.task}`);
  await alike("session finish", "post", (id) => `/api/dashboard/sessions/${id}/finish`, () => ({}));
  await alike("session similar", "post", (id) => `/api/dashboard/sessions/${id}/similar`, (task) => ({ sessionTaskId: task }));
  await alike("task answer", "post", () => "/api/dashboard/attempts", (task) => ({ sessionTaskId: task, answer: { choice: "A" }, answerRaw: "A", timeMs: 1000 }));
  await alike("task hint", "post", () => "/api/dashboard/hints", (task) => ({ sessionTaskId: task, n: 1 }));
  await alike("chat messages", "get", (id) => `/api/dashboard/me?parts=chat&id=${id}`);
  for (const [name, data] of Object.entries({
    "tutor: a message in the owner's chat": { chatId: ids.chat, message: "obcy" },
    "tutor: approving the owner's request": { chatId: ids.chat, consent: { id: ids.message, item: "a0", allow: true, remember: false } },
    "tutor: a step of the owner's course": { chatId: ids.chat, step: { id: ids.message, n: 0 } },
    "tutor: stopping the owner's reply": { chatId: ids.chat, stop: true },
  }))
    expect((await call(name, "post", "/api/dashboard/tutor", data)).status(), name).toBe(404);

  // A new conversation of the other student's own, about the owner's task, tutor and exam profile: it's about none of them.
  const usage = (await db().from("ai_usage_daily").select("*").eq("user_id", other.id)).data ?? [];
  const mine = async () => (await must(db().from("ai_chats").select("id, agent_id, exam_profile_id, context_session_task_id").eq("user_id", other.id))) as Array<{ id: string }>;
  const had = new Set((await mine()).map((chat) => chat.id));
  const asked = await call("tutor: a new chat about the owner's things", "post", "/api/dashboard/tutor", { chatId: null, message: "obcy", agentId: ids.agent, profileId: sweep.profileId, aboutTask: ids.task, attachment: { kind: "task", sessionTaskId: ids.task } });
  const made = (await mine()).filter((chat) => !had.has(chat.id));
  try {
    if (asked.ok()) expect(made).toEqual([{ id: expect.any(String), agent_id: null, exam_profile_id: null, context_session_task_id: null }]);
    else expect(made).toEqual([]);
  } finally {
    if (made.length) await db().from("ai_chats").delete().in("id", made.map((chat) => chat.id));
    await db().from("ai_usage_daily").delete().eq("user_id", other.id);
    if (usage.length) await must(db().from("ai_usage_daily").insert(usage).select("day"));
  }

  // The writes of /api/dashboard/me: each answers on its own.
  const section = "learning";
  const profile = { id: sweep.profileId, exam: "e8", level: "basic", subjects: ["math"], extendedSubject: null, examDate: "2027-05-11", pace: 3, confidence: 1, createdAt: new Date().toISOString() };
  const agent = { id: ids.agent, name: "obcy", face: "round", purpose: "obcy", permissions: ["explain"], createdAt: new Date().toISOString() };
  const ops = [
    { op: "examProfile.put", profile },
    { op: "examProfile.delete", id: sweep.profileId },
    { op: "prefs", profileId: sweep.profileId, topicKeys: [], change: "reset" },
    { op: "template.put", template: { id: ids.template, profileId: "", title: "obcy", subject: "math", topicIds: [], difficulty: "mixed", count: 5, mode: "learning", createdAt: new Date().toISOString(), runs: 0 } },
    { op: "template.plan", id: ids.template, planned: { at: new Date(Date.now() + 86_400_000).toISOString(), repeat: "daily" } },
    { op: "template.plan", id: ids.template, planned: null },
    { op: "template.delete", id: ids.template },
    { op: "agent.create", agent },
    { op: "agent.update", agent },
    { op: "agent.delete", id: ids.agent },
    { op: "chat.rename", id: ids.chat, title: "obcy" },
    { op: "chat.delete", id: ids.chat },
    { op: "message.update", messageId: ids.message, feedback: "down" },
    { op: "memory.put", item: { id: ids.memory, section, text: "obcy", source: "user" }, profileId: null },
    { op: "memory.delete", id: ids.memory },
    { op: "session.meta", sessionId: ids.session, patch: { title: "obcy" } },
    { op: "task.patch", sessionTaskId: ids.task, patch: { draft_text: "obcy" } },
    { op: "note.add", sessionTaskId: ids.task, note: { id: crypto.randomUUID(), questionId: ids.bankTask, text: "obcy", at: new Date().toISOString() } },
    { op: "note.delete", id: ids.note },
    { op: "selfMark", sessionTaskId: ids.task, points: 1 },
  ];
  for (const op of ops) await call(`me: ${op.op}`, "post", "/api/dashboard/me", { ops: [op] });
  await call("inbox: read", "post", "/api/notify/inbox", { read: [ids.notice] });
  console.log(seen.map(([name, answer]) => `${name} → ${answer}`).join("\n"));
  expect(await owned()).toEqual(before);
});

test("straight at the Data API and Storage", async () => {
  test.setTimeout(120_000);
  const before = await owned();
  const seen: string[] = [];
  const client = other.client;
  for (const table of [...OWNED, "ai_usage_daily", "billing_customers", "subscriptions", "user_topic_mastery"]) {
    const { data, error } = await client.from(table).select("*").eq("user_id", sweep.id);
    expect(data ?? [], table).toEqual([]);
    seen.push(`select ${table} → ${error?.code ?? "0 rows"}`);
  }
  expect((await client.from("profiles").select("*").eq("id", sweep.id)).data).toEqual([]);
  expect((await client.from("session_tasks").select("*").eq("session_id", ids.session)).data).toEqual([]);

  const writes: Array<[string, PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>]> = [
    ["update profiles", client.from("profiles").update({ first_name: "obcy" }).eq("id", sweep.id).select()],
    ["update exam_profiles", client.from("exam_profiles").update({ pace: 3 }).eq("id", sweep.profileId).select()],
    ["insert exam_profiles for the owner", client.from("exam_profiles").insert({ user_id: sweep.id, exam_kind: "e8", level: "basic", subjects: ["math"], exam_date: "2027-05-11", pace: 5, confidence: 1 }).select()],
    ["delete ai_chats", client.from("ai_chats").delete().eq("id", ids.chat).select()],
    ["update ai_messages", client.from("ai_messages").update({ feedback: "down" }).eq("id", ids.message).select()],
    ["delete tutor_memory", client.from("tutor_memory").delete().eq("id", ids.memory).select()],
    ["update tutor_agents", client.from("tutor_agents").update({ name: "obcy" }).eq("id", ids.agent).select()],
    ["update practice_templates", client.from("practice_templates").update({ title: "obcy" }).eq("id", ids.template).select()],
    ["plan practice_templates", client.from("practice_templates").update({ planned_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", ids.template).select()],
    ["delete tutor_agents", client.from("tutor_agents").delete().eq("id", ids.agent).select()],
    ["delete simulation_notes", client.from("simulation_notes").delete().eq("id", ids.note).select()],
    ["update notifications", client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", ids.notice).select()],
    ["delete push_subscriptions", client.from("push_subscriptions").delete().eq("id", ids.push).select()],
    ["update training_sessions", client.from("training_sessions").update({ title: "obcy" }).eq("id", ids.session).select()],
    ["update session_tasks", client.from("session_tasks").update({ draft_text: "obcy" }).eq("id", ids.task).select()],
    ["saved_tasks for the owner", client.from("saved_tasks").insert({ user_id: sweep.id, task_id: ids.bankTask }).select()],
    ["update user_settings", client.from("user_settings").update({ appearance: "dark" }).eq("user_id", sweep.id).select()],
  ];
  for (const [name, write] of writes) {
    const { data, error } = await write;
    seen.push(`${name} → ${error ? `${error.code} ${error.message.slice(0, 60)}` : `${(data as unknown[]).length} rows`}`);
    expect(data ?? [], name).toEqual([]);
  }

  // Functions that take an id: the owner's and one that doesn't exist get the same words.
  const gone = crypto.randomUUID();
  const functions: Array<[string, (owner: boolean) => object]> = [
    ["get_session_tasks", (o) => ({ p_session_id: o ? ids.session : gone })],
    ["get_session_task", (o) => ({ p_session_id: o ? ids.session : gone, p_position: 1 })],
    ["finish_session", (o) => ({ p_session_id: o ? ids.session : gone })],
    ["add_session_task", (o) => ({ p_session_id: o ? ids.session : gone, p_after_position: 1 })],
    ["submit_attempt", (o) => ({ p_session_task_id: o ? ids.task : gone, p_answer: { choice: "A" }, p_answer_raw: "A" })],
    ["get_hint", (o) => ({ p_session_task_id: o ? ids.task : gone, p_n: 1 })],
    ["set_topic_prefs", (o) => ({ p_exam_profile: o ? sweep.profileId : gone, p_topic_keys: null, p_change: "reset" })],
    ["start_session", (o) => ({ p_kind: "practice", p_mode: "learning", p_subject: "math", p_filters: { exams: ["mp"], count: 1 }, p_exam_profile_id: o ? sweep.profileId : gone })],
  ];
  for (const [name, args] of functions) {
    const [mine, none] = [await client.rpc(name, args(true)), await client.rpc(name, args(false))];
    seen.push(`${name} → ${mine.error?.code} ${mine.error?.message}; no such id → ${none.error?.code} ${none.error?.message}`);
    expect(mine.error, name).not.toBeNull();
    expect.soft([mine.error?.code, mine.error?.message], name).toEqual([none.error?.code, none.error?.message]);
  }
  const memory = await client.rpc("put_memory", { p_id: ids.memory, p_section: "learning", p_text: "obcy", p_source: "user" });
  expect(memory.error).not.toBeNull();
  seen.push(`put_memory → ${memory.error?.code} ${memory.error?.message}`);

  const storage = client.storage.from("avatars");
  expect((await storage.download(ids.photo)).data).toBeNull();
  expect((await storage.list(sweep.id)).data ?? []).toEqual([]);
  expect((await storage.createSignedUrl(ids.photo, 60)).data).toBeNull();
  await storage.remove([ids.photo]);
  await storage.upload(`${sweep.id}/obcy.png`, Buffer.from("x"), { contentType: "image/png" });
  console.log(seen.join("\n"));
  expect(await owned()).toEqual(before);
});

test("pointing one's own profile at the owner's photo or exam profile gives nothing", async () => {
  const own = (await must(db().from("profiles").select("avatar_path, active_exam_profile_id").eq("id", other.id).single())) as { avatar_path: string | null; active_exam_profile_id: string | null };
  try {
    const photo = await other.client.from("profiles").update({ avatar_path: ids.photo }).eq("id", other.id).select("avatar_path");
    const read = await request.get("/api/dashboard/me/avatar", { headers: OTHER });
    const active = await other.client.from("profiles").update({ active_exam_profile_id: sweep.profileId }).eq("id", other.id).select("active_exam_profile_id");
    const me = await (await request.get("/api/dashboard/me?parts=core", { headers: OTHER })).text();
    console.log(`own avatar_path → ${photo.error?.code ?? "written"}; the photo route → ${read.status()}; own active profile → ${active.error?.code ?? "written"}`);
    expect(read.status(), "the owner's photo").not.toBe(200);
    expect(JSON.parse(me).examProfiles.map((profile: { id: string }) => profile.id)).not.toContain(sweep.profileId);
  } finally {
    await must(db().from("profiles").update(own).eq("id", other.id).select("id"));
  }
});
