import { createHash } from "node:crypto";
import { NOTIFY_DEFAULTS, type Notice, type NotifyCategory } from "@/lib/notify/categories";
import { NOTIFY_LIMITS, emailsLeftToday } from "@/lib/notify/limits";
import { plannedTime, warsawDay, type PlannedRepeat } from "@/lib/planned";

/*
 * What Examax sends and when (round E3; docs/database/SCHEMA.md §4d), with the data and the senders passed in, so the
 * same code runs from the tick route, after a finished training, from `pnpm notify:announce`, and in `pnpm notify:mock`
 * with fakes.
 *
 * Every notice is claimed first (one row per user, category and slot; a second claim gets nothing) and only then sent,
 * on the channels the student turned on (user_settings.notifications; a missing key follows NOTIFY_DEFAULTS), within
 * the limits of lib/notify/limits.ts (brief N2). A push the push service no longer knows (404/410) is dropped. Logs carry
 * ids and counts only.
 *
 * Reminders and weekly summaries (NOTIFY, 23 Dec 2026): when the e-mails left don't reach everyone, who waited longest
 * goes first and they are spread over the runs still to come; a send that failed for a moment is tried again, at most
 * three times. Both only inside the notice's own hours.
 *
 *   Przypomnienia o nauce  on the student's days, from their hour (Europe/Warsaw) for three hours, once a day, and not
 *                          when they already answered a task that day
 *   Zaplanowany trening    a training the student planned (Zaplanuj), from its time for three hours that day, once per
 *                          training and time; not once it was started that day. Under Przypomnienia, whose own notice
 *                          stays away on a day with one
 *   Postępy                Monday 08:00–12:00 Warsaw, once a week, Max only, from the server's own numbers
 *   Ukończony trening      after a finish (deliverPracticeDone), once per session
 *   Nowe funkcje, Ogłoszenia  `pnpm notify:announce`, once per announcement id
 */

export type Channels = { email: boolean; push: boolean };
export type SettingsRow = { userId: string; plan: "free" | "pro" | "max"; notifications: Record<string, Partial<Channels> | undefined>; remindersDays: number[]; remindersTime: string };
export type WeekNumbers = { answered: number; correct: number; topics?: number; weakestTopic?: string | null };
export type PushRow = { endpoint: string; p256dh: string; auth: string };

/** How an e-mail's send ended (lib/notify/email.server.ts sendNoticeEmail). */
export type EmailOutcome = "sent" | "retry" | "quota" | "refused";
type Channel = "email" | "push";
/** A planned training (practice_templates.planned_at and planned_repeat). */
export type PlannedRow = { id: string; userId: string; title: string; at: string; repeat: PlannedRepeat | null };

/** A slot already claimed: its notice, and what it still waits to send. */
export type Claimed = { id: string; waiting: Channels; tries: Record<Channel, number> };

export type NotifyDeps = {
  now: Date;
  /** Where the app is, for the links in e-mails ("http://localhost:3000"). */
  origin: string;
  mailReady: boolean;
  pushReady: boolean;
  /** Loads these students' push subscriptions in one go, so `subscriptions` doesn't query each. */
  preload?(userIds: string[]): Promise<void>;
  claim(userId: string, category: NotifyCategory, slot: string, notice: Notice): Promise<string | null>;
  markSent(id: string, channel: "email" | "push"): Promise<void>;
  /** Their address; null when there is none to send to, undefined when it couldn't be read just now. */
  email(userId: string): Promise<string | null | undefined>;
  subscriptions(userId: string): Promise<PushRow[]>;
  dropSubscriptions(endpoints: string[]): Promise<void>;
  sendEmail(to: string, notice: Notice, category: NotifyCategory, userId: string, noticeId: string): Promise<EmailOutcome>;
  sendPush(rows: PushRow[], notice: Notice): Promise<{ sent: number; gone: string[]; retry: boolean }>;
  /** The day's ceiling on notice e-mails (dailyEmailCeiling(): NOTIFY_DAILY_EMAIL_LIMIT, else 80). */
  emailCeiling: number;
  /** The month's (monthlyEmailCeiling(): NOTIFY_MONTHLY_EMAIL_LIMIT, else 2,400). */
  emailMonthCeiling: number;
  /** Notice e-mails sent since `since`, all students and categories. */
  emailsSentSince(since: Date): Promise<number>;
  /** One student's notices of a category sent on a channel since `since`. */
  sentSince(userId: string, category: NotifyCategory, channel: "email" | "push", since: Date): Promise<number>;
};

