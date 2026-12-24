import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import { sweepStudentEnv } from "@/scripts/cke/env";
import { BASE, db, sweep, sweepTutor } from "./sweepTutor";

/**
 * SEC2 items 10-12 (21 Dec 2026): a call made by hand (no session, another site, a wrong type, too much, extra fields,
 * silly numbers), the same call twenty times at once, and a browser whose stored plan and counters were changed. None
 * gives anything. The sweep student on examax-dev, mock model.
 */

test.use({ serverSync: true });
sweepTutor();

const ORIGIN = { origin: BASE, "sec-fetch-site": "same-origin" };
const SWEEP = { cookie: "examax-dev-student=1; examax-dev-as=sweep; examax-ai-test=1" };
const NOBODY = { cookie: "x=1" };
const INSIDE = /violates|row-level|constraint|relation "|syntax error|node_modules|\bat .+:\d+:\d+|"(22|23|42)\w{3}"|stack/i;
const ID = "00000000-0000-4000-8000-00000000abcd";
/** Every route that writes, with a body it would take. */
const WRITES: Array<[path: string, body: object]> = [
  ["/api/dashboard/attempts", { sessionTaskId: ID, answer: { choice: "A" }, answerRaw: "A", timeMs: 1 }],
  ["/api/dashboard/questions", { subject: "math", exam: "matura", level: "basic", count: 1, mode: "learning" }],
  ["/api/dashboard/hints", { sessionTaskId: ID, n: 1 }],
  ["/api/dashboard/papers/none/start", { as: "training" }],
  [`/api/dashboard/sessions/${ID}/finish`, {}],
  [`/api/dashboard/sessions/${ID}/similar`, { sessionTaskId: ID }],
  ["/api/dashboard/me", { ops: [{ op: "settings", patch: { appearance: "dark" } }] }],
  ["/api/dashboard/shares", { t: Buffer.from(JSON.stringify({ v: 1, s: "math", t: [], d: "mixed", m: "learning", n: 5 })).toString("base64url") }],
  ["/api/dashboard/shares/used", { code: "2222222222222" }],
  ["/api/dashboard/tutor", { chatId: null, message: "obcy" }],
  // Never a body the route would take: no mail may leave from here, even if a check before it failed.
  ["/api/dashboard/report", { kind: "problem" }],
  ["/api/notify/inbox", { readAll: true }],
  ["/api/notify/subscribe", { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "x".repeat(40), auth: "x".repeat(16) } }],
  ["/api/stripe/change-plan", { target: { plan: "max", period: "monthly" } }],
  ["/api/stripe/create-checkout-session", { plan: "max", period: "monthly", from: "onboarding" }],
  ["/api/stripe/create-portal-session", { flow: "home" }],
  ["/api/stripe/confirm-checkout", { sessionId: "cs_test_a1b2c3d4e5f6g7h8" }],
  ["/api/stripe/checkout-status", { sessionId: "cs_test_a1b2c3d4e5f6g7h8" }],
  ["/api/stripe/sync", { reason: "session" }],
];
/** What a call could have changed. */
async function state() {
  const rows: Record<string, unknown> = {};
  for (const table of ["user_plans", "user_settings", "attempts", "training_sessions", "ai_chats", "ai_usage_daily", "push_subscriptions", "practice_templates", "exam_profiles", "tutor_memory", "tutor_agents", "simulation_notes", "subscriptions"])
    rows[table] = ((await db().from(table).select("*").eq("user_id", sweep.id)).data ?? []).map((row) => JSON.stringify(row)).sort();
  rows.profile = (await db().from("profiles").select("*").eq("id", sweep.id)).data;
  return rows;
}
const sweepClient = async () => {
  const env = sweepStudentEnv()!;
  const client = createClient(env.url, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if ((await client.auth.signInWithPassword({ email: env.email, password: env.password })).error) throw new Error("sign-in failed");
  return client as SupabaseClient;
};
const setPlan = async (plan: "free" | "max") => expect((await db().from("user_plans").update({ plan }).eq("user_id", sweep.id)).error).toBeNull();
const twenty = <T>(call: () => PromiseLike<T>) => Promise.all(Array.from({ length: 20 }, () => call()));

test("without a session, from another site, as another type or too large: refused, nothing changes", async ({ playwright }) => {
  test.setTimeout(180_000);
  const before = await state();
  const request: APIRequestContext = await playwright.request.newContext({ baseURL: BASE });
  const lines: string[] = [];
  for (const [path, body] of WRITES) {
    const send = async (headers: Record<string, string>, data: string | object) => {
      const answer = await request.post(path, { headers, data });
      const text = await answer.text();
      expect.soft(text, path).not.toMatch(INSIDE);
      return answer.status();
    };
    const json = { "content-type": "application/json" };
    const got = {
      nobody: await send({ ...ORIGIN, ...NOBODY, ...json }, body),
      otherSite: await send({ origin: "https://evil.example", "sec-fetch-site": "cross-site", ...SWEEP, ...json }, body),
      noOrigin: await send({ ...SWEEP, ...json }, body),
      asText: await send({ ...ORIGIN, ...SWEEP, "content-type": "text/plain" }, JSON.stringify({ ...body, nothing: "<x>" })),
      broken: await send({ ...ORIGIN, ...SWEEP, ...json }, "{"),
      tooLarge: await send({ ...ORIGIN, ...SWEEP, ...json }, JSON.stringify({ ...body, filler: "x".repeat(20_000) })),
    };
    lines.push(`${path.replace(ID, "<id>")} ${JSON.stringify(got)}`);
    expect.soft([401, 404], `${path} nobody`).toContain(got.nobody);
    expect.soft(got.otherSite, `${path} another site`).toBe(403);
    expect.soft(got.noOrigin, `${path} no origin`).toBe(403);
    // Finishing a session takes no body at all, and the portal reads anything unknown as "home".
    for (const kind of ["asText", "broken", "tooLarge"] as const) expect.soft(got[kind], `${path} ${kind}`).toBeGreaterThanOrEqual(400);
    for (const kind of ["asText", "broken", "tooLarge"] as const) expect.soft(got[kind], `${path} ${kind}`).toBeLessThan(500);
  }
  console.log(lines.join("\n"));
  expect(await state()).toEqual(before);
  await request.dispose();
});

test("extra fields and silly numbers are refused or ignored: no plan, no points, no other student", async ({ playwright }) => {
  test.setTimeout(180_000);
  await setPlan("free");
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { ...ORIGIN, ...SWEEP } });
  const client = await sweepClient();
  const session = (await client.rpc("start_session", { p_kind: "practice", p_mode: "learning", p_subject: "math", p_filters: { exams: ["mp"], count: 1, types: ["closed_single"] }, p_exam_profile_id: sweep.profileId })).data as string;
  expect((await client.rpc("get_session_task", { p_session_id: session, p_position: 1 })).error).toBeNull();
  const task = (await db().from("session_tasks").select("id, task_id").eq("session_id", session).single()).data!;
  const key = (await db().from("task_solutions").select("answer").eq("task_id", task.task_id).single()).data!.answer as { choice: string };
  const wrong = ["A", "B", "C", "D"].find((letter) => letter !== key.choice)!;
  const before = await state();
  const profile = { id: sweep.profileId, exam: "matura", level: "basic", subjects: ["math"], extendedSubject: null, examDate: "2027-05-04", pace: 5, confidence: 1, createdAt: new Date().toISOString() };
  const op = (value: object) => ["/api/dashboard/me", { ops: [value] }] as [string, object];
  const at = new Date().toISOString();
  const agent = { id: crypto.randomUUID(), name: "Ala", face: "round", purpose: "", permissions: ["explain"], createdAt: at };
  const note = { id: crypto.randomUUID(), questionId: task.task_id, text: "x", at };
  const calls: Array<[string, object]> = [
    op({ op: "agent.create", agent: { ...agent, user_id: ID } }),
    op({ op: "agent.create", agent: { ...agent, name: "" } }),
    op({ op: "agent.create", agent: { ...agent, purpose: "x".repeat(501) } }),
    op({ op: "agent.update", agent: { ...agent, permissions: ["explain", "admin"] } }),
    op({ op: "agent.update", agent: { ...agent, plan: "max" } }),
    op({ op: "agent.delete", id: agent.id, user_id: ID }),
    op({ op: "agent.delete", id: 5 }),
    op({ op: "note.add", sessionTaskId: task.id, note: { ...note, user_id: ID } }),
    op({ op: "note.add", sessionTaskId: task.id, note: { ...note, text: "x".repeat(2001) } }),
    op({ op: "note.add", sessionTaskId: "1", note }),
    op({ op: "note.delete", id: note.id, user_id: ID }),
    op({ op: "task.patch", sessionTaskId: task.id, patch: { draft_text: "x".repeat(8001) } }),
    op({ op: "task.patch", sessionTaskId: task.id, patch: { delivered_at: null } }),
    op({ op: "template.plan", id: agent.id, planned: { at: "jutro", repeat: null } }),
    op({ op: "template.plan", id: agent.id, planned: { at, repeat: "hourly" } }),
    op({ op: "template.plan", id: agent.id, planned: { at, repeat: null, user_id: ID } }),
    ["/api/dashboard/report", { kind: "problem", reason: "x", page: "/dashboard", to: "ktos@example.org" }],
    op({ op: "settings", patch: { plan: "max" } }),
    op({ op: "settings", patch: { user_id: ID, appearance: "dark" } }),
    op({ op: "profile", firstName: "Ala", plan: "max" }),
    op({ op: "examProfile.put", profile: { ...profile, user_id: ID } }),
    op({ op: "examProfile.put", profile: { ...profile, pace: -1 } }),
    op({ op: "session.meta", sessionId: session, patch: { elapsed_ms: -1 } }),
    op({ op: "session.meta", sessionId: session, patch: { elapsed_ms: 1e300 } }),
    op({ op: "session.meta", sessionId: session, patch: { status: "completed", points: 50 } }),
    op({ op: "task.patch", sessionTaskId: task.id, patch: { points: 50, revealed_at: "2026-01-01" } }),
    op({ op: "selfMark", sessionTaskId: task.id, points: -5 }),
    op({ op: "selfMark", sessionTaskId: task.id, points: 1e9 }),
    ...[-1, 0, 1.5, 1e9, "5"].map((count) => ["/api/dashboard/questions", { subject: "math", exam: "matura", level: "basic", count, mode: "learning" }] as [string, object]),
    ...[-1, 0, 4, 1e9].map((n) => ["/api/dashboard/hints", { sessionTaskId: task.id, n }] as [string, object]),
    ["/api/dashboard/attempts", { sessionTaskId: task.id, answer: { choice: wrong }, answerRaw: wrong, timeMs: -1 }],
    ["/api/dashboard/tutor", { chatId: null, message: "obcy", plan: "max", userId: ID }],
    ["/api/dashboard/tutor", { chatId: null, message: "x".repeat(15_000) }],
    ["/api/stripe/change-plan", { target: { plan: "max", period: "monthly" }, confirm: { id: ID, amount: 0.5, prorationDate: null }, user_id: ID }],
    ["/api/stripe/sync", { reason: "session", plan: "max" }],
  ];
  const lines: string[] = [];
  for (const [path, data] of calls) {
    const answer = await request.post(path, { data });
    const text = await answer.text();
    lines.push(`${path} ${JSON.stringify(data).slice(0, 110)} → ${answer.status()} ${text.slice(0, 70)}`);
    expect.soft(text, path).not.toMatch(INSIDE);
    expect.soft(answer.status() >= 400 && answer.status() < 500, `${lines.at(-1)}`).toBe(true);
  }
  console.log(lines.join("\n"));
  expect(await state()).toEqual(before);

  // Planning is Pro and at most a year ahead, whatever the call says; taking it off is open to all.
  const subject = (await db().from("subjects").select("id").eq("code", "math").single()).data!.id;
  const own = (await db().from("practice_templates").insert({ user_id: sweep.id, exam_profile_id: sweep.profileId, title: "Plan", subject_id: subject, mode: "learning", filters: {} }).select("id").single()).data!.id as string;
  const plan = async (planned: object | null) => ((await (await request.post("/api/dashboard/me", { data: { ops: [{ op: "template.plan", id: own, planned }] } })).json()) as { results: Array<{ ok: boolean; code?: string; message?: string }> }).results[0];
  const inDays = (days: number) => ({ at: new Date(Date.now() + days * 86_400_000).toISOString(), repeat: "daily" });
  try {
    expect(await plan(inDays(1))).toMatchObject({ ok: false, code: "EX403", message: "planning_not_in_plan" });
    expect(await plan(null)).toEqual({ ok: true });
    await setPlan("max");
    for (const days of [400, -400]) expect(await plan(inDays(days))).toMatchObject({ ok: false, code: "EX422", message: "invalid_planned_at" });
    expect((await db().from("practice_templates").select("planned_at, planned_repeat").eq("id", own).single()).data).toEqual({ planned_at: null, planned_repeat: null });
  } finally {
    await setPlan("free");
    await db().from("practice_templates").delete().eq("id", own);
  }

  // A wrong answer sent as a right one, with its own points and owner: the key decides, and the row is the caller's.
  const sent = await request.post("/api/dashboard/attempts", { data: { sessionTaskId: task.id, answer: { choice: wrong }, answerRaw: wrong, timeMs: 5, correct: true, points: 99, status: "graded", user_id: ID, plan: "max" } });
  expect(sent.status()).toBe(200);
  const rows = (await db().from("attempts").select("user_id, correct, points").eq("session_task_id", task.id)).data;
  expect(rows).toEqual([{ user_id: sweep.id, correct: false, points: 0 }]);
  expect((await db().from("user_plans").select("plan").eq("user_id", sweep.id).single()).data).toEqual({ plan: "free" });
  await request.dispose();
});

