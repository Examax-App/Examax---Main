/*
 * The CKE pilot's only way into the examax-dev database. Reads .env.cke.local,
 * a file Next.js never loads, so the app and the auth flow cannot see it
 * (docs/database/SCHEMA.md §11: the dev project is reached only through
 * tooling). Refuses any project but examax-dev and never prints the key.
 *
 *   EXAMAX_DEV_SUPABASE_URL=https://nslmrkruladzrcdwjvyp.supabase.co
 *   EXAMAX_DEV_SUPABASE_SECRET_KEY=   (pasted by the user)
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/supabase/database.types";

export const ENV_FILE = ".env.cke.local";
export const DEV_PROJECT_REF = "nslmrkruladzrcdwjvyp";

export type CkeEnv = { url: string; secretKey: string };

/** The examax-dev URL and secret key; throws, naming only the variable, when either is missing or points anywhere else. */
export function ckeEnv(root = process.cwd()): CkeEnv {
  const file = resolve(root, ENV_FILE);
  if (!existsSync(file)) throw new Error(`${ENV_FILE} is missing. Create it with EXAMAX_DEV_SUPABASE_URL and EXAMAX_DEV_SUPABASE_SECRET_KEY.`);
  const env = parseEnv(readFileSync(file, "utf8"));

  const url = env.EXAMAX_DEV_SUPABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    // Reported below without the value.
  }
  if (host !== `${DEV_PROJECT_REF}.supabase.co`) throw new Error(`EXAMAX_DEV_SUPABASE_URL must be the examax-dev project (${DEV_PROJECT_REF}); refusing.`);

  const secretKey = env.EXAMAX_DEV_SUPABASE_SECRET_KEY ?? "";
  if (!secretKey) throw new Error("EXAMAX_DEV_SUPABASE_SECRET_KEY is empty in .env.cke.local.");
  return { url, secretKey };
}

/** A service-role client for examax-dev: no session is stored and no token is refreshed. */
export function devClient(root?: string) {
  const { url, secretKey } = ckeEnv(root);
  return createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export type DevStudentEnv = { url: string; publishableKey: string; email: string; password: string };

/**
 * The dashboard's dev test student on examax-dev (scripts/cke/dev-student.mts): the project URL, its
 * publishable key and the student's email and password. Null when the student isn't set up. Never logged.
 */
export function devStudentEnv(root = process.cwd()): DevStudentEnv | null {
  const file = resolve(root, ENV_FILE);
  if (!existsSync(file)) return null;
  const env = parseEnv(readFileSync(file, "utf8"));
  const { url } = ckeEnv(root);
  const publishableKey = env.EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY ?? "";
  const email = env.EXAMAX_DEV_STUDENT_EMAIL ?? "";
  const password = env.EXAMAX_DEV_STUDENT_PASSWORD ?? "";
  if (!publishableKey || !email || !password) return null;
  return { url, publishableKey, email, password };
}

/**
 * The scripted sweeps' own test student (scripts/cke/sweep-student.mts), in the same shape as the dev student: it
 * shares the dev student's publishable key. Null when it isn't set up. In the app only through the dev tool's
 * `examax-dev-as=sweep` cookie (E4c, development only, localhost only). Never logged.
 */
export function sweepStudentEnv(root = process.cwd()): DevStudentEnv | null {
  const dev = devStudentEnv(root);
  if (!dev) return null;
  const env = parseEnv(readFileSync(resolve(root, ENV_FILE), "utf8"));
  const email = env.EXAMAX_SWEEP_STUDENT_EMAIL ?? "";
  const password = env.EXAMAX_SWEEP_STUDENT_PASSWORD ?? "";
  return email && password ? { ...dev, email, password } : null;
}
