import { expect, test } from "@playwright/test";
import { dailyEmailCeiling, emailsLeftToday, monthlyEmailCeiling } from "@/lib/notify/limits";
import { deliver, deliverPracticeDone, runTick, warsaw, warsawDayStart, type SettingsRow, type TickDeps } from "@/lib/notify/tick";

/*
 * Brief N2 (8 Dec 2026): the notices' limits and the reminders' days and hour, with a fixed clock and the data and senders
 * faked. Nothing is sent or stored; no browser.
 */

type Sent = { userId: string; category: string; channel: "email" | "push"; at: Date };

/** A fake world: claims, sends and their times, kept in memory. `clock.now` moves between calls. */
function world(rows: SettingsRow[], start: Date, { studied = new Set<string>(), ceiling = 80, alreadySentToday = 0 } = {}) {
  const claimed = new Set<string>();
  /** What each claimed notice still waits to send, with its failed tries. */
  const waiting = new Map<string, { email?: number; push?: number }>();
  const sent: Sent[] = Array.from({ length: alreadySentToday }, (_, index) => ({ userId: `other-${index}`, category: "features", channel: "email" as const, at: start }));
  const emails: Array<{ userId: string; category: string }> = [];
  const pushes: Array<{ userId: string }> = [];
  const deps: TickDeps = {
    now: start,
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
    async email(userId) {
      return `${userId}@test.local`;
    },
    async subscriptions() {
      return [{ endpoint: "https://push.example/live", p256dh: "k".repeat(40), auth: "a".repeat(16) }];
    },
    async dropSubscriptions() {},
    async sendEmail(_to, _notice, category, userId) {
      emails.push({ userId, category });
      return "sent";
    },
    async sendPush(rows) {
      pushes.push({ userId: "?" });
      return { sent: rows.length, gone: [], retry: false };
    },
    emailCeiling: ceiling,
    emailMonthCeiling: 2400,
    async emailsSentSince(since) {
      return sent.filter((row) => row.channel === "email" && row.at >= since).length;
    },
    async sentSince(userId, category, channel, since) {
      return sent.filter((row) => row.userId === userId && row.category === category && row.channel === channel && row.at >= since).length;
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
      return new Map(userIds.map((id) => [id, { answered: 10, correct: 7 }]));
    },
    async prune() {
      return 0;
    },
  };
  return { deps, emails, pushes, at: (iso: string) => (deps.now = new Date(iso)) };
}

const student = (userId: string, overrides: Partial<SettingsRow> = {}): SettingsRow => ({
  userId,
  plan: "free",
  notifications: { reminders: { email: true, push: false } },
  remindersDays: [3], // Wednesday
  remindersTime: "18:00",
  ...overrides,
});

const done = { title: "Ukończono trening: Procenty", detail: "8/10 pkt · 80%" };
const practiceBoth = { notifications: { practice: { email: true, push: true } } };

