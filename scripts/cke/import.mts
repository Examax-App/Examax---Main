/*
 * CKE pilot, steps 3–4 (dev only): takes each figure (the redrawn SVG from
 * paper's figures/ folder when there is one, which must pass
 * checkFigureSvg, else a WebP crop of the page render), uploads it to the
 * private task-assets bucket and writes the transcription into examax-dev.
 *
 *   pnpm cke:import <slug>      e.g. pnpm cke:import matura-2025-05-mat-pp
 *
 * Reads the paper's paper.json in its cache folder (scripts/cke/paths.ts; made by hand from the rendered
 * pages) and the page renders from pnpm cke:fetch. Idempotent: rows are upserted
 * on their readable keys (paper slug; paper + task number; group label;
 * position), figures are content-hashed and an existing object is left alone.
 *
 * Status: rows are created as 'draft' (the column default) and the script never
 * writes status, reviewed_*, published_at, checks or audit_reason, so a re-run
 * can't undo a review. pnpm cke:verify decides what is published automatically;
 * the user decides the rest, in the review tool. Topic tags a human set are kept.
 *
 * Also writes: the paper's documents (from the catalog), CKE's requirements and
 * each task's links to them, Examax's explanations (task_explanations), and for
 * listening groups the recording (private task-audio bucket) and transcript.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, register } from "node:module";
import { join } from "node:path";
import type { Database, Json } from "../../lib/supabase/database.types";

type Enums = Database["public"]["Enums"];

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { SCALE } = await import("./paper");
const { paperPaths } = await import("./paths");
const { devClient } = await import("./env");
const { checkFigureSvg } = await import("../../lib/cke/svg");

// sharp ships with Next.js; resolved through it rather than added as a dependency, so it is typed here for the calls used.
type Sharp = (input: string) => {
  extract(region: { left: number; top: number; width: number; height: number }): SharpOut & { resize(width: number): SharpOut };
};
type SharpOut = { webp(options: { lossless: boolean }): { toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number } }> } };
const sharp = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("sharp") as Sharp;

/** A crop box in PDF points. `doc` names the rendered document ("arkusz", "arkusz-1", "arkusz-2"); without it, the first arkusz. */
type Region = { doc?: string; page: number; x: number; y: number; w: number; h: number };
type Figure = { position: number; region: Region; alt: string };
/**
 * A recording in source/audio/ (CKE's own file name), for a listening group. With `cut`, the group gets only its
 * part (seconds into the recording), which pnpm cke:audio writes to audio/ (scripts/cke/audio.mts).
 */
type Audio = { position: number; file: string; alt: string; cut?: { from: number; to: number } };
type Group = { label: string; intro_md: string; source_regions: Region[]; figures?: Figure[]; audio?: Audio[]; transcript_md?: string };
/** Examax's own help, never CKE's (task_explanations). */
/**
 * `option_mistakes`: a closed task's line per wrong option ({"B": "…"}), shown only for the option chosen; `mistakes`
 * is for open tasks ("Częsty błąd"). `answer` is the key as the explanation's author worked it out: cke:verify checks
 * it against CKE's key and it is never shown (the sheet's Odpowiedź row carries the key).
 */
type Explanation = { hints: [string, string, string]; steps: string[]; mistakes?: string[]; option_mistakes?: Record<string, string>; answer?: string; explanation_md?: string | null; why_md?: string | null; next_time_md?: string | null; tutor_notes?: unknown };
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
  /** CKE's wymagania for the task, by code (the paper's `requirements` list holds their text). */
  requirements?: string[];
  explanation?: Explanation;
  /** The transcriber's level override and its reason: written by pnpm cke:verify, not here (the database sets the default). */
  difficulty?: "easy" | "medium" | "hard";
  difficulty_basis?: string;
};
/** CKE's wymagania as printed in the zasady: the general ones without a parent, the specific ones under theirs. */
type Requirement = { code: string; description: string; parent?: string };
type Transcription = {
  // The documents come from the catalog (scripts/cke/catalog.ts); older transcriptions may still carry pdf_url/marking_url/report_url, which are ignored.
  paper: { slug: string; exam: string; subject: string; syllabus: string; year: number; session: string; held_on: string | null; cke_code: string | null; minutes: number | null; formula_sheet: boolean; calculator: boolean; points_total: number | null };
  requirements?: Requirement[];
  groups: Group[];
  tasks: Task[];
};

