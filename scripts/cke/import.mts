/*
 * CKE pilot, steps 3–4 (dev only): crops the figures, uploads them to the
 * private task-assets bucket and writes the transcription into examax-dev.
 *
 *   pnpm cke:import
 *
 * Reads .cke-cache/<slug>/transcription.json (made by hand from the rendered
 * pages) and the page renders from pnpm cke:fetch. Idempotent: rows are upserted
 * on their readable keys (paper slug; paper + task number; group label;
 * position), figures are content-hashed and an existing object is left alone.
 *
 * Status: rows are created as 'draft' (the column default) and the script never
 * writes status, reviewed_* or published_at, so a re-run can't undo a review.
 * Only the user moves a task on, in the review tool.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire, register } from "node:module";
import { join } from "node:path";
import type { Database, Json } from "../../lib/supabase/database.types";

type Enums = Database["public"]["Enums"];

register("../db/alias-hook.mjs", import.meta.url);
const { CACHE, PAPER_SLUG, SCALE, TRANSCRIPTION } = await import("./paper");
const { devClient } = await import("./env");

// sharp ships with Next.js; resolved through it rather than added as a dependency, so it is typed here for the calls used.
type Sharp = (input: string) => {
  extract(region: { left: number; top: number; width: number; height: number }): {
    webp(options: { lossless: boolean }): { toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number } }> };
  };
};
const sharp = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("sharp") as Sharp;

type Region = { page: number; x: number; y: number; w: number; h: number };
type Figure = { position: number; region: Region; alt: string };
type Group = { label: string; intro_md: string; source_regions: Region[]; figures: Figure[] };
type Task = {
  number: string;
  group?: string;
  type: string;
  max_points: number;
  facility: number | null;
  regions: Region[];
  content_md: string;
  choices: unknown;
  answer_spec: unknown;
  figures?: Figure[];
  solution: { answer: unknown; criteria: unknown; official_solution_md?: string | null };
  topics: string[];
};
type Transcription = {
  paper: { slug: string; exam: string; subject: string; syllabus: string; year: number; session: string; held_on: string; cke_code: string; minutes: number; formula_sheet: boolean; calculator: boolean; points_total: number; pdf_url: string; marking_url: string; report_url: string };
  groups: Group[];
  tasks: Task[];
};

const data = JSON.parse(readFileSync(TRANSCRIPTION, "utf8")) as Transcription;
if (data.paper.slug !== PAPER_SLUG) throw new Error(`transcription is for ${data.paper.slug}, not ${PAPER_SLUG}`);
const db = devClient();

const must = <R extends { data: unknown; error: { message: string } | null }>(result: R, what: string): NonNullable<R["data"]> => {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  if (result.data === null || result.data === undefined) throw new Error(`${what}: no row`);
  return result.data as NonNullable<R["data"]>;
};
const examId = async (code: string) => must(await db.from("exams").select("id").eq("code", code).single(), `exam ${code}`).id;
const subjectId = async (code: string) => must(await db.from("subjects").select("id").eq("code", code).single(), `subject ${code}`).id;
const syllabusId = async (code: string) => must(await db.from("syllabus_versions").select("id").eq("code", code).single(), `syllabus ${code}`).id;
const topicId = async (key: string) => must(await db.from("topics").select("id").eq("key", key).single(), `topic ${key}`).id;

/** A lossless WebP crop of a figure from the 4× page render, and its content-hashed name part. */
async function crop(region: Region) {
  const scale = SCALE.arkusz;
  const file = join(CACHE, "arkusz", `page-${String(region.page).padStart(2, "0")}.png`);
  const webp = await sharp(file)
    .extract({ left: Math.round(region.x * scale), top: Math.round(region.y * scale), width: Math.round(region.w * scale), height: Math.round(region.h * scale) })
    .webp({ lossless: true })
    .toBuffer({ resolveWithObject: true });
  return { bytes: webp.data, width: webp.info.width, height: webp.info.height, hash: createHash("sha256").update(webp.data).digest("hex").slice(0, 12) };
}

async function upload(path: string, bytes: Buffer) {
  const { error } = await db.storage.from("task-assets").upload(path, bytes, { contentType: "image/webp", upsert: false, cacheControl: "31536000" });
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error(`upload ${path}: ${error.message}`);
  return error ? "kept" : "uploaded";
}

const log: string[] = [];

// ── Paper ────────────────────────────────────────────────────────────────
const p = data.paper;
const paperRow = {
  slug: p.slug,
  exam_id: await examId(p.exam),
  subject_id: await subjectId(p.subject),
  syllabus_version_id: await syllabusId(p.syllabus),
  year: p.year,
  session: p.session as Enums["paper_session"],
  held_on: p.held_on,
  cke_code: p.cke_code,
  minutes: p.minutes,
  formula_sheet: p.formula_sheet,
  calculator: p.calculator,
  points_total: p.points_total,
  pdf_url: p.pdf_url,
  marking_url: p.marking_url,
  report_url: p.report_url,
};
const paperId = must(await db.from("papers").upsert(paperRow, { onConflict: "slug" }).select("id").single(), "paper").id;