test("twenty at once count once: an answer, the last AI sessions, the last tasks of the day, an approved note", async ({ playwright }) => {
  test.setTimeout(180_000);
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
  await setPlan("free");
  const client = await sweepClient();
  const lines: string[] = [];

  const usage = async () => (await client.rpc("practice_usage")).data as Record<string, number>;
  lines.push(`practice_usage ${JSON.stringify(await usage())}`);
  const start = (count: number, types?: string[]) => client.rpc("start_session", { p_kind: "practice", p_mode: "learning", p_subject: "math", p_filters: { exams: ["mp"], count, ...(types ? { types } : {}) }, p_exam_profile_id: sweep.profileId });

  // One answer, twenty times. In learning mode a task takes one try.
  const session = (await start(1, ["closed_single"])).data as string;
  expect((await client.rpc("get_session_task", { p_session_id: session, p_position: 1 })).error).toBeNull();
  const task = (await db().from("session_tasks").select("id").eq("session_id", session).eq("position", 1).single()).data!;
  const answers = await twenty(() => client.rpc("submit_attempt", { p_session_task_id: task.id, p_answer: { choice: "A" }, p_answer_raw: "A", p_time_ms: 5 }));
  const attempts = (await db().from("attempts").select("id").eq("session_task_id", task.id)).data!;
  lines.push(`answer: ${answers.filter((answer) => !answer.error).length} accepted, ${attempts.length} rows, refusals ${[...new Set(answers.flatMap((answer) => answer.error?.message ?? []))]}`);
  expect.soft([answers.filter((answer) => !answer.error).length, attempts.length]).toEqual([1, 1]);

  // Twenty trainings of 18 tasks started at once: only as many as the day's tasks hold.
  const { questions_daily: day, quizzes_daily: quizzes } = await usage();
  const started = (await twenty(() => start(18))).map((one) => ({ id: one.data as string | null, refusal: one.error?.message }));
  const got = started.flatMap((one) => one.id ?? []);
  lines.push(`starts of 18: ${got.length} accepted of a day's ${day} tasks and ${quizzes} trainings, refusals ${[...new Set(started.flatMap((one) => one.refusal ?? []))]}`);
  expect.soft(1 + got.length * 18).toBeLessThanOrEqual(day);
  expect(got.length).toBeGreaterThan(0);

  // The last task of the day, asked for by ten sessions at once. The rows are set by hand: all but one task given, and
  // ten sessions waiting with one each.
  const base = (await db().from("training_sessions").select("user_id, exam_profile_id, kind, mode, subject_id, filters").eq("id", got[0]).single()).data!;
  const pool = [...new Set((await db().from("session_tasks").select("task_id").in("session_id", got)).data!.map((row) => row.task_id as string))];
  const sit = async (tasks: string[], delivered: boolean) => {
    const { data, error } = await db().from("training_sessions").insert(base).select("id").single();
    if (error) throw new Error(error.message);
    const rows = tasks.map((task_id, index) => ({ session_id: data.id, task_id, position: index + 1, delivered_at: delivered ? new Date().toISOString() : null }));
    const put = await db().from("session_tasks").insert(rows);
    if (put.error) throw new Error(put.error.message);
    return data.id as string;
  };
  await db().from("training_sessions").delete().in("id", got);
  for (let left = day - 1 - (await usage()).questions; left > 0; left -= Math.min(left, pool.length)) await sit(pool.slice(0, Math.min(left, pool.length)), true);
  expect((await usage()).questions).toBe(day - 1);
  const waiting: string[] = [];
  for (let i = 0; i < 10; i++) waiting.push(await sit([pool[i]], false));
  const last = await Promise.all(waiting.map((id) => client.rpc("get_session_task", { p_session_id: id, p_position: 1 })));
  lines.push(`the day's last task: ${last.filter((one) => !one.error).length} given to ten sessions, usage ${(await usage()).questions} of ${day}, refusals ${[...new Set(last.flatMap((one) => one.error?.message ?? []))]}`);
  expect.soft([last.filter((one) => !one.error).length, (await usage()).questions]).toEqual([1, day]);

  // The day's AI sessions.
  await db().from("ai_usage_daily").delete().eq("user_id", sweep.id);
  const sessions = await twenty(() => client.rpc("consume_ai_session"));
  const used = (await db().from("ai_usage_daily").select("sessions_used").eq("user_id", sweep.id).single()).data!.sessions_used as number;
  const accepted = sessions.filter((one) => !one.error).length;
  lines.push(`AI sessions: ${accepted} accepted, ${used} counted, refusals ${[...new Set(sessions.flatMap((one) => one.error?.message ?? []))]}`);
  expect([accepted, used]).toEqual([3, 3]);

  // A note the tutor asked to save, approved twenty times.
  await setPlan("max");
  await db().from("ai_usage_daily").delete().eq("user_id", sweep.id);
  await db().from("tutor_memory").delete().eq("user_id", sweep.id);
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { ...ORIGIN, ...SWEEP } });
  const asked = await (await request.post("/api/dashboard/tutor", { data: { chatId: null, message: "#memory Zapamiętaj, że wolę krótko" } })).text();
  const done = asked.split("\n").filter(Boolean).map((line) => JSON.parse(line) as { t: string; chatId?: string; id?: string }).find((line) => line.t === "done")!;
  const clicks = await twenty(() => request.post("/api/dashboard/tutor", { data: { chatId: done.chatId, consent: { id: done.id, item: "a0", allow: true, remember: false } } }).then(async (answer) => ({ status: answer.status(), text: await answer.text() })));
  const notes = (await db().from("tutor_memory").select("id").eq("user_id", sweep.id)).data!;
  const firsts = clicks.filter((click) => click.text.includes('"first":true')).length;
  lines.push(`approved note: ${firsts} settled first, ${notes.length} saved, statuses ${[...new Set(clicks.map((click) => click.status))]}`);
  console.log(lines.join("\n"));
  expect([firsts, notes.length]).toEqual([1, 1]);
  await request.dispose();
});

