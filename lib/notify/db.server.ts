import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/lib/seo";
import { emailConfig, noticeMail, sendNoticeEmail } from "@/lib/notify/email.server";
import { pushReady, sendPush } from "@/lib/notify/push.server";
import { dailyEmailCeiling, monthlyEmailCeiling } from "@/lib/notify/limits";
import type { Claimed, NotifyDeps, PlannedRow, PushRow, SettingsRow, TickDeps, WeekNumbers } from "@/lib/notify/tick";

/*
 * The notifications' data on a Supabase project with its secret (service) key: the one serviceDb() gives
 * (lib/dashboard/data/account.server.ts). Reads only what sending needs; writes only notifications rows (through
 * claim_notification), their sent times, and dead push subscriptions.
 */

type Db = SupabaseClient;

/** The API answers at most 1,000 rows (supabase/config.toml max_rows): long lists are read in pages. */
const PAGE = 1_000;
/** Ids in one address: more would make it too long. 100 students have at most 1,000 push subscriptions, one answer. */
const IN_ADDRESS = 100;
/** Ids in a function's body, each at most one row of the answer. */
const IN_BODY = 1_000;

const chunks = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

/** A read's rows. A failed one throws: a student is never taken for one without a plan or a push subscription. */
function rowsOf<T>(what: string, { data, error }: { data: unknown; error: { code?: string; message?: string } | null }) {
  if (error) throw new Error(`${what}: ${error.code ?? error.message}`, { cause: error });
  return (data ?? []) as T[];
}

const RESERVED = /\.(test|example|invalid|localhost|local)$/i;

/** The app's address for links in e-mails: NEXT_PUBLIC_SITE_URL when set, else the request's own origin. */
export const siteOrigin = (fallback: string) => (process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? SITE_URL : fallback)).replace(/\/$/, "");

export function notifyDeps(db: Db, now: Date, origin: string): NotifyDeps {
  const mail = emailConfig();
  // Filled by preload (the tick's batch); a student outside it is looked up on their own (one finished training).
  const pushRows = new Map<string, PushRow[]>();
  const lookUpEmail = async (userId: string) => {
    const { data, error } = await db.auth.admin.getUserById(userId).catch((cause: unknown) => ({ data: { user: null }, error: cause as { status?: number; name?: string } }));
    // A deleted account has no address; any other failure says nothing about it.
    if (error && error.status !== 404) {
      console.error(`[notify] address not read (${error.status ?? error.name ?? "error"}) user=${userId.slice(0, 8)}`);
      return undefined;
    }
    const address = data.user?.email ?? null;
    // Test accounts (dev-student@examax.test) get no mail: a send to a reserved domain only bounces.
    return address && !RESERVED.test(address) ? address : null;
  };
  return {
    now,
    origin,
    mailReady: !!mail,
    pushReady: pushReady(),
    async preload(userIds) {
      for (const chunk of chunks(userIds.filter((id) => !pushRows.has(id)), IN_ADDRESS)) {
        const rows = rowsOf<PushRow & { user_id: string }>("push_subscriptions", await db.from("push_subscriptions").select("user_id, endpoint, p256dh, auth").in("user_id", chunk));
        for (const id of chunk) pushRows.set(id, []);
        for (const row of rows) pushRows.get(row.user_id)!.push({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth });
      }
    },
    async claim(userId, category, slot, notice) {
      const { data, error } = await db.rpc("claim_notification", { p_user: userId, p_category: category, p_slot: slot, p_title: notice.title, p_body: notice.body, p_href: notice.href });
      if (error) throw new Error(`claim_notification: ${error.code ?? error.message}`, { cause: error });
      return (data as string | null) ?? null;
    },
    async markSent(id, channel) {
      await db.from("notifications").update({ [channel === "email" ? "email_at" : "push_at"]: new Date().toISOString() }).eq("id", id);
    },
    async email(userId) {
      return lookUpEmail(userId);
    },
    async subscriptions(userId) {
      const cached = pushRows.get(userId);
      if (cached) return cached;
      const { data } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
      return (data ?? []) as PushRow[];
    },
    async dropSubscriptions(endpoints) {
      await db.from("push_subscriptions").delete().in("endpoint", endpoints);
    },
    emailCeiling: dailyEmailCeiling(),
    emailMonthCeiling: monthlyEmailCeiling(),
    async emailsSentSince(since) {
      const { count, error } = await db.from("notifications").select("id", { count: "exact", head: true }).gte("email_at", since.toISOString());
      if (error) throw new Error(`notifications: ${error.code ?? error.message}`, { cause: error });
      return count ?? 0;
    },
    async sentSince(userId, category, channel, since) {
      const column = channel === "email" ? "email_at" : "push_at";
      const { count, error } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("category", category).gte(column, since.toISOString());
      if (error) throw new Error(`notifications: ${error.code ?? error.message}`, { cause: error });
      return count ?? 0;
    },
    sendEmail: (to, notice, category, userId, noticeId) => (mail ? sendNoticeEmail(mail, to, noticeMail(notice, category, userId, origin), { userId, category, noticeId }) : Promise.resolve("refused")),
    sendPush,
  };
}

