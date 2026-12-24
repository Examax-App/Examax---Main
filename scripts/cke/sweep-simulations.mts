/*
 * Dev only: every simulation (private.simulation_paper_ids(), as list_papers flags them) sat for real on examax-dev as
 * the sweep student (pnpm cke:sweep-student), never as the dev test student the user tests with. For each paper:
 * start_session as a simulation, get_session_tasks (every published task of the paper, in order), every figure and
 * recording fetched through a URL signed with the student's own JWT, one closed answer submitted, then finish_session
 * (every task in the results). Every open task gets an answer too, and after the hand-in each is self-marked as the report
 * does it (lib/dashboard/selfMark.ts: the scheme read from CKE's criteria must add up to the task's points; self_mark with
 * that sum must give it back). Then the plan limits, counted when a sitting is opened (Free 1 in total, Pro 4 a Warsaw
 * month, Max none): the sweep student's own simulation sittings are removed before each plan's check, its plan set
 * with the secret key, and the sittings started until the limit refuses one (EX429 simulation_limit).
 * The sweep student ends on Free with no sittings. Paced under the 20-starts-a-minute limit.
 *
 *   pnpm cke:sweep-simulations
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { register } from "node:module";
import { createClient } from "@supabase/supabase-js";
register("../db/alias-hook.mjs", import.meta.url);
const { ENV_FILE, ckeEnv, devClient } = await import("./env");
const { markScheme } = await import("../../lib/dashboard/selfMark");

const env = parseEnv(readFileSync(resolve(process.cwd(), ENV_FILE), "utf8"));
const email = env.EXAMAX_SWEEP_STUDENT_EMAIL;
const password = env.EXAMAX_SWEEP_STUDENT_PASSWORD;
const publishable = env.EXAMAX_DEV_SUPABASE_PUBLISHABLE_KEY;
if (!email || !password || !publishable) throw new Error("Set up the sweep student first: pnpm cke:sweep-student.");

const db = createClient(ckeEnv().url, publishable, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const { data: signIn, error: signInError } = await db.auth.signInWithPassword({ email, password });
if (signInError || !signIn.user) throw new Error(`Sweep student sign-in failed: ${signInError?.message}`);
const me = signIn.user.id;
await db.rpc("ensure_profile");
const secret = devClient();

const pause = () => new Promise((done) => setTimeout(done, 3200));
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw Object.assign(new Error(`${name}: ${error.code} ${error.message}`), { code: error.code });
  return data as T;
}
async function setPlan(plan: "free" | "pro" | "max") {
  const { error } = await secret.from("user_plans").update({ plan }).eq("user_id", me);
  if (error) throw new Error(`plan ${plan}: ${error.message}`);
}
/** The sweep student's own simulation sittings, and only those (session_tasks and attempts go with them). */
async function clearSittings() {
  const { error } = await secret.from("training_sessions").delete().eq("user_id", me).eq("kind", "simulation");
  if (error) throw new Error(`clear: ${error.message}`);
}
async function finishOpen() {
  const { data } = await secret.from("training_sessions").select("id").eq("user_id", me).eq("status", "in_progress");
  for (const s of data ?? []) await call("finish_session", { p_session_id: s.id, p_how: "ended" }).catch(() => {});
}

type Asset = { id: string; kind: string };
type Row = { session_task_id: string; id: string; number: string; type: string; choices: Array<{ key: string }> | null; answer_spec: { form?: string } | null; assets: Asset[]; group: { label: string; assets: Asset[] } | null };

/** A file through a URL signed with the student's JWT, as the dev route serves it: its HTTP status and type. */
async function fetchAsset(a: Asset) {
  const table = (await secret.from("task_assets").select("storage_path").eq("id", a.id).maybeSingle()).data ? "task_assets" : "task_group_assets";
  const row = (await secret.from(table).select("storage_path").eq("id", a.id).maybeSingle()).data;
  if (!row) return `${a.id}: no row`;
  const { data, error } = await db.storage.from(a.kind === "audio" ? "task-audio" : "task-assets").createSignedUrl(row.storage_path, 60);
  if (error || !data) return `${row.storage_path}: sign ${error?.message}`;
  const res = await fetch(data.signedUrl, { headers: { range: "bytes=0-1023" } });
  const type = res.headers.get("content-type") ?? "";
  const ok = (res.status === 200 || res.status === 206) && (a.kind === "audio" ? type.startsWith("audio/") : type.startsWith("image/"));
  return ok ? null : `${row.storage_path}: ${res.status} ${type}`;
}

// ── 1. Every simulation, sat and handed in (on Max, so the limit never interrupts) ──
await finishOpen();
await clearSittings();
await setPlan("max");
const papers: Array<{ id: string; slug: string; exam: string; subject: string; year: number }> = [];
for (const exam of ["e8", "mp", "mr"]) {
  for (const subject of ["math", "polish", "english"]) {
    const rows = await call<Array<{ id: string; slug: string; year: number; simulation: boolean }>>("list_papers", { p_exam: exam, p_subject: subject });
    for (const r of rows.filter((r) => r.simulation)) papers.push({ id: r.id, slug: r.slug, exam, subject, year: r.year });
  }
}