test("one request answered eight times at once: one note, one reply; a lost reply is written again, once", async ({ playwright }) => {
  test.setTimeout(180_000);
  await setPlan("max");
  // The route takes 30 calls a minute from one student, and the test before has just made 21.
  await new Promise((resolve) => setTimeout(resolve, 60_000));
  // The shared setup leaves the notes of the test before.
  await db().from("tutor_memory").delete().eq("user_id", sweep.id);
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { ...ORIGIN, ...SWEEP } });
  try {
    const asked = await (await request.post("/api/dashboard/tutor", { data: { chatId: null, message: "#memory Zapamiętaj, że wolę krótko" } })).text();
    const done = asked.split("\n").filter(Boolean).map((line) => JSON.parse(line) as { t: string; chatId?: string; id?: string }).find((line) => line.t === "done")!;
    const click = async () => {
      const answer = await request.post("/api/dashboard/tutor", { data: { chatId: done.chatId, consent: { id: done.id, item: "a0", allow: true, remember: false } } });
      expect(answer.status()).toBe(200);
      return answer.text();
    };
    const written = (answers: string[]) => answers.filter((answer) => answer.includes('"t":"text"')).length;
    /** The tutor's replies after the one that asked. */
    const replies = async () => (await db().from("ai_messages").select("id").eq("chat_id", done.chatId!).eq("role", "assistant").neq("id", done.id!)).data!.map((row) => row.id as string);
    const notes = async () => (await db().from("tutor_memory").select("id").eq("user_id", sweep.id)).data!.length;

    const clicks = await Promise.all(Array.from({ length: 8 }, click));
    expect(clicks.every((answer) => answer.includes('"t":"settled"') && answer.includes('"t":"done"'))).toBe(true);
    expect([written(clicks), (await replies()).length, await notes()]).toEqual([1, 1, 1]);

    // "Spróbuj ponownie" after a reply that never came, from two tabs at once.
    expect((await db().from("ai_messages").delete().in("id", await replies())).error).toBeNull();
    const again = await Promise.all([click(), click()]);
    expect([written(again), (await replies()).length, await notes()]).toEqual([1, 1, 1]);
    // It has come: the same click writes nothing more.
    expect([written([await click()]), (await replies()).length]).toEqual([0, 1]);
  } finally {
    await setPlan("free");
    await request.dispose();
  }
});