const catalogPaper = paperFromArgv("cke:import");
const slug = catalogPaper.slug;
const paths = paperPaths(slug);
const data = JSON.parse(readFileSync(paths.transcription, "utf8")) as Transcription;
// Examax's explanations live beside the transcription (explanations.json, keyed by task number), so CKE's text and
// Examax's own help stay apart; an entry there replaces the transcription's own `explanation`.
if (existsSync(paths.explanations)) {
  const byNumber = JSON.parse(readFileSync(paths.explanations, "utf8")) as Record<string, Explanation>;
  for (const [number, e] of Object.entries(byNumber)) {
    const task = data.tasks.find((t) => t.number === number);
    if (!task) throw new Error(`${paths.explanations}: no task ${number}`);
    task.explanation = e;
  }
}
if (data.paper.slug !== slug) throw new Error(`${paths.transcription} is for ${data.paper.slug}, not ${slug}`);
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

/** The rendered document a region points at: its own `doc`, else the paper's first arkusz. */
const firstArkusz = catalogPaper.documents.arkusz.length > 1 ? "arkusz-1" : "arkusz";
const regionDoc = (region: Region) => region.doc ?? firstArkusz;
/** The file pnpm cke:audio writes for a group's part of a recording. */
const cutName = (file: string, label: string, position: number) => `${file.replace(/\.mp3$/, "")}-group-${pathLabel(label)}-${position}.mp3`;

/** A group label as a storage path part: digits and dots only ("13.1–13.3" → "13.1.13.3"). */
const pathLabel = (label: string) => label.replace(/[^0-9.]+/g, ".").replace(/^\.+|\.+$/g, "");

/** The task-assets bucket's file size limit (2 MiB). */
const ASSET_LIMIT = 2 * 1024 * 1024;

/**
 * A lossless WebP crop of a figure from the 4× page render, and its content-hashed name part. A crop over the bucket's
 * limit (a large full-colour picture) is encoded again, still lossless, at 3× its printed size: the smallest the page
 * shows it at (lib/cke/markdown.tsx draws a figure at a third of its pixels).
 */
async function crop(region: Region) {
  const scale = SCALE.arkusz;
  const file = join(paths.pages(regionDoc(region)), `page-${String(region.page).padStart(2, "0")}.png`);
  const area = () => sharp(file).extract({ left: Math.round(region.x * scale), top: Math.round(region.y * scale), width: Math.round(region.w * scale), height: Math.round(region.h * scale) });
  let webp = await area().webp({ lossless: true }).toBuffer({ resolveWithObject: true });
  if (webp.data.length > ASSET_LIMIT) webp = await area().resize(Math.round(region.w * 3)).webp({ lossless: true }).toBuffer({ resolveWithObject: true });
  if (webp.data.length > ASSET_LIMIT) throw new Error(`figure on page ${region.page} is ${webp.data.length} bytes even at 3×: over the task-assets limit`);
  return { bytes: webp.data, width: webp.info.width, height: webp.info.height, hash: createHash("sha256").update(webp.data).digest("hex").slice(0, 12) };
}

/**
 * A figure's bytes: the redrawn SVG when one exists in the paper's figures/<name>.svg
 * (the PDF's geometry and labels in the app's style; it must pass checkFigureSvg), else the WebP crop.
 */
async function figure(name: string, region: Region) {
  const file = join(paths.figures, `${name}.svg`);
  if (existsSync(file)) {
    const source = readFileSync(file, "utf8");
    const { width, height } = checkFigureSvg(source);
    const bytes = Buffer.from(source, "utf8");
    return { bytes, width, height, hash: createHash("sha256").update(bytes).digest("hex").slice(0, 12), ext: "svg", type: "image/svg+xml" };
  }
  return { ...(await crop(region)), ext: "webp", type: "image/webp" };
}