// ── Groups and their figures ─────────────────────────────────────────────
const groupIds = new Map<string, string>();
for (const g of data.groups) {
  const row = { paper_id: paperId, label: g.label, intro_md: g.intro_md, source_regions: g.source_regions as Json };
  const id = must(await db.from("task_groups").upsert(row, { onConflict: "paper_id,label" }).select("id").single(), `group ${g.label}`).id;
  groupIds.set(g.label, id);
  for (const f of g.figures) {
    const image = await crop(f.region);
    const path = `${p.slug}/group-${g.label}-${f.position}-${image.hash}.webp`;
    log.push(`group ${g.label} figure ${f.position}: ${await upload(path, image.bytes)} ${path} (${image.width}×${image.height})`);
    must(await db.from("task_group_assets").upsert({ group_id: id, position: f.position, storage_path: path, alt: f.alt, width: image.width, height: image.height }, { onConflict: "group_id,position" }).select("id").single(), `group ${g.label} asset ${f.position}`);
  }
}

// ── Tasks, keys, topics and figures ──────────────────────────────────────
const topicIds = new Map<string, string>();
for (const t of data.tasks) {
  const groupId = t.group ? groupIds.get(t.group) : null;
  if (t.group && !groupId) throw new Error(`task ${t.number}: unknown group ${t.group}`);
  const row = {
    paper_id: paperId,
    group_id: groupId ?? null,
    number: t.number,
    type: t.type as Enums["task_type"],
    content_md: t.content_md,
    choices: t.choices as Json,
    answer_spec: t.answer_spec as Json,
    max_points: t.max_points,
    facility: t.facility,
    source_page: t.regions[0].page,
    source_regions: t.regions as Json,
  };
  const taskId = must(await db.from("tasks").upsert(row, { onConflict: "paper_id,number" }).select("id").single(), `task ${t.number}`).id;

  must(
    await db
      .from("task_solutions")
      .upsert({ task_id: taskId, answer: t.solution.answer as Json, criteria: t.solution.criteria as Json, official_solution_md: t.solution.official_solution_md ?? null }, { onConflict: "task_id" })
      .select("task_id")
      .single(),
    `task ${t.number} solution`,
  );

  // Topic tags are the transcription's suggestion (tagged_by 'ai'); the set is replaced, the first is primary.
  must(await db.from("task_topics").delete().eq("task_id", taskId).select("task_id"), `task ${t.number} old topics`);
  const tags = [];
  for (const [index, key] of t.topics.entries()) {
    if (!topicIds.has(key)) topicIds.set(key, await topicId(key));
    tags.push({ task_id: taskId, topic_id: topicIds.get(key)!, is_primary: index === 0, tagged_by: "ai" });
  }
  must(await db.from("task_topics").insert(tags).select("task_id"), `task ${t.number} topics`);

  for (const f of t.figures ?? []) {
    const image = await crop(f.region);
    const path = `${p.slug}/${t.number}-${f.position}-${image.hash}.webp`;
    log.push(`task ${t.number} figure ${f.position}: ${await upload(path, image.bytes)} ${path} (${image.width}×${image.height})`);
    must(await db.from("task_assets").upsert({ task_id: taskId, position: f.position, storage_path: path, alt: f.alt, width: image.width, height: image.height }, { onConflict: "task_id,position" }).select("id").single(), `task ${t.number} asset ${f.position}`);
  }
}

// ── Report ───────────────────────────────────────────────────────────────
type Counted = "task_solutions" | "task_topics" | "task_assets" | "task_explanations";
const countFor = async (table: Counted, ids: string[]) => (await db.from(table).select("task_id", { count: "exact", head: true }).in("task_id", ids)).count ?? 0;
const tasks = must(await db.from("tasks").select("id, number, status, max_points").eq("paper_id", paperId), "tasks");
const taskIds = tasks.map((t) => t.id);
const groups = [...groupIds.values()];
const sum = tasks.reduce((total, t) => total + t.max_points, 0);
const paperNow = must(await db.from("papers").select("status, points_total").eq("id", paperId).single(), "paper status");

console.log(log.join("\n"));
console.log(
  JSON.stringify(
    {
      paper: { slug: p.slug, status: paperNow.status },
      counts: {
        tasks: tasks.length,
        task_groups: groups.length,
        task_solutions: await countFor("task_solutions", taskIds),
        task_topics: await countFor("task_topics", taskIds),
        task_assets: await countFor("task_assets", taskIds),
        task_group_assets: (await db.from("task_group_assets").select("id", { count: "exact", head: true }).in("group_id", groups)).count ?? 0,
        task_explanations: await countFor("task_explanations", taskIds),
      },
      statuses: tasks.reduce<Record<string, number>>((all, t) => ({ ...all, [t.status]: (all[t.status] ?? 0) + 1 }), {}),
      points: { sum_of_max_points: sum, points_total: paperNow.points_total, equal: sum === paperNow.points_total },
    },
    null,
    2,
  ),
);
if (sum !== paperNow.points_total) process.exitCode = 1;
