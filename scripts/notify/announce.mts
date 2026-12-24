/*
 * `pnpm notify:announce` — the admin's way to send "Nowe funkcje" or "Ogłoszenia" (round E3). No UI: run by hand.
 *
 *   pnpm notify:announce --category features --id matura-2027 --title "Nowe arkusze" --body "Dodaliśmy …" [--href /dashboard/simulations]
 *   … --yes      actually send; without it, a dry run that only counts who would get it
 *   … --resume   carry on an announcement already started (the next day, once the day's e-mails ran out)
 *
 * Sends to every student on examax-dev who turned that category on (e-mail and/or push), once per announcement id: a
 * second run with the same id sends nothing again (public.notifications' slot). It never sends more e-mails than the day
 * and the month have left (lib/notify/limits.ts, brief N2): the students it couldn't mail wait, unclaimed, for `--resume` tomorrow.
 * Prints counts and ids only.
 */

try {
  process.loadEnvFile(".env.local");
} catch {
  // The environment as it is.
}

const { devClient } = await import("@/scripts/cke/env");
const { notifyDeps, settingsRows, siteOrigin } = await import("@/lib/notify/db.server");
const { channelsOf, deliver, emailsLeft } = await import("@/lib/notify/tick");

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const category = arg("category");
const id = arg("id");
const title = arg("title");
const body = arg("body") ?? "";
const href = arg("href") ?? "/dashboard";
const send = process.argv.includes("--yes");
const resume = process.argv.includes("--resume");

if ((category !== "features" && category !== "announcements") || !id || !/^[a-z0-9-]{1,60}$/.test(id) || !title || title.length > 120 || body.length > 300 || !/^\/dashboard(\/|$|\?)/.test(href)) {
  console.error('Usage: pnpm notify:announce --category features|announcements --id <slug> --title "…" [--body "…"] [--href /dashboard/…] [--yes] [--resume]');
  process.exit(1);
}

const db = devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const rows = (await settingsRows(db)).filter((row) => {
  const channels = channelsOf(row, category);
  return channels.email || channels.push;
});
const slot = `${category}:${id}`;
const { count: started } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("slot", slot);
const deps = notifyDeps(db, new Date(), siteOrigin("http://localhost:3000"));
let left = await emailsLeft(deps, category);
console.log(`${rows.length} student(s) have "${category}" on; ${started ?? 0} already have this announcement. E-mails left today: ${left}.`);
if (started && !resume) {
  console.error(`"${id}" was already started. Run it again with --resume to send to the rest.`);
  process.exit(1);
}
if (!send) {
  console.log("Dry run: nothing sent. Add --yes to send.");
  process.exit(0);
}
if (!deps.mailReady && !deps.pushReady) {
  console.error("Neither e-mail (RESEND_API_KEY, EMAIL_FROM, NOTIFY_SECRET) nor push (VAPID keys) is set up.");
  process.exit(1);
}
let sent = 0;
let waiting = 0;
for (const row of rows) {
  const channels = channelsOf(row, category);
  // A student who should get the e-mail waits, unclaimed, when today has none left: tomorrow's --resume sends it whole.
  if (channels.email && deps.mailReady && left <= 0) {
    waiting += 1;
    continue;
  }
  const result = await deliver(deps, row.userId, category, slot, { title, body, href }, channels);
  if (result.claimed) sent += 1;
  if (result.email) left -= 1;
}
console.log(`Sent to ${sent}; ${rows.length - sent - waiting} already had it or have no channel ready.`);
if (waiting) console.log(`${waiting} student(s) wait for an e-mail: today's are used up. Tomorrow run the same command with --resume.`);
