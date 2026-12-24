/*
 * NOTIFY (23 Dec 2026), run by `pnpm notify:mock`: the real sender (lib/notify/db.server.ts, tick.ts, email.server.ts)
 * over a fake database that answers at most 1,000 rows, as the API does, and refuses an over-long list of ids, and a
 * fake Resend. No network, no keys. 1,500 students each get theirs once; a failed send goes in the next run and never
 * twice; the day's and the month's ceilings; e-mails spread fairly over the students and their hours.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- the fake database answers for any table and function */

process.env.RESEND_API_KEY = "fake"; process.env.EMAIL_FROM = "Examax <a@example.org>"; process.env.NOTIFY_SECRET = "fake-secret-for-checks-only";
const DAY_CEILING = 80; process.env.NOTIFY_DAILY_EMAIL_LIMIT = String(DAY_CEILING);
const { tickDeps } = await import("@/lib/notify/db.server");
const { runTick, warsaw } = await import("@/lib/notify/tick");
export let failures = 0;
const check = (ok: boolean, what: string, got: unknown = "") => { console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok ? "" : `  → ${JSON.stringify(got)}`}`); if (!ok) failures += 1; };
type Row = Record<string, any>;
const logs: string[] = [];
console.info = (...a) => void logs.push(a.join(" ")); console.error = (...a) => void logs.push(a.join(" "));

function world(count: number, { hour = (() => "18:00") as (n: number) => string, push = (() => false) as (n: number) => boolean, browsers = 1, notifications = {} as Row, plan = "free" } = {}) {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const t: Record<string, Row[]> = { user_settings: [], user_plans: [], push_subscriptions: [], notifications: [], practice_templates: [], training_sessions: [] };
  for (let n = 0; n < count; n++) {
    t.user_settings.push({ user_id: id(n), notifications, reminders_days: [1, 2, 3, 4, 5, 6, 7], reminders_time: hour(n) });
    t.user_plans.push({ user_id: id(n), plan });
    if (push(n)) for (let b = 0; b < browsers; b++) t.push_subscriptions.push({ user_id: id(n), endpoint: `https://fcm.googleapis.com/${n}/${b}`, p256dh: "k", auth: "a" });
  }
  const w = { t, id, now: new Date(), studied: new Set<string>(), mails: [] as Array<{ user: string; at: Date; key: string | null }>, pushes: [] as string[], mailAnswer: (_n: number): number | string | "timeout" => 200, pushAnswer: (_n: number): "ok" | "busy" => "ok", mailCalls: 0, pushCalls: 0, seq: 0, taken: new Map<string, string>(), address: (u: string): string | null => `${u}@example.org`, lookup: (_u: string): "ok" | "error" | "throws" => "ok", lookups: 0, topics: (): any => ({ data: [], error: null }) };
  const cap = (rows: Row[]) => rows.slice(0, 1000);
  const table = (name: string) => {
    const where: Array<(r: Row) => boolean> = []; let order: string | null = null, limit = Infinity, op: "select" | "update" | "delete" = "select", patch: Row = {}, head = false, long = false;
    const q: any = {
      select: (_c?: string, o?: Row) => ((head = !!o?.head), q), update: (p: Row) => ((op = "update"), (patch = p), q), delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (where.push((r) => r[c] === v), q), gt: (c: string, v: any) => (where.push((r) => r[c] > v), q), lt: (c: string, v: any) => (where.push((r) => r[c] < v), q),
      gte: (c: string, v: any) => (where.push((r) => r[c] != null && r[c] >= v), q), in: (c: string, v: unknown[]) => ((long ||= v.length > 200), where.push((r) => new Set(v).has(r[c])), q),
      order: (c: string) => ((order = c), q), limit: (n: number) => ((limit = n), q),
      then: (ok: any, no: any) => Promise.resolve().then(() => {
        if (long) return { data: null, count: null, error: { code: "414" } };
        let rows = t[name].filter((r) => where.every((f) => f(r)));
        if (order) rows = [...rows].sort((a, b) => (a[order!] < b[order!] ? -1 : 1));
        if (op === "update") rows.forEach((r) => Object.assign(r, patch));
        if (op === "delete") t[name] = t[name].filter((r) => !rows.includes(r));
        return { data: head ? null : cap(rows.slice(0, limit)).map((r) => ({ ...r })), count: rows.length, error: null };
      }).then(ok, no),
    };
    return q;
  };
  const rpcs: Record<string, (a: Row) => any> = {
    claim_notification: (a) => { if (t.notifications.some((r) => r.user_id === a.p_user && r.category === a.p_category && r.slot === a.p_slot)) return null; const row = { id: `n${++w.seq}`, user_id: a.p_user, category: a.p_category, slot: a.p_slot, created_at: w.now.toISOString(), email_at: null, push_at: null, email_waiting: false, push_waiting: false, email_tries: 0, push_tries: 0 }; t.notifications.push(row); return row.id; },
    notify_studied: (a) => cap(a.p_users.filter((u: string) => w.studied.has(u))),
    notify_weeks: (a) => cap(a.p_users.map((u: string) => ({ user_id: u, answered: 10, correct: 7 }))), 
    notify_last_emails: (a) => cap(a.p_users.map((u: string) => ({ user_id: u, last_email: t.notifications.filter((r) => r.user_id === u && r.email_at).map((r) => r.email_at).sort().at(-1) ?? null }))),
  };
  const db: any = { from: table, rpc: async (n: string, a: Row) => (n === "notify_week_topics" ? w.topics() : { data: rpcs[n](a), error: null }), auth: { admin: { getUserById: async (u: string) => {
    w.lookups++; const how = w.lookup(u);
    if (how === "throws") throw new Error("socket");
    return how === "error" ? { data: { user: null }, error: { status: 503, code: "x", message: "busy" } } : { data: { user: { email: w.address(u) } }, error: null };
  } } } };
  const tick = async (iso: string) => {
    w.now = new Date(iso);
    const RealDate = Date;
    // The sent times are the run's own clock.
    globalThis.Date = class extends RealDate { constructor(...a: any[]) { super(...((a.length ? a : [w.now.getTime()]) as [])); } static now() { return w.now.getTime(); } } as DateConstructor;
    globalThis.fetch = (async (url: any, init: any) => {
      if (String(url) !== "https://api.resend.com/emails") throw new Error(`network: ${url}`);
      const body = JSON.parse(init.body), key = new Headers(init.headers).get("Idempotency-Key"), answer = w.mailAnswer(w.mailCalls++);
      if (typeof answer === "number" && answer >= 400) return Response.json({ name: "rate_limit_exceeded" }, { status: answer });
      if (typeof answer === "string" && answer !== "timeout") return Response.json({ name: answer }, { status: 429 });
      if (key && w.taken.has(key) && w.taken.get(key) !== init.body) return Response.json({ name: "invalid_idempotent_request" }, { status: 409 });
      if (!(key && w.taken.has(key))) { if (key) w.taken.set(key, init.body); w.mails.push({ user: body.to[0].split("@")[0], at: w.now, key }); }
      if (answer === "timeout") throw new DOMException("t", "TimeoutError");
      return Response.json({ id: "x" });
    }) as typeof fetch;
    try {
      const deps: any = tickDeps(db, w.now, "http://localhost:3000");
      deps.pushReady = true;
      deps.sendPush = async (rows: Row[]) => { if (w.pushAnswer(w.pushCalls++) === "busy") return { sent: 0, gone: [], retry: true }; w.pushes.push(rows[0].endpoint.split("/")[3]); return { sent: rows.length, gone: [], retry: false }; };
      return await runTick(deps);
    } finally { globalThis.Date = RealDate; }
  };
  /** Every 15 minutes from `from` to `to` (Warsaw hours; winter, UTC+1) on 1 + `day` Dec 2026. */
  const run = async (day: number, from: number, to: number) => { const per: number[] = []; for (let m = from * 60; m < to * 60; m += 15) { const before = w.mails.length; await tick(new Date(Date.UTC(2026, 11, 1 + day, 0, m - 60)).toISOString()); per.push(w.mails.length - before); } return per; };
  return Object.assign(w, { tick, run });
}
const safely = async (what: string, f: () => Promise<void>) => { try { await f(); } catch (e) { check(false, what, String(e)); } };
const dupes = (list: string[]) => list.length - new Set(list).size;
const pushOnly = { reminders: { email: false, push: true } }, mailOnly = { reminders: { email: true, push: false } };