test.describe("Ukończony trening: per-student limits", () => {
  test("e-mail at most 1 an hour: a second finish 20 min later gets push only", async () => {
    const { deps, emails, pushes, at } = world([], new Date("2026-12-09T10:00:00Z"));
    await deliverPracticeDone(deps, student("a", practiceBoth), "s1", done);
    at("2026-12-09T10:20:00Z");
    await deliverPracticeDone(deps, student("a", practiceBoth), "s2", done);
    expect(emails).toHaveLength(1);
    expect(pushes).toHaveLength(2);
  });

  test("e-mail at most 3 a Warsaw day, even an hour apart", async () => {
    const { deps, emails, at } = world([], new Date("2026-12-09T07:00:00Z"));
    const row = student("a", { notifications: { practice: { email: true } } });
    for (const [index, iso] of ["2026-12-09T07:00:00Z", "2026-12-09T08:30:00Z", "2026-12-09T10:00:00Z", "2026-12-09T12:00:00Z"].entries()) {
      at(iso);
      await deliverPracticeDone(deps, row, `s${index}`, done);
    }
    expect(emails).toHaveLength(3);
    // The next Warsaw day starts afresh (23:30Z = 00:30 in Warsaw, 10 Dec).
    at("2026-12-09T23:30:00Z");
    await deliverPracticeDone(deps, row, "s9", done);
    expect(emails).toHaveLength(4);
  });

  test("push at most 1 every 15 minutes", async () => {
    const { deps, pushes, at } = world([], new Date("2026-12-09T10:00:00Z"));
    const row = student("a", { notifications: { practice: { email: false, push: true } } });
    await deliverPracticeDone(deps, row, "s1", done);
    at("2026-12-09T10:10:00Z");
    await deliverPracticeDone(deps, row, "s2", done);
    at("2026-12-09T10:16:00Z");
    await deliverPracticeDone(deps, row, "s3", done);
    expect(pushes).toHaveLength(2);
  });

  test("over every limit: nothing is claimed (no row, no queue)", async () => {
    const { deps, at } = world([], new Date("2026-12-09T10:00:00Z"));
    const row = student("a", practiceBoth);
    await deliverPracticeDone(deps, row, "s1", done);
    at("2026-12-09T10:05:00Z");
    expect(await deliverPracticeDone(deps, row, "s2", done)).toEqual({ claimed: false, email: false, push: false });
  });
});

test.describe("the day's e-mail ceiling", () => {
  test("80 by default; NOTIFY_DAILY_EMAIL_LIMIT overrides it with a positive whole number only", () => {
    expect(dailyEmailCeiling(undefined)).toBe(80);
    expect(dailyEmailCeiling("60")).toBe(60);
    expect(dailyEmailCeiling("-1")).toBe(80);
    expect(dailyEmailCeiling("abc")).toBe(80);
  });

  test("the month's: 2,400 by default; NOTIFY_MONTHLY_EMAIL_LIMIT overrides it, and it stops e-mail the same way", async () => {
    expect(monthlyEmailCeiling(undefined)).toBe(2400);
    expect(monthlyEmailCeiling("3000")).toBe(3000);
    expect(monthlyEmailCeiling("0")).toBe(2400);
    const { deps, emails, at } = world([student("a")], new Date("2026-12-02T10:00:00Z"), { alreadySentToday: 5 });
    at("2026-12-09T17:05:00Z");
    deps.emailMonthCeiling = 5;
    await runTick(deps);
    expect(emails).toHaveLength(0);
    deps.emailMonthCeiling = 6;
    await runTick(deps);
    expect(emails).toHaveLength(1);
  });

  test("the order it stops in: progress, then practice, then features/announcements, reminders last", () => {
    const leftAt = (sent: number) => ({
      progress: emailsLeftToday("progress", sent, 80),
      practice: emailsLeftToday("practice", sent, 80),
      features: emailsLeftToday("features", sent, 80),
      announcements: emailsLeftToday("announcements", sent, 80),
      reminders: emailsLeftToday("reminders", sent, 80),
    });
    expect(leftAt(56)).toEqual({ progress: 0, practice: 8, features: 16, announcements: 16, reminders: 24 });
    expect(leftAt(64)).toEqual({ progress: 0, practice: 0, features: 8, announcements: 8, reminders: 16 });
    expect(leftAt(72)).toEqual({ progress: 0, practice: 0, features: 0, announcements: 0, reminders: 8 });
    expect(leftAt(80)).toEqual({ progress: 0, practice: 0, features: 0, announcements: 0, reminders: 0 });
  });

  test("a finished training past its share sends push only; push isn't counted", async () => {
    const { deps, emails, pushes } = world([], new Date("2026-12-09T10:00:00Z"), { alreadySentToday: 64 });
    expect(await deliverPracticeDone(deps, student("a", practiceBoth), "s1", done)).toEqual({ claimed: true, email: false, push: true });
    expect(emails).toHaveLength(0);
    expect(pushes).toHaveLength(1);
  });

  test("a reminder still goes at 79 of 80; none at 80", async () => {
    const reminderAt = async (alreadySentToday: number) => {
      const { deps, emails } = world([student("a")], new Date("2026-12-09T17:05:00Z"), { alreadySentToday });
      await runTick(deps);
      return emails.length;
    };
    expect(await reminderAt(79)).toBe(1);
    expect(await reminderAt(80)).toBe(0);
  });

  test("yesterday's e-mails don't count toward today", async () => {
    const { deps, emails } = world([], new Date("2026-12-08T22:30:00Z"), { alreadySentToday: 80 });
    deps.now = new Date("2026-12-09T08:00:00Z");
    await deliver(deps, "a", "features", "features:x", { title: "t", body: "b", href: "/dashboard" }, { email: true, push: false });
    expect(emails).toHaveLength(1);
  });
});