type SettingsDbRow = { user_id: string; notifications: Record<string, { email?: boolean; push?: boolean }> | null; reminders_days: number[] | null; reminders_time: string | null };

/** Every student whose settings could send something, with their plan. */
export async function settingsRows(db: Db, userId?: string): Promise<SettingsRow[]> {
  const rows: SettingsDbRow[] = [];
  for (;;) {
    let query = db.from("user_settings").select("user_id, notifications, reminders_days, reminders_time").order("user_id").limit(PAGE);
    if (userId) query = query.eq("user_id", userId);
    if (rows.length) query = query.gt("user_id", rows[rows.length - 1].user_id);
    const page = rowsOf<SettingsDbRow>("user_settings", await query);
    rows.push(...page);
    // Until an empty page, whatever the server's own limit is.
    if (!page.length || userId) break;
  }
  const plans = new Map<string, string>();
  for (const chunk of chunks(rows.map((row) => row.user_id), IN_ADDRESS))
    for (const row of rowsOf<{ user_id: string; plan: string }>("user_plans", await db.from("user_plans").select("user_id, plan").in("user_id", chunk))) plans.set(row.user_id, row.plan);
  return rows.map((row) => ({
    userId: row.user_id,
    plan: (plans.get(row.user_id) as SettingsRow["plan"] | undefined) ?? "free",
    notifications: row.notifications ?? {},
    remindersDays: row.reminders_days ?? [],
    remindersTime: (row.reminders_time ?? "18:00").slice(0, 5),
  }));
}

