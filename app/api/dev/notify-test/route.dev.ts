import { z } from "zod";
import { clientIp, devOnly, fail, json, notFound, readBody, sameOrigin } from "@/lib/dashboard/data/http";
import { take } from "@/lib/rateLimit";

/*
 * POST { push?: boolean, email?: boolean } — the dev panel's "Powiadomienia" test (2b, user 1 Dec 2026; localhost and
 * development only, absent from the production build as a .dev.ts route). One test notice to the signed-in student
 * through the same path the real senders use (lib/notify/tick.ts `deliver`): a push to this student's subscribed
 * browsers, an e-mail to the student's OWN address only (never one from the request). Each send is a new
 * "test:<time>" slot, so it also lands in the Home inbox.
 *
 * Limits per student: e-mail 3 an hour and 10 a day, counted from the sent test slots on examax-dev (so a restart
 * doesn't reset them); push 10 a minute. Answers { email, push } as "sent" | "not_sent" | "skipped" | "limited" |
 * "no_address" | "not_set_up", never an address or a key.
 */

const input = z.object({ push: z.boolean().optional(), email: z.boolean().optional() }).strict();
type Outcome = "sent" | "not_sent" | "skipped" | "limited" | "no_address" | "not_set_up";

const HOUR = 3_600_000;
const EMAIL_PER_HOUR = 3;
const EMAIL_PER_DAY = 10;

export async function POST(request: Request) {
  if (devOnly()) return notFound();
  const account = await import("@/lib/dashboard/data/account.server");
  const hidden = await account.hideSignedOut();
  if (hidden) return hidden;
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  if (!take([{ key: `dev:notify-test:${clientIp(request)}`, max: 20, windowMs: 60_000 }]).ok) return fail({ code: "EX429", message: "rate_limited" });
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const parsed = input.safeParse(body.value);
  if (!parsed.success || (!parsed.data.push && !parsed.data.email)) return fail({ code: "EX422", message: "invalid_request" });

  try {
    const { userId } = await account.studentDb();
    const [{ serviceDb }, { notifyDeps, siteOrigin }, { deliver }] = await Promise.all([import("@/lib/dashboard/data/account.server"), import("@/lib/notify/db.server"), import("@/lib/notify/tick")]);
    const db = (await serviceDb()) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const deps = notifyDeps(db, new Date(), siteOrigin(new URL(request.url).origin));

    let push: Outcome = "skipped";
    let email: Outcome = "skipped";
    let sendPush = false;
    let sendEmail = false;

    if (parsed.data.push) {
      if (!deps.pushReady) push = "not_set_up";
      else if (!take([{ key: `dev:notify-test:push:${userId}`, max: 10, windowMs: 60_000 }]).ok) push = "limited";
      else sendPush = true;
    }
    if (parsed.data.email) {
      if (!deps.mailReady) email = "not_set_up";
      else {
        const since = (ms: number) => new Date(Date.now() - ms).toISOString();
        const count = async (ms: number) =>
          (await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).like("slot", "test:%").gte("email_at", since(ms))).count ?? 0;
        const [hour, day] = await Promise.all([count(HOUR), count(24 * HOUR)]);
        if (hour >= EMAIL_PER_HOUR || day >= EMAIL_PER_DAY) email = "limited";
        // The student's own address, as the senders look it up (reserved test domains get none).
        else if (!(await deps.email(userId))) email = "no_address";
        else sendEmail = true;
      }
    }

    if (sendPush || sendEmail) {
      const result = await deliver(deps, userId, "announcements", `test:${Date.now()}`, { title: "Test powiadomień", body: "Tak wyglądają powiadomienia z Examaksa.", href: "/dashboard" }, { email: sendEmail, push: sendPush });
      if (sendPush) push = result.push ? "sent" : "not_sent";
      if (sendEmail) email = result.email ? "sent" : "not_sent";
    }
    return json({ push, email });
  } catch (error) {
    if (error instanceof account.NoAccount) return account.notSignedIn();
    console.error("[dev notify-test]", error instanceof Error ? error.message.slice(0, 120) : "error");
    return json({ code: "EX500", message: "notify_test_failed" }, 500);
  }
}