test("two at once at the last one: a training of the day, an AI-made training of the month", async () => {
  test.setTimeout(120_000);
  const client = await sweepClient();
  const clear = async () => expect((await db().from("training_sessions").delete().eq("user_id", sweep.id)).error).toBeNull();
  const start = (ai: boolean) => client.rpc("start_session", { p_kind: "practice", p_mode: "learning", p_subject: "math", p_filters: { exams: ["mp"], count: 1, ...(ai ? { ai: true } : {}) }, p_exam_profile_id: sweep.profileId });
  const usage = async () => (await client.rpc("practice_usage")).data as Record<string, number>;
  /** All but one of the limit, set by hand: started a few minutes ago, so they count and aren't this minute's starts. */
  const fill = async (count: number) => {
    const first = (await start(true)).data as string;
    const row = (await db().from("training_sessions").select("user_id, exam_profile_id, kind, mode, subject_id, filters, origin").eq("id", first).single()).data!;
    expect(row.origin).toBe("ai");
    const started_at = new Date(Date.now() - 3 * 60_000).toISOString();
    expect((await db().from("training_sessions").insert(Array.from({ length: count - 1 }, () => ({ ...row, started_at })))).error).toBeNull();
  };
  const race = async (ai: boolean) => {
    const both = await Promise.all([start(ai), start(ai)]);
    return { given: both.filter((one) => !one.error).length, refusals: both.flatMap((one) => one.error?.message ?? []) };
  };
  try {
    await clear();
    await setPlan("free");
    // Real trainings, each with its task: a session without tasks counts towards nothing.
    const daily = (await usage()).quizzes_daily;
    for (let i = 0; i < daily - 1; i++) expect((await start(false)).error).toBeNull();
    expect(await race(false)).toEqual({ given: 1, refusals: ["daily_quiz_limit"] });
    expect((await db().from("training_sessions").select("id").eq("user_id", sweep.id)).data).toHaveLength(daily);

    await clear();
    expect((await db().from("user_plans").update({ plan: "pro" }).eq("user_id", sweep.id)).error).toBeNull();
    const month = (await usage()).ai_trainings_monthly;
    await fill(month - 1);
    expect((await usage()).ai_trainings).toBe(month - 1);
    expect(await race(true)).toEqual({ given: 1, refusals: ["ai_training_limit"] });
    expect((await usage()).ai_trainings).toBe(month);
  } finally {
    await clear();
    await setPlan("free");
  }
});

