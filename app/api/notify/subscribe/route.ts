import { z } from "zod";
import { dashboardOff, fail, json, notFound, overBudget, readBody } from "@/lib/dashboard/data/http";
import { isPushEndpoint } from "@/lib/notify/pushHosts";

/*
 * GET                                       — { publicKey }: the VAPID public key (NEXT_PUBLIC_VAPID_PUBLIC_KEY)
 * POST   { endpoint, keys: { p256dh, auth } } — this browser's Web Push subscription for the signed-in student
 * DELETE { endpoint }                         — removes it (push switched off everywhere)
 *
 * Same-origin only, rate limited per IP and per student; read and written with the student's own client (RLS) and
 * their id, so only their own row is touched (F3). An endpoint another student holds (a shared computer) answers
 * EX409, and the browser subscribes afresh.
 * Development only, as the dev test student, like the other dashboard routes.
 */

const MINUTE = 60_000;
const subscription = z.object({ endpoint: z.string().max(1000).refine(isPushEndpoint), keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }).strict() }).strict();
const removal = z.object({ endpoint: z.string().url().max(1000) }).strict();

async function guard(request: Request) {
  if (dashboardOff()) return notFound();
  // Signed out: the empty 404. Then same-origin, 20 per IP and 10 per student in ten minutes, adds and removals together.
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "notify:subscribe", { perIp: 120, perUser: 10, windowMs: 10 * MINUTE });
  if (refused) return refused;
  const { bankReady } = await import("@/lib/dashboard/data/account.server");
  if (!(await bankReady())) return json({ code: "EX503", message: "dev_backend_unavailable" }, 503);
  if (await (await import("@/lib/dashboard/data/account.server")).signedOut()) return (await import("@/lib/dashboard/data/account.server")).notSignedIn();
  return null;
}

/** GET → { publicKey }: the VAPID public key the browser subscribes with (public by design); null while none is set. */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const busy = overBudget(request, "notify:key", { perIp: 300 });
  if (busy) return busy;
  const hidden = await (await import("@/lib/dashboard/data/account.server")).hideSignedOut();
  if (hidden) return hidden;
  return json({ publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null });
}

export async function POST(request: Request) {
  const refused = await guard(request);
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const parsed = subscription.safeParse(body.value);
  if (!parsed.success) return fail({ code: "EX422", message: "invalid_subscription" });
  const { studentDb } = await import("@/lib/dashboard/data/account.server");
  const { db, userId } = await studentDb();
  const own = db as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { endpoint, keys } = parsed.data;
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 300) || null;
  // Only the student's own row is ever read or written (F3): the student's client (RLS) and their id on every query.
  const held = await own.from("push_subscriptions").select("id").eq("endpoint", endpoint).eq("user_id", userId).maybeSingle();
  if (held.data) return json({ ok: true });
  const { error } = await own.from("push_subscriptions").insert({ user_id: userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: userAgent });
  if (error) {
    // The endpoint is another student's (the same browser, signed in before as someone else): it isn't touched. The
    // browser drops that subscription and subscribes afresh (lib/dashboard/push.ts); the old row lapses on its next 410.
    if (error.code === "23505") return fail({ code: "EX409", message: "endpoint_taken" });
    console.error(`[notify] subscribe failed user=${userId.slice(0, 8)} ${error.code ?? ""}`);
    return error.message === "subscription_limit" ? fail({ code: "EX422", message: "subscription_limit" }) : json({ code: "EX500", message: "subscribe_failed" }, 500);
  }
  return json({ ok: true }, 201);
}

export async function DELETE(request: Request) {
  const refused = await guard(request);
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const parsed = removal.safeParse(body.value);
  if (!parsed.success) return fail({ code: "EX422", message: "invalid_subscription" });
  const { studentDb } = await import("@/lib/dashboard/data/account.server");
  const { db, userId } = await studentDb();
  await (db as unknown as import("@supabase/supabase-js").SupabaseClient).from("push_subscriptions").delete().eq("endpoint", parsed.data.endpoint).eq("user_id", userId);
  return json({ ok: true });
}