export type TickDeps = NotifyDeps & {
  settings(): Promise<SettingsRow[]>;
  /** This slot's notices among these students, by student. */
  claimed(userIds: string[], slot: string): Promise<Map<string, Claimed>>;
  /** Every training planned for a time before `until`; one whose only time has passed may come too. */
  planned(until: Date): Promise<PlannedRow[]>;
  /** The planned trainings' notices among these students since `since`, by slot. */
  claimedPlanned(userIds: string[], since: Date): Promise<Map<string, Claimed>>;
  /** Which of these trainings were started since `since`. */
  started(templateIds: string[], since: Date): Promise<Set<string>>;
  /** Leaves a claimed notice's channel for a later run, after `tries` failed sends. */
  wait(id: string, channel: Channel, tries: number): Promise<void>;
  /** Takes a waiting channel to send it now; false when another run has it. */
  take(id: string, channel: Channel): Promise<boolean>;
  /** When each of these students last got a notice e-mail (ms); left out when never. */
  lastEmails(userIds: string[]): Promise<Map<string, number>>;
  /** Which of these students answered a task since `since`. */
  studied(userIds: string[], since: Date): Promise<Set<string>>;
  /** Each student's seven days from `since`. */
  weeks(userIds: string[], since: Date): Promise<Map<string, WeekNumbers>>;
  prune(before: Date): Promise<number>;
};

export type DeliverResult = { claimed: boolean; email: boolean; push: boolean };

/** The student's channels for a category: on only where the setting says true; a channel never set keeps the default. */
export function channelsOf(row: Pick<SettingsRow, "notifications">, category: NotifyCategory): Channels {
  const value = { ...NOTIFY_DEFAULTS[category], ...row.notifications[category] };
  return { email: value.email === true, push: value.push === true };
}

/** How many e-mails the day and the month still leave this category (NOTIFY_LIMITS.stopAt). */
export async function emailsLeft(deps: NotifyDeps, category: NotifyCategory) {
  const [today, month] = await Promise.all([deps.emailsSentSince(warsawDayStart(deps.now)), deps.emailsSentSince(warsawMonthStart(deps.now))]);
  return Math.min(emailsLeftToday(category, today, deps.emailCeiling), emailsLeftToday(category, month, deps.emailMonthCeiling));
}

/** The per-student limits of a finished training's notice: e-mail 1 an hour and 3 a Warsaw day, push 1 every 15 min. */
async function practiceAllows(deps: NotifyDeps, userId: string, channel: "email" | "push") {
  const now = deps.now.getTime();
  const { emailPerHour, emailPerWarsawDay, pushEveryMinutes } = NOTIFY_LIMITS.practice;
  if (channel === "push") return (await deps.sentSince(userId, "practice", "push", new Date(now - pushEveryMinutes * 60_000))) === 0;
  if ((await deps.sentSince(userId, "practice", "email", new Date(now - 3_600_000))) >= emailPerHour) return false;
  return (await deps.sentSince(userId, "practice", "email", warsawDayStart(deps.now))) < emailPerWarsawDay;
}

/**
 * Claims the slot, then sends on each channel that is on, ready and within its limits. Nothing is claimed when no
 * channel would send; a channel over its limit is skipped and logged (ids only).
 */
