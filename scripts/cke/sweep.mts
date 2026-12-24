/*
 * Dev only: the training builder's every combination, started for real on examax-dev as the sweep student
 * (pnpm cke:sweep-student), never as the dev test student the user tests with. subject × profile × difficulty,
 * default count 10: how many tasks start_session returns, or its refusal. The exam codes per profile are the dev
 * route's (lib/dashboard/data/devBankRoute.server.ts, sessionFilters). Paced under the 20-starts-a-minute limit;
 * each session is handed in at once so nothing stays open.
 *
 *   pnpm cke:sweep
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { register } from "node:module";
import { createClient } from "@supabase/supabase-js";
register("../db/alias-hook.mjs", import.meta.url);
const { ENV_FILE, ckeEnv } = await import("./env");

const env = parseEnv(readFileSync(resolve(process.cwd(), ENV_FILE), "utf8"));
const email = env.EXAMAX_SWEEP_STUDENT_EMAIL;
const password = env.EXAMAX_SWEEP_STUDENT_PASSWORD;
const publishable = env.EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY;
if (!email || !password || !publishable) throw new Error("Set up the sweep student first: pnpm cke:sweep-student.");

const db = createClient(ckeEnv().url, publishable, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const { error: signInError } = await db.auth.signInWithPassword({ email, password });
if (signInError) throw new Error(`Sweep student sign-in failed: ${signInError.message}`);
await db.rpc("ensure_profile");

// As sessionFilters sends them: E8; the matura basic level (PP); the extended level and a student still exploring (PP and PR).
const PROFILES: Array<[string, string[]]> = [["e8", ["e8"]], ["matura basic", ["mp"]], ["matura extended", ["mp", "mr"]], ["exploring", ["mp", "mr"]]];
const LEVELS = ["easy", "medium", "hard", "mixed"];
const pause = () => new Promise((done) => setTimeout(done, 3200));

const rows: string[] = [];
for (const subject of ["math", "polish", "english"]) {
  for (const [name, exams] of PROFILES) {
    const cells: string[] = [];
    for (const difficulty of LEVELS) {
      await pause();
      const { data, error } = await db.rpc("start_session", { p_kind: "practice", p_mode: "learning", p_subject: subject, p_filters: { exams, difficulty, count: 10 } });
      if (error) {
        cells.push(error.message.replace(/^EX\d{3}\s*/, "").trim() || error.message);
        continue;
      }
      const { count } = await db.from("session_tasks").select("id", { count: "exact", head: true }).eq("session_id", data as string);
      cells.push(String(count ?? "?"));
      await db.rpc("finish_session", { p_session_id: data });
    }
    rows.push(`| ${subject} | ${name} | ${cells.join(" | ")} |`);
  }
}
console.log(["| subject | profile | easy | medium | hard | mixed |", "|---|---|---|---|---|---|", ...rows].join("\n"));