async function upload(path: string, bytes: Buffer, contentType: string, bucket: "task-assets" | "task-audio" = "task-assets") {
  const { error } = await db.storage.from(bucket).upload(path, bytes, { contentType, upsert: false, cacheControl: "31536000" });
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
  source_kind: catalogPaper.source_kind,
};
const paperId = must(await db.from("papers").upsert(paperRow, { onConflict: "slug" }).select("id").single(), "paper").id;

// ── Its documents, from the catalog (links only; the -WP- recordings are never imported) ──
const docs = catalogPaper.documents;
const many = (kind: string, urls: string[]) => urls.map((url, index) => ({ kind, url, part: urls.length > 1 ? index + 1 : null, sort_order: index + 1 }));
const documentRows = [
  ...many("arkusz", docs.arkusz),
  ...many("zasady", docs.zasady),
  ...many("sprawozdanie", docs.sprawozdanie ? [docs.sprawozdanie] : []),
  ...many("wzory", docs.wzory ? [docs.wzory] : []),
  ...many("transkrypcja", docs.transkrypcja ? [docs.transkrypcja] : []),
  ...many("audio", docs.audio),
].map((row) => ({ ...row, paper_id: paperId, cke_code: row.kind === "arkusz" && row.part === null ? catalogPaper.cke_code : null }));
must(await db.from("paper_documents").upsert(documentRows, { onConflict: "paper_id,kind,part,url" }).select("id"), "paper documents");

// ── CKE's requirements (reference data, verbatim) ────────────────────────
const requirementIds = new Map<string, string>();
const syllabus = await syllabusId(p.syllabus);
const subject = await subjectId(p.subject);
// Parents first, so a specific requirement can point at its general one.
for (const r of [...(data.requirements ?? [])].sort((a, b) => Number(Boolean(a.parent)) - Number(Boolean(b.parent)))) {
  const parentId = r.parent ? requirementIds.get(r.parent) : null;
  if (r.parent && !parentId) throw new Error(`requirement ${r.code}: unknown parent ${r.parent}`);
  const row = { syllabus_version_id: syllabus, subject_id: subject, code: r.code, description: r.description, parent_id: parentId ?? null };
  requirementIds.set(r.code, must(await db.from("requirements").upsert(row, { onConflict: "syllabus_version_id,subject_id,code" }).select("id").single(), `requirement ${r.code}`).id);
}