const table: string[] = [];
const problems: string[] = [];
for (const p of papers) {
  await pause();
  const issues: string[] = [];
  const expected = (await secret.from("tasks").select("id", { count: "exact", head: true }).eq("paper_id", p.id).eq("status", "published")).count ?? 0;
  let sessionId: string;
  try {
    sessionId = await call<string>("start_session", { p_kind: "simulation", p_mode: "exam", p_subject: p.subject, p_paper_id: p.id });
  } catch (e) {
    problems.push(`${p.slug}: start ${(e as Error).message}`);
    table.push(`${p.exam} ${p.subject} ${p.year} | ${p.slug} | start refused`);
    continue;
  }
  const rows = await call<Row[]>("get_session_tasks", { p_session_id: sessionId });
  if (rows.length !== expected) issues.push(`${rows.length}/${expected} tasks`);
  const assets = new Map<string, Asset>();
  for (const r of rows) for (const a of [...r.assets, ...(r.group?.assets ?? [])]) assets.set(a.id, a);
  const figures = [...assets.values()].filter((a) => a.kind !== "audio");
  const audio = [...assets.values()].filter((a) => a.kind === "audio");
  for (const a of assets.values()) {
    const bad = await fetchAsset(a);
    if (bad) issues.push(bad);
  }
  const closed = rows.find((r) => r.answer_spec?.form === "choice" && r.choices?.length);
  if (closed) {
    const res = await call<{ status: string }>("submit_attempt", { p_session_task_id: closed.session_task_id, p_answer: { choice: closed.choices![0].key }, p_answer_raw: closed.choices![0].key, p_time_ms: 5000 });
    if (res.status !== "pending" && res.status !== "graded") issues.push(`submit: ${res.status}`);
  }
  // Every open task answered, so each comes back awaiting marking and can be self-marked from the report.
  const open = rows.filter((r) => r.type === "open_short" || r.type === "open_long");
  // submit_attempt takes 30 a minute.
  for (const r of open) await new Promise((done) => setTimeout(done, 2100)).then(() => call("submit_attempt", { p_session_task_id: r.session_task_id, p_answer: { text: "Odpowiedź z przeglądu." }, p_answer_raw: "Odpowiedź z przeglądu.", p_time_ms: 5000 }));
  const out = await call<{ results?: Array<{ status: string }> } | Array<{ status: string }>>("finish_session", { p_session_id: sessionId, p_how: "completed" });
  const results = Array.isArray(out) ? out : (out.results ?? []);
  if (results.length !== rows.length) issues.push(`report ${results.length}/${rows.length}`);
  const graded = results.filter((r) => r.status === "graded").length;
  // Self-marking: the scheme from CKE's criteria, its full sum through self_mark, and the points the server keeps.
  let marked = 0;
  let markedPoints = 0;
  let openPoints = 0;
  for (const r of open) {
    const task = (await secret.from("tasks").select("max_points, task_solutions(criteria)").eq("id", r.id).single()).data as { max_points: number; task_solutions: { criteria: unknown } | Array<{ criteria: unknown }> } | null;
    const criteria = Array.isArray(task?.task_solutions) ? task?.task_solutions[0]?.criteria : task?.task_solutions?.criteria;
    openPoints += task?.max_points ?? 0;
    const scheme = markScheme({ points: task?.max_points ?? 0, cke: { reveal: { criteria } } } as never);
    if (!scheme) {
      issues.push(`zad. ${r.number}: no marking scheme`);
      continue;
    }
    const attempt = (await secret.from("attempts").select("id").eq("session_task_id", r.session_task_id).eq("status", "awaiting_marking").maybeSingle()).data as { id: string } | null;
    if (!attempt) {
      issues.push(`zad. ${r.number}: not awaiting marking`);
      continue;
    }
    const res = await call<{ points: number; max_points: number }>("self_mark", { p_attempt: attempt.id, p_points: scheme.max });
    if (res.points !== scheme.max) issues.push(`zad. ${r.number}: self_mark ${res.points}/${scheme.max}`);
    marked++;
    markedPoints += res.points;
  }
  if (markedPoints !== openPoints) issues.push(`self-marked ${markedPoints} of ${openPoints} pts`);
  table.push(`${p.exam} ${p.subject} ${p.year} | ${p.slug} | ${rows.length} tasks · ${figures.length} figures · ${audio.length} audio · report ${results.length} (${graded} graded) · self-marked ${marked}/${open.length} (${markedPoints}/${openPoints} pts) | ${issues.length ? issues.join("; ") : "ok"}`);
  if (issues.length) problems.push(`${p.slug}: ${issues.join("; ")}`);
}

// ── 2. The limits: how many sittings each plan opens before EX429 ──
const sample = papers[0];
async function opens(plan: "free" | "pro" | "max", tries: number) {
  await clearSittings();
  await setPlan(plan);
  const usage = await call<{ used: number; limit: number | null; per: string }>("simulation_usage", {});
  let opened = 0;
  let refusal = "none";
  for (let i = 0; i < tries; i++) {
    await pause();
    try {
      const id = await call<string>("start_session", { p_kind: "simulation", p_mode: "exam", p_subject: sample.subject, p_paper_id: sample.id });
      opened++;
      await call("finish_session", { p_session_id: id, p_how: "ended" });
    } catch (e) {
      refusal = (e as Error).message;
      break;
    }
  }
  const after = await call<{ used: number }>("simulation_usage", {});
  return `${plan}: limit ${usage.limit ?? "none"} per ${usage.per}; opened ${opened} of ${tries} tries; refused with ${refusal}; usage after ${after.used}`;
}
const limits = [await opens("free", 3), await opens("pro", 6), await opens("max", 6)];

await clearSittings();
await setPlan("free");

console.log(`${papers.length} simulations\n`);
for (const line of table) console.log(line);
console.log("\nLimits (sample paper " + sample.slug + ")");
for (const line of limits) console.log(line);
console.log(problems.length ? `\nProblems:\n${problems.join("\n")}` : "\nNo problems.");
