/*
 * B4 (dev only): the one test student on examax-dev, so the dashboard's dev routes call the bank's RPCs as a
 * signed-in user (auth.uid(), RLS, rate limits and the no-leak rules exercised for real). Creates the user with
 * the admin API once, confirmed, and appends its email, a random password and the project's publishable key to
 * .env.cke.local, the dev-only file Next.js never loads. Never prints the password. Refuses any project but
 * examax-dev (scripts/cke/env.ts). Running it again changes nothing.
 *
 *   EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY=sb_publishable_… pnpm cke:dev-student
 *   pnpm cke:dev-student --remove     deletes the user from examax-dev (its profile, sessions, attempts and
 *                                     saved tasks go with it) and the three lines from .env.cke.local.
 *                                     Running it again changes nothing.
 *   pnpm cke:dev-student --plan free|pro|max
 *                                     sets the test student's user_plans row with the service role, so the
 *                                     practice limits per plan (20261120120000_practice_limits) can be tried.
 *                                     Dev only; nothing ships. Without --plan, nothing about the plan changes.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { register } from "node:module";
register("../db/alias-hook.mjs", import.meta.url);
const { ENV_FILE, devClient } = await import("./env");

const EMAIL = "dev-student@examax.test";
const file = resolve(process.cwd(), ENV_FILE);
const env = parseEnv(readFileSync(file, "utf8"));

/** The test student's id on examax-dev, or null: every page of users, so the address is found wherever it sits. */
async function studentId(db: ReturnType<typeof devClient>) {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const found = data.users.find((user) => user.email === EMAIL)?.id;
    if (found) return found;
    if (data.users.length < 200) return null;
  }
}

const planAt = process.argv.indexOf("--plan");
if (planAt !== -1) {
  const plan = process.argv[planAt + 1];
  if (plan !== "free" && plan !== "pro" && plan !== "max") throw new Error("Pass --plan free, --plan pro or --plan max.");
  const db = devClient();
  const id = await studentId(db);
  if (!id) throw new Error(`No ${EMAIL} on examax-dev yet: run pnpm cke:dev-student first.`);
  const { error } = await db.from("user_plans").upsert({ user_id: id, plan, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(`user_plans: ${error.message}`);
  console.log(`${EMAIL} is on ${plan} on examax-dev.`);
  process.exit(0);
}

if (process.argv.includes("--remove")) {
  const db = devClient();
  const found = await studentId(db);
  if (found) {
    const { error } = await db.auth.admin.deleteUser(found);
    if (error) throw new Error(`deleteUser: ${error.message}`);
  }
  // The block this script appended, and any line of its three variables.
  const kept = readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !/^(EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY|EXAMAX_DEV_STUDENT_EMAIL|EXAMAX_DEV_STUDENT_PASSWORD)=/.test(line) && !line.startsWith("# B4: the dashboard's dev test student"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  writeFileSync(file, kept.endsWith("\n") ? kept : `${kept}\n`);
  console.log(found ? `Deleted ${EMAIL} from examax-dev; its lines are gone from ${ENV_FILE}.` : `No ${EMAIL} on examax-dev; ${ENV_FILE} has none of its lines.`);
  process.exit(0);
}
if (env.EXAMAX_DEV_STUDENT_PASSWORD) {
  console.log(`The test student is already set up in ${ENV_FILE} (${env.EXAMAX_DEV_STUDENT_EMAIL}).`);
  process.exit(0);
}
const publishable = process.env.EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!/^sb_publishable_/.test(publishable)) throw new Error("Pass examax-dev's publishable key as EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY.");

const password = randomBytes(24).toString("base64url");
const db = devClient();
const { data, error } = await db.auth.admin.createUser({ email: EMAIL, password, email_confirm: true, user_metadata: { name: "Uczeń testowy (dev)" } });
if (error) throw new Error(`createUser: ${error.message}`);
appendFileSync(file, `\n# B4: the dashboard's dev test student on examax-dev (scripts/cke/dev-student.mts). Never in .env.local.\nEXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY=${publishable}\nEXAMAX_DEV_STUDENT_EMAIL=${EMAIL}\nEXAMAX_DEV_STUDENT_PASSWORD=${password}\n`);
console.log(`Created ${EMAIL} (${data.user.id}) on examax-dev; credentials appended to ${ENV_FILE}.`);