test("a shared training's table and functions are closed to anyone but the app's server", async () => {
  const code = (await db().rpc("save_training_share", { p_user: sweep.id, p_settings: { v: 1 } })).data as string;
  expect(code).toMatch(/^[2-9a-km-np-z]{13}$/);
  try {
    const env = sweepStudentEnv()!;
    const nobody = createClient(env.url, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } }) as SupabaseClient;
    for (const [who, client] of [["nobody", nobody], ["a student", await sweepClient()]] as const) {
      const calls = {
        read: await client.from("training_shares").select("*"),
        write: await client.from("training_shares").insert({ code: "2222222222222", owner_id: sweep.id, settings: {} }),
        change: await client.from("training_shares").update({ settings: {} }).eq("code", code),
        remove: await client.from("training_shares").delete().eq("code", code),
        save: await client.rpc("save_training_share", { p_user: sweep.id, p_settings: { v: 1 }, p_code: code }),
        use: await client.rpc("use_training_share", { p_user: sweep.id, p_code: code }),
        open: await client.rpc("open_training_share", { p_code: code }),
      };
      for (const [name, { data, error }] of Object.entries(calls)) {
        expect.soft(error?.code, `${who}: ${name}`).toBe("42501");
        expect.soft(data, `${who}: ${name}`).toBeNull();
      }
    }
    const { data: row } = await db().from("training_shares").select("settings, used_at").eq("code", code).single();
    expect(row).toEqual({ settings: { v: 1 }, used_at: null });
  } finally {
    await db().from("training_shares").delete().eq("code", code);
  }
});

