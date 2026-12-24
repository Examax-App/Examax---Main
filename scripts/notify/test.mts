/*
 * `pnpm notify:test` — one test notice to the dev test student (round E3), through the same path the real senders use
 * (claim, then Resend and Web Push), whatever their switches say. Prints what was sent, never a key or an address.
 *
 *   pnpm notify:test --push                  a push to every browser the dev student turned push on in
 *   pnpm notify:test --email <address>       an e-mail to <address> (the dev student's own address is @examax.test)
 *   pnpm notify:test --push --email <address>
 *
 * Each run is a new slot ("test:<time>"), so it can be run again; the notice also lands in the Home widget's inbox.
 */

try {
  process.loadEnvFile(".env.local");
} catch {
  // The environment as it is.
}

const { devClient, devStudentEnv } = await import("@/scripts/cke/env");
const { notifyDeps, siteOrigin } = await import("@/lib/notify/db.server");
const { deliver } = await import("@/lib/notify/tick");

const at = process.argv.indexOf("--email");
const to = at > 0 ? process.argv[at + 1] : undefined;
const push = process.argv.includes("--push");
if ((at > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to ?? "")) || (!to && !push)) {
  console.error("Usage: pnpm notify:test [--push] [--email <address>]");
  process.exit(1);
}

const student = devStudentEnv();
if (!student) {
  console.error("The dev test student isn't set up (EXAMAX_DEV_* in .env.examax-dev).");
  process.exit(1);
}
const db = devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
const userId = users?.users.find((user) => user.email === student.email)?.id;
if (!userId) {
  console.error("The dev test student isn't on examax-dev.");
  process.exit(1);
}

const deps = notifyDeps(db, new Date(), siteOrigin("http://localhost:3000"));
if (push && !deps.pushReady) console.error("Push isn't set up: NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in .env.local.");
if (to && !deps.mailReady) console.error("E-mail isn't set up: RESEND_API_KEY, EMAIL_FROM (or CONTACT_FROM) and NOTIFY_SECRET in .env.local.");
if (to) deps.email = async () => to;

const result = await deliver(deps, userId, "announcements", `test:${Date.now()}`, { title: "Test powiadomień", body: "Tak wyglądają powiadomienia z Examaksa.", href: "/dashboard" }, { email: !!to, push });
console.log(`e-mail: ${to ? (result.email ? "sent" : "not sent") : "skipped"} · push: ${push ? (result.push ? "sent" : "not sent (no browser subscribed?)") : "skipped"}`);
process.exit((to && !result.email) || (push && !result.push) ? 1 : 0);