export async function deliver(deps: NotifyDeps, userId: string, category: NotifyCategory, slot: string, notice: Notice, channels: Channels): Promise<DeliverResult> {
  let email = channels.email && deps.mailReady;
  let push = channels.push && deps.pushReady;
  const skipped: string[] = [];
  if (email && category === "practice" && !(await practiceAllows(deps, userId, "email"))) {
    email = false;
    skipped.push("email:student");
  }
  if (email && (await emailsLeft(deps, category)) <= 0) {
    email = false;
    skipped.push("email:ceiling");
  }
  if (push && category === "practice" && !(await practiceAllows(deps, userId, "push"))) {
    push = false;
    skipped.push("push:student");
  }
  if (skipped.length) console.info(`[notify] ${category} user=${userId.slice(0, 8)} skipped=${skipped.join(",")}`);
  if (!email && !push) return { claimed: false, email: false, push: false };
  const id = await deps.claim(userId, category, slot, notice);
  if (!id) return { claimed: false, email: false, push: false };
  const result: DeliverResult = { claimed: true, email: false, push: false };
  if (email) {
    const to = await deps.email(userId);
    if (to && (await deps.sendEmail(to, notice, category, userId, id)) === "sent") {
      result.email = true;
      await deps.markSent(id, "email");
    }
  }
  if (push) {
    const rows = await deps.subscriptions(userId);
    if (rows.length) {
      const { sent, gone } = await deps.sendPush(rows, notice);
      if (gone.length) await deps.dropSubscriptions(gone);
      if (sent) {
        result.push = true;
        await deps.markSent(id, "push");
      }
    }
  }
  console.info(`[notify] ${category} user=${userId.slice(0, 8)} email=${result.email} push=${result.push}`);
  return result;
}

/* ── Europe/Warsaw time ─────────────────────────────────────────────────── */

const PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** The Warsaw calendar day (YYYY-MM-DD), ISO weekday (1 = Monday) and minutes since midnight at `at`. */
export function warsaw(at: Date) {
  const parts = Object.fromEntries(PARTS.formatToParts(at).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: WEEKDAY[parts.weekday], minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Midnight at the start of the Warsaw day holding `at`, as an instant; right on the days the clocks change too. */
export function warsawDayStart(at: Date) {
  const { day, minutes } = warsaw(at);
  const start = new Date(at.getTime() - minutes * 60_000);
  start.setUTCSeconds(0, 0);
  // Across a clock change the wall-clock minutes are an hour off the elapsed ones: land on that day's 00:00 exactly.
  const landed = warsaw(start);
  return new Date(start.getTime() + (landed.day === day ? -landed.minutes : 24 * 60 - landed.minutes) * 60_000);
}

/** Midnight at the start of the first day of the Warsaw month holding `at`. */
export function warsawMonthStart(at: Date) {
  const midday = warsawDayStart(at).getTime() + 12 * 3_600_000;
  return warsawDayStart(new Date(midday - (Number(warsaw(at).day.slice(8)) - 1) * 86_400_000));
}

/** The ISO week of a Warsaw day, "2026-W49". */
export function isoWeek(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((date.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

/* ── The notices ────────────────────────────────────────────────────────── */

export const REMINDER: Notice = {
  title: "Czas na naukę",
  body: "Krótki trening czeka na Ciebie w Examaksie.",
  href: "/dashboard",
  email: { heading: "Czas na naukę", line: "Krótki trening czeka na Ciebie w Examaksie.", button: "Zacznij trening" },
};

export const plannedNotice = (title: string): Notice => ({
  title: "Czas na trening",
  body: `Zaplanowany trening: ${title}.`,
  href: "/dashboard/training/scheduled",
  email: { heading: "Czas na trening", line: `Zaplanowany trening: ${title}.`, button: "Zacznij trening" },
});

const plural = (count: number, one: string, few: string, many: string) =>
  count === 1 ? one : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? few : many;

export function weekNotice({ answered, correct, topics = 0, weakestTopic = null }: WeekNumbers): Notice {
  const title = "Twój tydzień w Examaksie";
  if (!answered) {
    const body = "W zeszłym tygodniu nie było treningu. Zacznij od krótkiego zestawu.";
    return { title, body, href: "/dashboard", email: { heading: title, line: body, button: "Zacznij trening" } };
  }
  const share = Math.round((correct / answered) * 100);
  const body = `W zeszłym tygodniu: ${answered} ${plural(answered, "zadanie", "zadania", "zadań")}, ${share}% poprawnych.`;
  const next = weakestTopic ? `Na ten tydzień: powtórz temat „${weakestTopic}”.` : "Na ten tydzień: utrzymaj rytm krótkich treningów.";
  const rows: Array<[string, string]> = [
    ["Zadania", String(answered)],
    ["Poprawne", `${share}%`],
  ];
  if (topics) rows.push(["Tematy", String(topics)]);
  return { title, body, href: "/dashboard/roadmap", email: { heading: title, line: next, button: "Przejdź do roadmapy", rows } };
}

/* ── The tick ───────────────────────────────────────────────────────────── */

/** The Schedule's step (vercel.json): how many runs are still to come. */
const RUN_MINUTES = 15;
/** Address lookups at a time (one request each). */
const LOOKUPS_AT_ONCE = 10;

/** One student a notice is for today: their channels, and their hours in Warsaw minutes since midnight. */
type Person = { userId: string; channels: Channels; start: number; end: number };

/**
 * Whose e-mail goes in this run. When everyone still open today fits in what is left, whoever is due. When not, the
 * places go to who waited longest since their last notice e-mail, counted over the whole day's students, so a morning
 * hour never wins over an evening one. Those with a place are spread over their own hours: this run sends as many as it
 * must for the rest still to fit before their hours end. Worked out again on every run from what is really left.
 */
async function emailTurns(deps: TickDeps, waiting: Person[], left: number, minutes: number) {
  const due = (person: Person) => person.start <= minutes;
  const addresses = new Map<string, string | null | undefined>();
  let open = waiting;
  let order: Map<string, string> | null = null;
  // A student without a usable address holds no place: the next one gets it, so this asks again until every place is real.
  for (;;) {
    const fits = open.length <= left;
    if (!fits && !order) {
      const last = await deps.lastEmails(open.map((person) => person.userId));
      // By the day; among those who waited equally long the order is drawn anew each day, so no hour always wins.
      const today = warsaw(deps.now).day;
      order = new Map(open.map(({ userId }) => [userId, `${last.has(userId) ? warsaw(new Date(last.get(userId)!)).day : "0000-00-00"}|${createHash("sha256").update(`${today}|${userId}`).digest("hex")}`]));
    }
    const placed = fits ? open.filter(due) : [...open].sort((a, b) => (order!.get(a.userId)! < order!.get(b.userId)! ? -1 : 1)).slice(0, left);
    const unknown = placed.filter((person) => !addresses.has(person.userId));
    for (let at = 0; at < unknown.length; at += LOOKUPS_AT_ONCE)
      await Promise.all(unknown.slice(at, at + LOOKUPS_AT_ONCE).map(async ({ userId }) => addresses.set(userId, await deps.email(userId))));
    if (placed.some((person) => addresses.get(person.userId) === null)) {
      open = open.filter((person) => addresses.get(person.userId) !== null);
      continue;
    }
    if (fits) return { turns: placed, addresses, open };
    const now = placed.filter(due).sort((a, b) => a.end - b.end);
    // The first k end by k's own hour, so k of them need at least k / (runs until then) in each run.
    const share = Math.max(0, ...now.map((person, index) => Math.ceil((index + 1) / Math.max(1, Math.ceil((person.end - minutes) / RUN_MINUTES)))));
    return { turns: now.slice(0, share), addresses, open };
  }
}

/** Sends one notice to today's `people`: pushes at once, e-mails in their turn, and what waits from an earlier run. Returns how many it was new for. */
async function sendDue(deps: TickDeps, category: NotifyCategory, slotFor: (userId: string) => string, people: Person[], minutes: number, noticeFor: (userId: string) => Notice, claimed: (userIds: string[]) => Promise<Map<string, Claimed>> = (userIds) => deps.claimed(userIds, slotFor(""))) {
  if (!people.some((person) => person.start <= minutes)) return 0;
  const held = await claimed(people.map((person) => person.userId));
  const waiting = people.filter(({ userId, channels }) => channels.email && deps.mailReady && (held.get(userId)?.waiting.email ?? true));
  const left = waiting.length ? await emailsLeft(deps, category) : 0;
  const { turns, addresses, open } = waiting.length && left > 0 ? await emailTurns(deps, waiting, left, minutes) : { turns: [], addresses: new Map<string, string | null | undefined>(), open: waiting };
  const turn = new Set(turns.map((person) => person.userId));
  const due = people.filter(({ userId, start }) => start <= minutes && (turn.has(userId) || !held.has(userId) || held.get(userId)!.waiting.push));
  await deps.preload?.(due.filter((person) => person.channels.push && deps.pushReady).map((person) => person.userId));

  const again = (tries: number) => tries <= NOTIFY_LIMITS.retries;
  let fresh = 0;
  let mails = 0;
  let stopped = open.some((person) => person.start <= minutes) && left <= 0;
  for (const { userId, channels } of [...turns, ...due.filter((person) => !turn.has(person.userId))]) {
    const before = held.get(userId);
    // Not readable just now (undefined): no e-mail in this run, still due in the next one.
    const to = turn.has(userId) && !stopped ? addresses.get(userId) : undefined;
    const rows = channels.push && deps.pushReady && (before?.waiting.push ?? true) ? await deps.subscriptions(userId) : [];
    let email = !!to;
    let push = rows.length > 0;
    // Nothing to send now: nothing is claimed, so a later run still can.
    if (!email && !push) continue;
    const notice = noticeFor(userId);
    const id = before?.id ?? (await deps.claim(userId, category, slotFor(userId), notice));
    if (!id) continue;
    if (before) {
      email &&= await deps.take(id, "email");
      push &&= await deps.take(id, "push");
    } else {
      fresh += 1;
      if (!email && channels.email && deps.mailReady && addresses.get(userId) !== null) await deps.wait(id, "email", 0);
    }
    if (email) {
      const outcome = await deps.sendEmail(to!, notice, category, userId, id);
      const tries = (before?.tries.email ?? 0) + (outcome === "retry" ? 1 : 0);
      if (outcome === "sent") {
        mails += 1;
        await deps.markSent(id, "email");
      } else if (outcome === "quota") stopped = true;
      if (outcome === "quota" || (outcome === "retry" && again(tries))) await deps.wait(id, "email", tries);
    }
    if (push) {
      const { sent, gone, retry } = await deps.sendPush(rows, notice);
      const tries = (before?.tries.push ?? 0) + 1;
      if (gone.length) await deps.dropSubscriptions(gone);
      if (sent) await deps.markSent(id, "push");
      else if (retry && again(tries)) await deps.wait(id, "push", tries);
    }
  }
  if (stopped) console.info(`[notify] ${category} e-mails stopped: sent=${mails} waiting=${open.length - mails}`);
  return fresh;
}

/**
 * Today's planned trainings, each its own notice. One student can have several, so they go in rounds with one training a
 * student in each. Returns who has one today, started or not, and how many notices were new.
 */
async function sendPlanned(deps: TickDeps, rows: SettingsRow[], on: (channels: Channels) => boolean) {
  const [today, tomorrow] = [warsawDay(deps.now), warsawDay(deps.now, 1)];
  const minutes = warsaw(deps.now).minutes;
  const due = (await deps.planned(tomorrow)).flatMap((row) => {
    const at = plannedTime(row.at, row.repeat, today);
    return at && at < tomorrow ? [{ ...row, start: warsaw(at).minutes, slot: `planned:${row.id}:${at.toISOString().slice(0, 16)}` }] : [];
  });
  const withPlan = new Set(due.map((row) => row.userId));
  const channels = new Map(rows.filter((row) => withPlan.has(row.userId)).map((row) => [row.userId, channelsOf(row, "reminders")]));
  let left = due.filter((row) => on(channels.get(row.userId) ?? { email: false, push: false }) && row.start <= minutes && minutes < Math.min(row.start + 180, 24 * 60));
  if (!left.length) return { withPlan, sent: 0 };
  const started = await deps.started(left.map((row) => row.id), today);
  left = left.filter((row) => !started.has(row.id));
  let sent = 0;
  while (left.length) {
    const round = new Map<string, (typeof left)[number]>();
    for (const row of left) if (!round.has(row.userId)) round.set(row.userId, row);
    left = left.filter((row) => round.get(row.userId) !== row);
    const people = [...round.values()].map((row): Person => ({ userId: row.userId, channels: channels.get(row.userId)!, start: row.start, end: Math.min(row.start + 180, 24 * 60) }));
    const slotFor = (userId: string) => round.get(userId)!.slot;
    sent += await sendDue(deps, "reminders", slotFor, people, minutes, (userId) => plannedNotice(round.get(userId)!.title), async (userIds) => {
      const bySlot = await deps.claimedPlanned(userIds, today);
      return new Map(userIds.flatMap((userId) => (bySlot.has(slotFor(userId)) ? [[userId, bySlot.get(slotFor(userId))!] as const] : [])));
    });
  }
  return { withPlan, sent };
}

export type TickResult = { planned: number; reminders: number; progress: number; pruned: number };

/**
 * One run: due reminders and weekly summaries, each once; old notices pruned. Safe to run as often as wanted. Who is due
 * is worked out from the settings; every other read is in batches (lib/notify/db.server.ts), and one that fails ends
 * the run instead of guessing: the next one carries on.
 */
export async function runTick(deps: TickDeps): Promise<TickResult> {
  const result: TickResult = { planned: 0, reminders: 0, progress: 0, pruned: 0 };
  const now = warsaw(deps.now);
  const on = (channels: Channels) => (channels.email && deps.mailReady) || (channels.push && deps.pushReady);
  const rows = await deps.settings();

  const { withPlan, sent } = await sendPlanned(deps, rows, on);
  result.planned = sent;

  // Przypomnienia: today is one of the days, from the hour on (for three hours), and not after a task answered today, nor
  // on a day with a planned training: that one's notice stands in for it.
  let reminders = rows
    .map((row): Person => ({ userId: row.userId, channels: channelsOf(row, "reminders"), start: minutesOf(row.remindersTime), end: Math.min(minutesOf(row.remindersTime) + 180, 24 * 60) }))
    .filter((person, index) => on(person.channels) && rows[index].remindersDays.includes(now.weekday) && now.minutes < person.end && !withPlan.has(person.userId));
  if (reminders.some((person) => person.start <= now.minutes)) {
    const studied = await deps.studied(reminders.map((person) => person.userId), warsawDayStart(deps.now));
    reminders = reminders.filter((person) => !studied.has(person.userId));
    result.reminders = await sendDue(deps, "reminders", () => `reminders:${now.day}`, reminders, now.minutes, () => REMINDER);
  }

  // Postępy: Max, Monday morning.
  if (now.weekday === 1 && now.minutes >= 8 * 60 && now.minutes < 12 * 60) {
    const progress = rows.filter((row) => row.plan === "max" && on(channelsOf(row, "progress"))).map((row): Person => ({ userId: row.userId, channels: channelsOf(row, "progress"), start: 8 * 60, end: 12 * 60 }));
    const weeks = progress.length ? await deps.weeks(progress.map((person) => person.userId), new Date(warsawDayStart(deps.now).getTime() - 7 * 86_400_000)) : new Map<string, WeekNumbers>();
    result.progress = await sendDue(deps, "progress", () => `progress:${isoWeek(now.day)}`, progress, now.minutes, (userId) => weekNotice(weeks.get(userId) ?? { answered: 0, correct: 0 }));
  }
  result.pruned = await deps.prune(new Date(deps.now.getTime() - 180 * 86_400_000));
  return result;
}

/** "Ukończony trening", after a finish: once per session, on the channels the student turned on. */
export async function deliverPracticeDone(deps: NotifyDeps, row: Pick<SettingsRow, "userId" | "notifications">, sessionId: string, done: { title: string; detail: string | null }) {
  const body = done.detail ? `Wynik: ${done.detail}.` : "Zobacz wynik i omówienie zadań.";
  const notice: Notice = {
    title: done.title.slice(0, 120),
    body,
    href: "/dashboard/recent",
    // The heading already says it was finished: the line names the training and its result.
    email: { heading: "Dobra robota — trening ukończony.", line: `${done.title.replace(/^Ukończono trening:\s*/, "").slice(0, 120)}. ${body}`, button: "Zobacz wynik" },
  };
  return deliver(deps, row.userId, "practice", `practice:${sessionId}`, notice, channelsOf(row, "practice"));
}