test.describe("Przypomnienia o nauce: the student's days and hour (Europe/Warsaw)", () => {
  const sendsAt = async (iso: string, row = student("a"), options: Parameters<typeof world>[2] = {}) => {
    const { deps, emails } = world([row], new Date(iso), options);
    await runTick(deps);
    return emails.length;
  };

  test("the chosen day, from the hour, for three hours", async () => {
    expect(await sendsAt("2026-12-09T16:55:00Z")).toBe(0); // Wed 17:55
    expect(await sendsAt("2026-12-09T17:00:00Z")).toBe(1); // Wed 18:00
    expect(await sendsAt("2026-12-09T19:55:00Z")).toBe(1); // Wed 20:55
    expect(await sendsAt("2026-12-09T20:00:00Z")).toBe(0); // Wed 21:00, the window is over
  });

  test("not on another day", async () => {
    expect(await sendsAt("2026-12-10T17:05:00Z")).toBe(0); // Thursday
  });

  test("once a day: a second tick sends nothing", async () => {
    const { deps, emails, at } = world([student("a")], new Date("2026-12-09T17:05:00Z"));
    await runTick(deps);
    at("2026-12-09T17:20:00Z");
    await runTick(deps);
    expect(emails).toHaveLength(1);
  });

  test("already answered a task today: none", async () => {
    expect(await sendsAt("2026-12-09T17:05:00Z", student("a"), { studied: new Set(["a"]) })).toBe(0);
  });

  test("across the spring clock change (28 Mar 2027): 18:00 is 17:00 UTC before, 16:00 UTC after", async () => {
    const friday = student("a", { remindersDays: [5, 1] });
    expect(await sendsAt("2027-03-26T16:55:00Z", friday)).toBe(0); // Fri 17:55 CET
    expect(await sendsAt("2027-03-26T17:05:00Z", friday)).toBe(1); // Fri 18:05 CET
    expect(await sendsAt("2027-03-29T15:55:00Z", friday)).toBe(0); // Mon 17:55 CEST
    expect(await sendsAt("2027-03-29T16:05:00Z", friday)).toBe(1); // Mon 18:05 CEST
  });

  test("across the autumn clock change (31 Oct 2027): 18:00 is 16:00 UTC before, 17:00 UTC after", async () => {
    const days = student("a", { remindersDays: [5, 1] });
    expect(await sendsAt("2027-10-29T16:05:00Z", days)).toBe(1); // Fri 18:05 CEST
    expect(await sendsAt("2027-11-01T16:05:00Z", days)).toBe(0); // Mon 17:05 CET
    expect(await sendsAt("2027-11-01T17:05:00Z", days)).toBe(1); // Mon 18:05 CET
  });

  test("the Warsaw day starts at local midnight, on the clock-change days too", () => {
    for (const iso of ["2027-03-28T08:00:00Z", "2027-10-31T09:00:00Z", "2026-12-09T12:00:00Z"]) {
      const start = warsawDayStart(new Date(iso));
      expect(warsaw(start).minutes, iso).toBe(0);
      expect(warsaw(start).day, iso).toBe(warsaw(new Date(iso)).day);
    }
  });
});