export function tickDeps(db: Db, now: Date, origin: string): TickDeps {
  return {
    ...notifyDeps(db, now, origin),
    settings: () => settingsRows(db),
    async claimed(userIds, slot) {
      const found = new Map<string, Claimed>();
      type Row = { id: string; user_id: string; email_waiting: boolean; push_waiting: boolean; email_tries: number; push_tries: number };
      for (const chunk of chunks(userIds, IN_ADDRESS))
        for (const row of rowsOf<Row>("notifications", await db.from("notifications").select("id, user_id, email_waiting, push_waiting, email_tries, push_tries").in("user_id", chunk).eq("slot", slot)))
          found.set(row.user_id, { id: row.id, waiting: { email: row.email_waiting, push: row.push_waiting }, tries: { email: row.email_tries, push: row.push_tries } });
      return found;
    },
    async planned(until) {
      const rows: Array<{ id: string; user_id: string; title: string; planned_at: string; planned_repeat: PlannedRow["repeat"] }> = [];
      for (;;) {
        let query = db.from("practice_templates").select("id, user_id, title, planned_at, planned_repeat").lt("planned_at", until.toISOString()).order("id").limit(PAGE);
        if (rows.length) query = query.gt("id", rows[rows.length - 1].id);
        const page = rowsOf<(typeof rows)[number]>("practice_templates", await query);
        rows.push(...page);
        if (!page.length) break;
      }
      return rows.map((row) => ({ id: row.id, userId: row.user_id, title: row.title, at: row.planned_at, repeat: row.planned_repeat }));
    },
    async claimedPlanned(userIds, since) {
      const found = new Map<string, Claimed>();
      type Row = { id: string; slot: string; email_waiting: boolean; push_waiting: boolean; email_tries: number; push_tries: number };
      // At most 50 saved trainings a student, so twenty students' notices of a day always fit one answer.
      for (const chunk of chunks(userIds, 20))
        for (const row of rowsOf<Row>("notifications", await db.from("notifications").select("id, slot, email_waiting, push_waiting, email_tries, push_tries").in("user_id", chunk).eq("category", "reminders").gte("created_at", since.toISOString())))
          found.set(row.slot, { id: row.id, waiting: { email: row.email_waiting, push: row.push_waiting }, tries: { email: row.email_tries, push: row.push_tries } });
      return found;
    },
    async started(templateIds, since) {
      const found = new Set<string>();
      for (const chunk of chunks(templateIds, IN_ADDRESS))
        for (const row of rowsOf<{ template_id: string }>("training_sessions", await db.from("training_sessions").select("template_id").in("template_id", chunk).gte("started_at", since.toISOString()))) found.add(row.template_id);
      return found;
    },
    async wait(id, channel, tries) {
      rowsOf("notifications", await db.from("notifications").update(channel === "email" ? { email_waiting: true, email_tries: tries } : { push_waiting: true, push_tries: tries }).eq("id", id));
    },
    async take(id, channel) {
      const column = channel === "email" ? "email_waiting" : "push_waiting";
      return rowsOf("notifications", await db.from("notifications").update({ [column]: false }).eq("id", id).eq(column, true).select("id")).length > 0;
    },
    async lastEmails(userIds) {
      const last = new Map<string, number>();
      for (const chunk of chunks(userIds, IN_BODY))
        for (const row of rowsOf<{ user_id: string; last_email: string | null }>("notify_last_emails", await db.rpc("notify_last_emails", { p_users: chunk }))) if (row.last_email) last.set(row.user_id, Date.parse(row.last_email));
      return last;
    },
    async studied(userIds, since) {
      const found = new Set<string>();
      for (const chunk of chunks(userIds, IN_BODY)) for (const id of rowsOf<string>("notify_studied", await db.rpc("notify_studied", { p_users: chunk, p_since: since.toISOString() }))) found.add(id);
      return found;
    },
    async weeks(userIds, since) {
      const weeks = new Map<string, WeekNumbers>();
      for (const chunk of chunks(userIds, IN_BODY)) {
        const window = { p_users: chunk, p_since: since.toISOString(), p_until: new Date(since.getTime() + 7 * 86_400_000).toISOString() };
        const [numbers, topics] = await Promise.all([db.rpc("notify_weeks", window), db.rpc("notify_week_topics", window)]);
        // The topics only add to the summary (brief N3): without them it still goes, with the numbers alone.
        const byUser = new Map(((topics.data ?? []) as Array<{ user_id: string; topics: number; weakest_topic: string | null }>).map((row) => [row.user_id, row]));
        for (const row of rowsOf<{ user_id: string; answered: number; correct: number }>("notify_weeks", numbers))
          weeks.set(row.user_id, { answered: row.answered, correct: row.correct, topics: byUser.get(row.user_id)?.topics ?? 0, weakestTopic: byUser.get(row.user_id)?.weakest_topic ?? null });
      }
      return weeks;
    },
    async prune(before) {
      const { count } = await db.from("notifications").delete({ count: "exact" }).lt("created_at", before.toISOString());
      return count ?? 0;
    },
  };
}
