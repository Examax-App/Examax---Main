/*
 * Dev only: a second test student on examax-dev for scripted sweeps (pnpm cke:sweep), so the sweeps' starts never
 * count against the dev test student the user tests the dashboard as (the bank's rate and daily limits are per
 * student). Created with the admin API once, confirmed; its email and a random password are appended to
 * .env.cke.local (the dev-only file Next.js never loads), next to the dev student's publishable key, which it
 * shares. Never prints the password. Refuses any project but examax-dev (scripts/cke/env.ts). Running it again
 * changes nothing. Nothing in the app reads it: only scripts/cke/sweep.mts.
 *
 *   pnpm cke:sweep-student
 *   pnpm cke:sweep-student --remove   deletes the user from examax-dev (its profile, sessions and attempts go with
 *                                     it) and its two lines from .env.cke.local. Running it again changes nothing.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { register } from "node:module";
register("../db/alias-hook.mjs", import.meta.url);
const { ENV_FILE, devClient } = await import("./env");

const EMAIL = "sweep-student@examax.test";
const HEADER = "# Sweeps: the scripted sweeps' own test student on examax-dev (scripts/cke/sweep-student.mts). Never in .env.local.";
const file = resolve(process.cwd(), ENV_FILE);
const env = parseEnv(readFileSync(file, "utf8"));

async function findUser() {
  const db = devClient();
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const found = data.users.find((user) => user.email === EMAIL)?.id;
    if (found) return found;
    if (data.users.length < 200) return null;
  }
}

if (process.argv.includes("--remove")) {
  const found = await findUser();
  if (found) {
    const { error } = await devClient().auth.admin.deleteUser(found);
    if (error) throw new Error(`deleteUser: ${error.message}`);
  }
  const kept = readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !/^(EXAMAX_SWEEP_STUDENT_EMAIL|EXAMAX_SWEEP_STUDENT_PASSWORD)=/.test(line) && line !== HEADER)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  writeFileSync(file, kept.endsWith("\n") ? kept : `${kept}\n`);
  console.log(found ? `Deleted ${EMAIL} from examax-dev; its lines are gone from ${ENV_FILE}.` : `No ${EMAIL} on examax-dev; ${ENV_FILE} has none of its lines.`);
  process.exit(0);
}
if (env.EXAMAX_SWEEP_STUDENT_PASSWORD) {
  console.log(`The sweep student is already set up in ${ENV_FILE} (${env.EXAMAX_SWEEP_STUDENT_EMAIL}).`);
  process.exit(0);
}
if (!env.EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY) throw new Error("Set up the dev test student first (pnpm cke:dev-student): the sweep student uses its publishable key.");
if (await findUser()) throw new Error(`${EMAIL} exists on examax-dev but not in ${ENV_FILE}: run with --remove, then again.`);

const password = randomBytes(24).toString("base64url");
const { data, error } = await devClient().auth.admin.createUser({ email: EMAIL, password, email_confirm: true, user_metadata: { name: "Uczeń do przeglądów (dev)" } });
if (error) throw new Error(`createUser: ${error.message}`);
appendFileSync(file, `\n${HEADER}\nEXAMAX_SWEEP_STUDENT_EMAIL=${EMAIL}\nEXAMAX_SWEEP_STUDENT_PASSWORD=${password}\n`);
console.log(`Created ${EMAIL} (${data.user.id}) on examax-dev; credentials appended to ${ENV_FILE}.`);