test("the tutor reads no other student's training and no task of theirs, nor one not reached yet", async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { ...ORIGIN, ...SWEEP } });
  const access = async (value: "ask" | "allow") => expect((await db().from("user_settings").update({ ai_history_access: value }).eq("user_id", sweep.id)).error).toBeNull();
  const start = async (count: number) => (await (await request.post("/api/dashboard/questions", { data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count, mode: "learning", kinds: ["closed_single"], examProfileId: sweep.profileId } })).json()) as { sessionId: string };
  const say = async (bank: string, sessionTaskId: string) => {
    const answer = await request.post("/api/dashboard/tutor", { data: { chatId: null, message: "Omów to", attachment: { kind: "task", sessionTaskId }, attachments: [{ kind: "practice", ref: "x", label: "Seria", bank }] } });
    expect(answer.status()).toBe(200);
    return (await answer.text()).split("\n").filter((line) => line.startsWith("{")).map((line) => (JSON.parse(line) as { v?: string }).v ?? "").join("");
  };
  try {
    await access("allow");
    const { data: theirs } = await db().from("session_tasks").select("id, session_id, training_sessions!inner(user_id, status)").neq("training_sessions.user_id", sweep.id).eq("training_sessions.status", "completed").not("delivered_at", "is", null).limit(1).single();
    const mine = await start(3);
    const { data: rows } = await db().from("session_tasks").select("id, delivered_at").eq("session_id", mine.sessionId).order("position");
    const [reached, unreached] = [rows!.find((row) => row.delivered_at)!, rows!.find((row) => !row.delivered_at)!];
    expect((await request.post(`/api/dashboard/sessions/${mine.sessionId}/finish`)).ok()).toBe(true);
    expect(await say(mine.sessionId, reached.id as string), "their own").toMatch(/Wynik: .*Obok: zadanie/);
    for (const [who, row] of [["another student's", theirs!.id], ["not reached", unreached.id]] as const) {
      const said = await say(mine.sessionId, row as string);
      expect(said, who).toContain("Wynik:");
      expect(said, who).not.toContain("Obok:");
    }
    // A fourth conversation: past Free's three a day, so the day's count starts again.
    await db().from("ai_usage_daily").delete().eq("user_id", sweep.id);
    expect(await say(theirs!.session_id as string, theirs!.id as string), "another student's training").not.toMatch(/Wynik:|Obok:/);
  } finally {
    await access("ask");
    await db().from("training_sessions").delete().eq("user_id", sweep.id);
    await request.dispose();
  }
});

