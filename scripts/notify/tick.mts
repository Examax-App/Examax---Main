/*
 * `pnpm notify:tick` — runs the notifications' tick once (POST /api/notify/tick with CRON_SECRET), as the Vercel Schedule
 * will every 15 minutes once the dashboard ships. Idempotent: running it twice sends nothing twice.
 *
 *   pnpm notify:tick                       the dev server on http://localhost:3000
 *   pnpm notify:tick --url http://localhost:3001
 *
 * Needs CRON_SECRET in .env.local (≥ 16 characters). Prints the counts the route answers, never a secret.
 */

try {
  process.loadEnvFile(".env.local");
} catch {
  // The environment as it is.
}

const urlFlag = process.argv.indexOf("--url");
const base = (urlFlag > 0 ? process.argv[urlFlag + 1] : process.env.NOTIFY_TICK_URL) || "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret || secret.length < 16) {
  console.error("CRON_SECRET is not set in .env.local (16+ characters). See .env.example.");
  process.exit(1);
}

const response = await fetch(new URL("/api/notify/tick", base), { method: "POST", headers: { authorization: `Bearer ${secret}` } });
const body = await response.text();
console.log(`${response.status} ${body}`);
process.exit(response.ok ? 0 : 1);
