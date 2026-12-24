/*
 * `pnpm notify:mock` — the notifications' rules with fakes in place of the database, Resend and the push services
 * (round E3). No network, no keys. Checks: a tick sends a due reminder once and not twice; not before the hour, not on
 * another day, not after a task answered today; only on the channels turned on; the weekly summary on Monday morning for
 * Max only; a dead push subscription (410) is dropped; a finished training's notice is sent once per session; the push
 * payload carries no name or address.
 */

const { runTick, deliverPracticeDone, channelsOf, warsaw, isoWeek, weekNotice } = await import("@/lib/notify/tick");
const { pushPayload } = await import("@/lib/notify/push.server");
type TickDeps = import("@/lib/notify/tick").TickDeps;
type SettingsRow = import("@/lib/notify/tick").SettingsRow;

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}`);
  if (!ok) failures += 1;
};

function world(rows: SettingsRow[], now: Date, studied = new Set<string>()) {
  const claimed = new Set<string>();
  /** What each claimed notice still waits to send, with its failed tries. */
  const waiting = new Map<string, { email?: number; push?: number }>();
  const emails: Array<{ to: string; title: string }> = [];
  const pushes: Array<{ endpoints: string[]; payload: string }> = [];
  const dropped: string[] = [];
  const subscriptions = new Map<string, Array<{ endpoint: string; p256dh: string; auth: string }>>();
  const sent: Array<{ userId: string; category: string; channel: "email" | "push"; at: Date }> = [];
  const deps: TickDeps = {
    now,
    origin: "http://localhost:3000",
    mailReady: true,
    pushReady: true,
    async claim(userId, category, slot) {
      const key = `${userId}|${category}|${slot}`;
      if (claimed.has(key)) return null;
      claimed.add(key);
      return key;
    },
    async markSent(id, channel) {
      const [userId, category] = id.split("|");
      sent.push({ userId, category, channel, at: deps.now });
    },
    emailCeiling: 80,
    emailMonthCeiling: 2400,
    async emailsSentSince(since) {
      return sent.filter((row) => row.channel === "email" && row.at >= since).length;
    },
    async sentSince(userId, category, channel, since) {
      return sent.filter((row) => row.userId === userId && row.category === category && row.channel === channel && row.at >= since).length;
    },
    async email(userId) {
      return `${userId}@test.local`;
    },
    async subscriptions(userId) {
      return subscriptions.get(userId) ?? [];
    },
    async dropSubscriptions(endpoints) {
      dropped.push(...endpoints);
    },
    async sendEmail(to, notice) {
      emails.push({ to, title: notice.title });
      return "sent";
    },
    async sendPush(rows, notice) {
      const gone = rows.filter((row) => row.endpoint.includes("gone")).map((row) => row.endpoint);
      pushes.push({ endpoints: rows.map((row) => row.endpoint), payload: pushPayload(notice) });
      return { sent: rows.length - gone.length, gone, retry: false };
    },
    async planned() {
      return [];
    },
    async claimedPlanned() {
      return new Map();
    },
    async started() {
      return new Set();
    },
    async settings() {
      return rows;
    },
    async claimed(userIds, slot) {
      const held = [...claimed].filter((key) => userIds.includes(key.split("|")[0]) && key.endsWith(`|${slot}`));
      return new Map(held.map((id) => [id.split("|")[0], { id, waiting: { email: waiting.get(id)?.email !== undefined, push: waiting.get(id)?.push !== undefined }, tries: { email: waiting.get(id)?.email ?? 0, push: waiting.get(id)?.push ?? 0 } }]));
    },
    async wait(id, channel, tries) {
      waiting.set(id, { ...waiting.get(id), [channel]: tries });
    },
    async take(id, channel) {
      const { [channel]: held, ...rest } = waiting.get(id) ?? {};
      waiting.set(id, rest);
      return held !== undefined;
    },
    async lastEmails(userIds) {
      return new Map(sent.filter((row) => row.channel === "email" && userIds.includes(row.userId)).map((row) => [row.userId, row.at.getTime()]));
    },
    async studied(userIds) {
      return new Set(userIds.filter((id) => studied.has(id)));
    },
    async weeks(userIds) {
      return new Map(userIds.map((id) => [id, { answered: 42, correct: 30 }]));
    },
    async prune() {
      return 0;
    },
  };
  return { deps, emails, pushes, dropped, subscriptions };
}

const row = (userId: string, overrides: Partial<SettingsRow> = {}): SettingsRow => ({
  userId,
  plan: "free",
  notifications: { reminders: { email: true, push: false } },
  remindersDays: [1, 2, 3, 4, 5],
  remindersTime: "18:00",
  ...overrides,
});

// Wednesday 2 Dec 2026, 18:05 in Warsaw (17:05 UTC).
const wednesdayEvening = new Date("2026-12-02T17:05:00Z");
check(warsaw(wednesdayEvening).weekday === 3 && warsaw(wednesdayEvening).day === "2026-12-02", "Warsaw's day and weekday (2 Dec 2026 is a Wednesday)");
check(isoWeek("2026-11-30") === "2026-W49" && isoWeek("2027-01-01") === "2026-W53", "ISO weeks (30 Nov 2026 = W49, 1 Jan 2027 = 2026-W53)");

// 0. The defaults of a new account (brief N1): what a missing key means; a saved choice always wins.
{
  const fresh = row("n", { notifications: {} });
  const channels = (category: Parameters<typeof channelsOf>[1]) => channelsOf(fresh, category);
  check(
    JSON.stringify(["practice", "progress", "reminders", "features", "announcements"].map((category) => channels(category as Parameters<typeof channelsOf>[1]))) ===
      JSON.stringify([{ email: false, push: true }, { email: false, push: false }, { email: true, push: true }, { email: false, push: false }, { email: false, push: false }]),
    "a new account: practice push, reminders e-mail + push; progress and news off",
  );
  check(channelsOf(row("s", { notifications: { reminders: { email: false } } }), "reminders").email === false && channelsOf(row("s", { notifications: { reminders: { email: false } } }), "reminders").push === true, "a saved choice wins; the missing channel follows the default");
}
// 1. A due reminder, once.
{
  const { deps, emails } = world([row("a")], wednesdayEvening);
  const first = await runTick(deps);
  const second = await runTick(deps);
  check(first.reminders === 1 && emails.length === 1, "a due reminder is sent");
  check(second.reminders === 0 && emails.length === 1, "a second tick sends nothing twice");
}
// 2. Not before the hour, not three hours after, not on another day, not after a task today.
{
  const early = world([row("a")], new Date("2026-12-02T16:55:00Z"));
  await runTick(early.deps);
  const late = world([row("a")], new Date("2026-12-02T20:10:00Z"));
  await runTick(late.deps);
  const sunday = world([row("a")], new Date("2026-12-06T17:05:00Z"));
  await runTick(sunday.deps);
  const studied = world([row("a")], wednesdayEvening, new Set(["a"]));
  await runTick(studied.deps);
  check(early.emails.length === 0, "not before the student's hour (17:55 < 18:00)");
  check(late.emails.length === 0, "not three hours after it");
  check(sunday.emails.length === 0, "not on a day the student didn't pick");
  check(studied.emails.length === 0, "not when a task was already answered today");
}
// 3. Channels: only what is on; push to every browser, a dead one dropped; nothing for a student with all off.
{
  const { deps, emails, pushes, dropped, subscriptions } = world([row("p", { notifications: { reminders: { email: false, push: true } } }), row("off", { notifications: { reminders: { email: false, push: false } } })], wednesdayEvening);
  subscriptions.set("p", [{ endpoint: "https://push.example/live", p256dh: "k".repeat(40), auth: "a".repeat(16) }, { endpoint: "https://push.example/gone", p256dh: "k".repeat(40), auth: "a".repeat(16) }]);
  await runTick(deps);
  check(emails.length === 0 && pushes.length === 1 && pushes[0].endpoints.length === 2, "push only, to both of the student's browsers; no e-mail");
  check(dropped.join() === "https://push.example/gone", "a subscription the push service no longer knows (410) is dropped");
  const payload = JSON.parse(pushes[0].payload) as Record<string, unknown>;
  check(Object.keys(payload).sort().join() === "body,title,url" && !/@|test\.local/.test(pushes[0].payload), "the push carries a title, a line and a URL only: no name, no address");
}
// 4. The weekly summary: Monday morning, Max only, once a week.
{
  const monday = new Date("2026-12-07T08:30:00Z"); // 09:30 Warsaw
  const rows = [row("max", { plan: "max", notifications: { progress: { email: true } } }), row("pro", { plan: "pro", notifications: { progress: { email: true } } })];
  const { deps, emails } = world(rows, monday);
  const first = await runTick(deps);
  await runTick(deps);
  check(first.progress === 1 && emails.length === 1 && emails[0].to === "max@test.local", "Monday morning: Max gets the week, Pro doesn't, and only once");
  check(weekNotice({ answered: 42, correct: 30 }).body === "W zeszłym tygodniu: 42 zadania, 71% poprawnych.", "the week's line from the server's numbers (42 zadania, 71%)");
  const tuesday = world(rows, new Date("2026-12-08T08:30:00Z"));
  await runTick(tuesday.deps);
  check(tuesday.emails.length === 0, "not on Tuesday");
}
// 5. A finished training, once per session, only when turned on.
{
  const { deps, emails } = world([], wednesdayEvening);
  const on = row("t", { notifications: { practice: { email: true } } });
  await deliverPracticeDone(deps, on, "s1", { title: "Ukończono trening: Procenty", detail: "8/10 pkt · 80%" });
  await deliverPracticeDone(deps, on, "s1", { title: "Ukończono trening: Procenty", detail: "8/10 pkt · 80%" });
  await deliverPracticeDone(deps, row("u", { notifications: {} }), "s2", { title: "x", detail: null });
  check(emails.length === 1 && emails[0].title === "Ukończono trening: Procenty", "a finished training's notice once per session, and none when it is off");
}

// 6. The e-mails as students get them (brief N3). NOTIFY_PREVIEW=<dir> writes each one's HTML and plain text there.
{
  process.env.NOTIFY_SECRET ||= "preview-only-secret-not-used-to-send";
  const { noticeMail } = await import("@/lib/notify/email.server");
  const { REMINDER } = await import("@/lib/notify/tick");
  const practice = { title: "Ukończono trening: Procenty", detail: "8/10 pkt · 80%" };
  const { deps: previewDeps } = world([], wednesdayEvening);
  const practiceNotice = await (async () => {
    let captured: Parameters<TickDeps["claim"]>[3] | null = null;
    await deliverPracticeDone({ ...previewDeps, claim: async (_u, _c, _s, notice) => ((captured = notice), null) }, row("p", { notifications: { practice: { email: true } } }), "preview", practice);
    return captured!;
  })();
  const mails = {
    practice: noticeMail(practiceNotice, "practice", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
    reminders: noticeMail(REMINDER, "reminders", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
    progress: noticeMail(weekNotice({ answered: 42, correct: 30, topics: 6, weakestTopic: "Kąt środkowy i wpisany" }), "progress", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
    "progress-empty": noticeMail(weekNotice({ answered: 0, correct: 0 }), "progress", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
    features: noticeMail({ title: "Nowe arkusze CKE", body: "Dodaliśmy arkusze z matury 2026.", href: "/dashboard/simulations" }, "features", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
    announcements: noticeMail({ title: "Przerwa techniczna w niedzielę", body: "W niedzielę od 6:00 do 7:00 Examax może działać wolniej.", href: "/dashboard" }, "announcements", "00000000-0000-4000-8000-000000000001", "https://examax.app"),
  };
  check(mails.practice.subject === "Dobra robota — trening ukończony." && mails.practice.html.includes("Zobacz wynik"), "the practice e-mail: one line, the button Zobacz wynik");
  check(Object.values(mails).every((mail) => mail.text.includes("Wypisz się:") && !/<[a-z]/i.test(mail.text)), "every e-mail has a plain-text part with the unsubscribe link and no HTML");
  check(mails.progress.text.includes("Tematy: 6") && mails.progress.text.includes("„Kąt środkowy i wpisany”"), "the weekly summary: the numbers, the topics, one next step");
  // A week with answers but no topic answered twice: no weakest topic, so the next step is the general one (PR2).
  const noTopic = weekNotice({ answered: 5, correct: 4, topics: 3, weakestTopic: null });
  check(noTopic.email?.line === "Na ten tydzień: utrzymaj rytm krótkich treningów.", "the weekly summary without a weakest topic: the general next step, no topic named");
  if (process.env.NOTIFY_PREVIEW) {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(process.env.NOTIFY_PREVIEW, { recursive: true });
    for (const [name, mail] of Object.entries(mails)) {
      writeFileSync(`${process.env.NOTIFY_PREVIEW}/${name}.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${mail.subject}</title><body style="margin:0">${mail.html}</body>`);
      writeFileSync(`${process.env.NOTIFY_PREVIEW}/${name}.txt`, `Temat: ${mail.subject}\n\n${mail.text}\n`);
    }
    console.log(`Previews written to ${process.env.NOTIFY_PREVIEW}`);
  }
}

// 7. The real sender over a fake database and a fake Resend: many students, retries, the ceilings and the spreading.
failures += (await import("@/scripts/notify/mock-sending")).failures;

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