await safely("1,500 students, push", async () => {
  const w = world(1500, { push: () => true, browsers: 2, notifications: pushOnly });
  w.studied = new Set(Array.from({ length: 1400 }, (_, n) => w.id(n)));
  await w.run(0, 18, 19);
  check(w.pushes.length === 100 && dupes(w.pushes) === 0, "1,500 students, 1,400 of whom studied: the other 100 get one push each, nobody else", { sent: w.pushes.length });
  const all = world(1500, { push: () => true, browsers: 2, notifications: pushOnly });
  await all.run(0, 18, 19);
  check(all.pushes.length === 1500 && dupes(all.pushes) === 0, "1,500 students: everyone gets their push once", { sent: all.pushes.length });
});
await safely("retry e-mail", async () => {
  const w = world(20, { notifications: mailOnly }); w.mailAnswer = (n) => (n === 5 ? 429 : 200);
  await w.run(0, 18, 21);
  check(w.mails.length === 20 && dupes(w.mails.map((m) => m.user)) === 0, "one 429: that e-mail goes in the next run, everyone gets exactly one", { mails: w.mails.length });
  const late = world(1, { notifications: mailOnly }); late.mailAnswer = () => 500;
  await late.run(0, 18, 22);
  check(late.mailCalls === 4, "a mail that keeps failing: the first try and three more, then none", { calls: late.mailCalls });
  const gone = world(1, { notifications: mailOnly }); gone.mailAnswer = () => "timeout";
  await gone.run(0, 18, 21);
  check(gone.mails.length === 1 && gone.mailCalls > 1, "delivered but timed out: asked again with the same key, delivered once", { mails: gone.mails.length, calls: gone.mailCalls });
  const end = world(1, { notifications: mailOnly }); end.mailAnswer = (n) => (n === 0 ? 500 : 200);
  await end.run(0, 20.75, 23);
  check(end.mailCalls === 1, "failed in the window's last run: never sent after it", { calls: end.mailCalls });
  const quota = world(10, { notifications: mailOnly }); quota.mailAnswer = () => "daily_quota_exceeded";
  await quota.tick("2026-12-01T17:00:00Z");
  check(quota.mailCalls === 1, "Resend's quota used up: e-mail stops for that run", { calls: quota.mailCalls });
});
await safely("retry push", async () => {
  const w = world(3, { push: () => true, notifications: pushOnly }); w.pushAnswer = (n) => (n === 1 ? "busy" : "ok");
  await w.run(0, 18, 19);
  check(w.pushes.length === 3 && dupes(w.pushes) === 0, "one busy push service: sent in the next run, once each", { pushes: w.pushes.length });
});
await safely("two runs", async () => {
  const w = world(30, { notifications: mailOnly }); w.mailAnswer = (n) => (n < 30 ? 500 : 200);
  await w.tick("2026-12-01T17:00:00Z");
  await Promise.all([w.tick("2026-12-01T17:15:00Z"), w.tick("2026-12-01T17:15:00Z")]);
  check(w.mailCalls === 60 && w.mails.length === 30 && dupes(w.mails.map((m) => m.user)) === 0, "two runs at once retrying the same 30: each sent by one of them", { calls: w.mailCalls, mails: w.mails.length });
});
await safely("spread", async () => {
  const w = world(200, { notifications: mailOnly, hour: (n) => (n % 4 ? "18:00" : "08:00") });
  const days: number[][] = []; for (let d = 0; d < 20; d++) days.push(await w.run(d, 7, 22));
  const perDay = days.map((d) => d.reduce((a, b) => a + b, 0));
  check(perDay.every((n) => n <= DAY_CEILING && n >= 75), "200 students, 80 e-mails a day, twenty days: at most 80, nearly all used", perDay);
  const first = Math.max(...days[0]); check(first <= 20, "no run sends more than a quarter of the day's e-mails", { biggest: first });
  const by = new Map<string, number[]>(); let at = 0;
  perDay.forEach((n, d) => { for (const m of w.mails.slice(at, at + n)) by.set(m.user, [...(by.get(m.user) ?? []), d]); at += n; });
  const longest = Math.max(...Array.from({ length: 200 }, (_, k) => { const got = [-1, ...(by.get(w.id(k)) ?? []), 20]; return Math.max(...got.slice(1).map((d, x) => d - got[x])); }));
  check(longest <= 3, "nobody waits more than 3 days for an e-mail (200 students, 80 a day), so nobody gets a second while another still waits for a first", { longest });
  const mean = (morning: boolean) => { const ks = Array.from({ length: 200 }, (_, k) => k).filter((k) => (k % 4 === 0) === morning); return ks.reduce((sum, k) => sum + (by.get(w.id(k))?.length ?? 0), 0) / ks.length; };
  check(Math.abs(mean(true) - mean(false)) < 0.6, "the hour gives no advantage over twenty days", { morning: mean(true), evening: mean(false) });
  console.log(`       e-mails per student in 20 days: morning ${mean(true).toFixed(2)}, evening ${mean(false).toFixed(2)}; longest wait ${longest} days; a day's runs: ${days[0].filter(Boolean).join(" ")}`);
  check(w.mails.every((m) => { const at = warsaw(m.at).minutes; return (at >= 480 && at < 660) || (at >= 1080 && at < 1260); }), "every e-mail inside its student's three hours");
});
await safely("push beside a full day", async () => {
  const w = world(200, { push: (n) => n < 100, notifications: {} });
  await w.run(0, 18, 21);
  check(w.pushes.length === 100 && dupes(w.pushes) === 0, "a student whose e-mail doesn't fit still gets the push, once", { pushes: w.pushes.length });
  check(w.mails.length === 80, "and pushes don't use up the 80 e-mails", { mails: w.mails.length });
  const claimedForNothing = w.t.notifications.filter((r) => !r.email_at && !r.push_at).length;
  check(claimedForNothing === 0, "no notice is claimed for a student who gets nothing", { claimedForNothing });
});
await safely("few students", async () => {
  const w = world(30, { notifications: mailOnly, hour: (n) => (n ? "18:00" : "20:00") });
  await w.tick("2026-12-01T17:00:00Z");
  check(w.mails.length === 29, "when everyone fits in the day, reminders go at the student's hour, not spread out", { mails: w.mails.length });
});
await safely("weekly", async () => {
  const w = world(1500, { plan: "max", push: () => true, notifications: { reminders: { email: false, push: false }, progress: { email: false, push: true } } });
  await w.run(6, 8, 9); // Monday, 7 Dec
  check(w.pushes.length === 1500 && dupes(w.pushes) === 0, "1,500 on Max: everyone gets Monday's summary once", { pushes: w.pushes.length });
});
const ceiling = async (n: number, f: () => Promise<void>) => { process.env.NOTIFY_DAILY_EMAIL_LIMIT = String(n); try { await f(); } finally { process.env.NOTIFY_DAILY_EMAIL_LIMIT = String(DAY_CEILING); } };
const num = (u: string) => Number(u.slice(-12));
await safely("no address", () => ceiling(10, async () => {
  const w = world(20, { notifications: mailOnly }); w.address = (u) => (num(u) < 10 ? (num(u) % 2 ? null : "a@examax.test") : `${u}@example.org`);
  await w.run(0, 18, 21);
  check(w.mails.length === 10 && dupes(w.mails.map((m) => m.user)) === 0, "ceiling 10, 10 without an address and 10 with one: all 10 real ones get their e-mail", { mails: w.mails.length });
  const m = world(20, { notifications: mailOnly, hour: (n) => (n < 10 ? "18:00" : "08:00") }); m.address = w.address;
  await m.run(0, 7, 22);
  check(m.mails.length === 10, "the same when those without an address are in the evening and the real ones in the morning", { mails: m.mails.length });
  const p = world(20, { push: (n) => n < 10 }); p.address = w.address;
  await p.run(0, 18, 21);
  check(p.pushes.length === 10 && dupes(p.pushes) === 0 && p.mails.length === 10, "without an address but with push: the push still goes, once", { pushes: p.pushes.length, mails: p.mails.length });
}));
await safely("failed lookup", async () => {
  for (const how of ["error", "throws"] as const) {
    const w = world(5, { notifications: mailOnly }); let bad = true; w.lookup = (u) => (bad && num(u) === 2 ? how : "ok");
    await w.tick("2026-12-01T17:00:00Z"); const first = w.mails.length, claimed = w.t.notifications.length; bad = false;
    await w.tick("2026-12-01T17:15:00Z");
    check(first === 4 && claimed === 4 && w.mails.length === 5 && dupes(w.mails.map((m) => m.user)) === 0, `one address lookup fails (${how}): the other 4 go, that student in the next run`, { first, claimed, then: w.mails.length });
  }
  const p = world(1, { push: () => true }); let bad = true; p.lookup = () => (bad ? "error" : "ok");
  await p.tick("2026-12-01T17:00:00Z"); bad = false; await p.run(0, 18.25, 21);
  check(p.pushes.length === 1 && p.mails.length === 1, "a failed lookup beside a push: the push goes now, the e-mail in the next run, once each", { pushes: p.pushes.length, mails: p.mails.length });
  const all = world(300, { notifications: mailOnly }); all.lookup = () => "error";
  await all.tick("2026-12-01T17:00:00Z");
  check(all.lookups <= 80, "every lookup failing: the run ends without asking for all 300", { lookups: all.lookups });
});
await safely("changed content", async () => {
  const w = world(1, { plan: "max", notifications: { reminders: { email: false, push: false }, progress: { email: true, push: false } } });
  let run = 0; w.topics = () => (run++ ? { data: [{ user_id: w.id(0), topics: 3, weakest_topic: "Procenty" }], error: null } : { data: null, error: { code: "57014" } });
  w.mailAnswer = (n) => (n === 0 ? "timeout" : 200);
  await w.run(6, 8, 12);
  const row = w.t.notifications[0];
  check(w.mails.length === 1 && w.mailCalls === 2 && !!row.email_at && !row.email_waiting, "the summary's content changed after a timeout: delivered once, marked sent, not asked a third time", { mails: w.mails.length, calls: w.mailCalls, email_at: row.email_at });
});
await safely("push answers", async () => {
  const { pushToAll } = await import("@/lib/notify/pushSend");
  const to = (n: number) => Array.from({ length: n }, (_, k) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${k}`, p256dh: "k", auth: "a" }));
  const ask = async (...codes: Array<number | null>) => { let k = 0; return pushToAll(to(codes.length), "{}", async () => { const c = codes[k++]; if (c === 201) return; throw Object.assign(new Error("x"), c === null ? {} : { statusCode: c }); }); };
  const got = { busy: (await ask(429)).retry, down: (await ask(503)).retry, silent: (await ask(null)).retry, refused: (await ask(400)).retry, gone: (await ask(410)).retry, oneGotIt: (await ask(201, 503)).retry };
  check(got.busy && got.down && !got.silent && !got.refused && !got.gone && !got.oneGotIt, "push is retried after 429 or 5xx only: not after no answer, a refusal, a dead subscription, or when one device got it", got);
});
await safely("month", async () => {
  process.env.NOTIFY_MONTHLY_EMAIL_LIMIT = "100";
  const w = world(80, { notifications: mailOnly }); await w.run(0, 18, 21); await w.run(1, 18, 21); await w.run(2, 18, 21);
  check(w.mails.length === 100, "the monthly ceiling stops e-mail across days", { mails: w.mails.length });
  await w.run(31, 18, 21);
  check(w.mails.length > 100, "and the next month starts afresh", { mails: w.mails.length });
  delete process.env.NOTIFY_MONTHLY_EMAIL_LIMIT;
});
check(logs.every((l) => !/@|example\.org/.test(l)), "logs carry no address");

// Planned trainings (Zaplanuj): from their time for three hours, once a training and time, not once started that day.
{
  const plan = (w: any, n: number, title: string, planned_at: string, planned_repeat: string | null = null) => w.t.practice_templates.push({ id: `t-${title}`, user_id: w.id(n), title, planned_at, planned_repeat });
  const slots = (w: any) => w.t.notifications.map((r: Row) => r.slot).sort();
  // Wednesday 23 Dec 2026: 17:00 in Warsaw is 16:00 UTC; the general reminder's hour is 18:00.
  const w = world(6);
  plan(w, 0, "Raz", "2026-12-23T16:00:00+00:00");
  plan(w, 1, "Co dzień", "2026-12-01T16:00:00+00:00", "daily");
  plan(w, 2, "Zaczęty", "2026-12-23T16:00:00+00:00");
  plan(w, 3, "Dawny", "2026-12-20T16:00:00+00:00");
  plan(w, 4, "Rano", "2026-12-23T07:00:00+00:00");
  plan(w, 4, "Też o piątej", "2026-12-23T16:00:00+00:00");
  plan(w, 4, "I ten", "2026-12-23T16:00:00+00:00");
  w.t.training_sessions.push({ template_id: "t-Zaczęty", started_at: "2026-12-23T09:00:00.000Z" }, { template_id: "t-Raz", started_at: "2026-12-22T09:00:00.000Z" });
  await w.tick("2026-12-23T15:50:00.000Z");
  check(w.t.notifications.length === 0, "planned: nothing before its time", slots(w));
  await w.tick("2026-12-23T16:05:00.000Z"); await w.tick("2026-12-23T16:20:00.000Z");
  check(slots(w).join() === ["planned:t-Co dzień:2026-12-23T16:00", "planned:t-I ten:2026-12-23T16:00", "planned:t-Raz:2026-12-23T16:00", "planned:t-Też o piątej:2026-12-23T16:00"].sort().join(), "planned: each training due gets one notice, two of one student's too; not one started today, long past or three hours late", slots(w));
  await w.tick("2026-12-23T17:05:00.000Z");
  const general = w.t.notifications.filter((r: Row) => String(r.slot).startsWith("reminders:")).map((r: Row) => r.user_id).sort();
  check(general.join() === [w.id(3), w.id(5)].join(), "planned: the general reminder goes only to those with no training planned today", general);
  await w.tick("2026-12-24T16:05:00.000Z");
  check(slots(w).filter((slot: string) => slot.startsWith("planned:") && slot.includes("2026-12-24")).join() === "planned:t-Co dzień:2026-12-24T16:00", "planned: the next day only the repeating one", slots(w));
  const off = world(1, { notifications: { reminders: { email: false, push: false } } });
  plan(off, 0, "Cicho", "2026-12-23T16:00:00+00:00");
  await off.tick("2026-12-23T16:05:00.000Z");
  check(off.t.notifications.length === 0, "planned: nothing for a student with reminders off");
  const late = world(1);
  plan(late, 0, "Późny", "2026-12-23T22:30:00+00:00");
  await late.tick("2026-12-23T22:40:00.000Z"); await late.tick("2026-12-23T23:10:00.000Z");
  check(late.t.notifications.length === 1, "planned at 23:30: its notice before midnight, none after", slots(late));
  const many = world(1500);
  for (let n = 0; n < 1500; n++) plan(many, n, `m${String(n).padStart(4, "0")}`, "2026-12-23T16:00:00+00:00");
  for (let at = Date.parse("2026-12-23T16:05:00Z"); at < Date.parse("2026-12-23T19:30:00Z"); at += 15 * 60_000) await many.tick(new Date(at).toISOString());
  check(many.t.notifications.length <= 1500 && new Set(many.t.notifications.map((r: Row) => r.slot)).size === many.t.notifications.length && many.mails.length === DAY_CEILING, "planned: 1,500 students over the three hours: the day's e-mail ceiling is used up and kept, no slot twice", [many.t.notifications.length, many.mails.length]);
}