test("a plan and counters changed in the browser give nothing on the server", async ({ page }) => {
  test.setTimeout(120_000);
  await setPlan("free");
  await db().from("ai_usage_daily").delete().eq("user_id", sweep.id);
  const key = `examax:dashboard:v1:${sweep.id}`;
  await page.goto("/dashboard");
  await page.waitForFunction((name) => !!localStorage.getItem(name), key, { timeout: 30_000 });
  await page.goto("/site.webmanifest");
  const before = await state();
  await page.evaluate((name) => {
    const stored = JSON.parse(localStorage.getItem(name)!);
    localStorage.setItem(name, JSON.stringify({ ...stored, plan: "max", planKnown: true, ai: { ...stored.ai, plans: { free: { sessionsDaily: 999, messagesPerSession: 999 }, pro: { sessionsDaily: 999, messagesPerSession: 999 }, max: { sessionsDaily: 999, messagesPerSession: 999 } } }, aiUsage: { day: "", sessions: -999 } }));
  }, key);
  await page.goto("/dashboard/settings/billing");
  await expect.poll(() => page.evaluate((name) => JSON.parse(localStorage.getItem(name)!).plan, key), { timeout: 30_000 }).toBe("free");
  const after = await state();
  expect(after.user_plans).toEqual(before.user_plans);
  // What only Max has stays closed, and the server keeps counting to Free's numbers.
  const headers = { ...ORIGIN };
  const memory = (await (await page.request.post("/api/dashboard/me", { headers, data: { ops: [{ op: "memory.put", item: { id: crypto.randomUUID(), section: "learning", text: "x", source: "user" }, profileId: null }] } })).json()) as { results: Array<{ code: string; message: string }> };
  expect(memory.results[0]).toMatchObject({ code: "EX403", message: "memory_not_in_plan" });
  const client = await sweepClient();
  const taken = [];
  for (let i = 0; i < 4; i++) taken.push((await client.rpc("consume_ai_session")).error?.message ?? "ok");
  expect(taken.slice(0, 3)).toEqual(["ok", "ok", "ok"]);
  expect(taken[3]).not.toBe("ok");
});