// ── Groups, their figures, recordings and transcripts ────────────────────
const groupIds = new Map<string, string>();
for (const g of data.groups) {
  const row = { paper_id: paperId, label: g.label, intro_md: g.intro_md, source_regions: g.source_regions as NonNullable<Json> };
  const id = must(await db.from("task_groups").upsert(row, { onConflict: "paper_id,label" }).select("id").single(), `group ${g.label}`).id;
  groupIds.set(g.label, id);
  const label = pathLabel(g.label);
  for (const f of g.figures ?? []) {
    const image = await figure(`group-${label}-${f.position}`, f.region);
    const path = `${p.slug}/group-${label}-${f.position}-${image.hash}.${image.ext}`;
    log.push(`group ${g.label} figure ${f.position}: ${await upload(path, image.bytes, image.type)} ${path} (${image.width}×${image.height})`);
    must(await db.from("task_group_assets").upsert({ group_id: id, position: f.position, kind: "figure", storage_path: path, alt: f.alt, width: image.width, height: image.height }, { onConflict: "group_id,position" }).select("id").single(), `group ${g.label} asset ${f.position}`);
  }
  for (const a of g.audio ?? []) {
    const bytes = readFileSync(a.cut ? join(paths.cuts, cutName(a.file, g.label, a.position)) : join(paths.audio, a.file));
    const path = `${p.slug}/group-${label}-${a.position}-${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.mp3`;
    log.push(`group ${g.label} audio ${a.position}: ${await upload(path, bytes, "audio/mpeg", "task-audio")} ${path}`);
    must(await db.from("task_group_assets").upsert({ group_id: id, position: a.position, kind: "audio", storage_path: path, alt: a.alt, width: null, height: null }, { onConflict: "group_id,position" }).select("id").single(), `group ${g.label} audio ${a.position}`);
  }
  if (g.transcript_md) {
    must(await db.from("task_group_transcripts").upsert({ group_id: id, transcript_md: g.transcript_md }, { onConflict: "group_id" }).select("group_id").single(), `group ${g.label} transcript`);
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
    source_regions: t.regions as NonNullable<Json>,
  };
  const taskId = must(await db.from("tasks").upsert(row, { onConflict: "paper_id,number" }).select("id").single(), `task ${t.number}`).id;

  must(
    await db
      .from("task_solutions")
      .upsert({ task_id: taskId, answer: t.solution.answer as NonNullable<Json>, criteria: t.solution.criteria as Json, official_solution_md: t.solution.official_solution_md ?? null }, { onConflict: "task_id" })
      .select("task_id")
      .single(),
    `task ${t.number} solution`,
  );

  // Topic tags are the transcription's suggestion (tagged_by 'ai'); the set is replaced, the first is primary.
  // A set a human has tagged is left alone.
  const humanTags = must(await db.from("task_topics").select("topic_id").eq("task_id", taskId).eq("tagged_by", "human"), `task ${t.number} human topics`);
  if (humanTags.length === 0) {
    must(await db.from("task_topics").delete().eq("task_id", taskId).select("task_id"), `task ${t.number} old topics`);
    const tags = [];
    for (const [index, key] of t.topics.entries()) {
      if (!topicIds.has(key)) topicIds.set(key, await topicId(key));
      tags.push({ task_id: taskId, topic_id: topicIds.get(key)!, is_primary: index === 0, tagged_by: "ai" });
    }
    must(await db.from("task_topics").insert(tags).select("task_id"), `task ${t.number} topics`);
  }

  // CKE's requirements for the task: the set is replaced.
  must(await db.from("task_requirements").delete().eq("task_id", taskId).select("task_id"), `task ${t.number} old requirements`);
  const requirementRows = (t.requirements ?? []).map((code) => {
    const requirementId = requirementIds.get(code);
    if (!requirementId) throw new Error(`task ${t.number}: requirement ${code} is not in the paper's requirements`);
    return { task_id: taskId, requirement_id: requirementId };
  });
  if (requirementRows.length) must(await db.from("task_requirements").insert(requirementRows).select("task_id"), `task ${t.number} requirements`);

  // Examax's help. The status is never written here: a new row starts as draft and cke:verify publishes it.
  if (t.explanation) {
    const e = t.explanation;
    must(
      await db
        .from("task_explanations")
        .upsert(
          { task_id: taskId, hints: e.hints, steps: e.steps, mistakes: e.mistakes ?? [], option_mistakes: e.option_mistakes ?? {}, explanation_md: e.explanation_md ?? null, why_md: e.why_md ?? null, next_time_md: e.next_time_md ?? null, tutor_notes: (e.tutor_notes ?? null) as Json, written_by: "examax" },
          { onConflict: "task_id" },
        )
        .select("task_id")
        .single(),
      `task ${t.number} explanation`,
    );
  }

  for (const f of t.figures ?? []) {
    const image = await figure(`${t.number}-${f.position}`, f.region);
    const path = `${p.slug}/${t.number}-${f.position}-${image.hash}.${image.ext}`;
    log.push(`task ${t.number} figure ${f.position}: ${await upload(path, image.bytes, image.type)} ${path} (${image.width}×${image.height})`);
    must(await db.from("task_assets").upsert({ task_id: taskId, position: f.position, kind: "figure", storage_path: path, alt: f.alt, width: image.width, height: image.height }, { onConflict: "task_id,position" }).select("id").single(), `task ${t.number} asset ${f.position}`);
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
