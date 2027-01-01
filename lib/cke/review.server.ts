import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { devClient } from "@/scripts/cke/env";
import { isPaperSlug, paperPaths } from "@/scripts/cke/paths";
import { checkFigureSvg } from "@/lib/cke/svg";
import type { Database, Json } from "@/lib/supabase/database.types";

/*
 * The CKE review tool's server side (docs/database/SCHEMA.md §10). Dev only:
 * it reads examax-dev with the secret key from .env.cke.local (scripts/cke/env,
 * a file Next never loads), and it refuses to run in any other mode. Only the
 * tool's own dev routes (*.dev.tsx, *.dev.ts) import it, and a production
 * build has none, so nothing a student uses can reach it.
 *
 * Status changes are the user's: approve, ask for changes, publish. Nothing
 * here runs on its own.
 */

if (process.env.NODE_ENV !== "development") throw new Error("lib/cke/review.server runs under `next dev` only.");

type Status = Database["public"]["Enums"]["task_status"];
/** A crop box in PDF points; `doc` names the rendered arkusz ("arkusz-1", "arkusz-2") when a paper has parts. */
type Region = { doc?: string; page: number; x: number; y: number; w: number; h: number };

/** A figure, with where it sits in the arkusz (for the review's "Porównaj" overlay) and whether it is a redrawn SVG. */
export type ReviewFigure = { id: string; position: number; alt: string; width: number; height: number; redrawn: boolean; region: Region | null };
export type ReviewTopic = { key: string; name: string; kind: string; primary: boolean };
export type ReviewCriterion = { name: string; points: number | null; description: string };
export type ReviewTask = {
  id: string;
  number: string;
  type: Database["public"]["Enums"]["task_type"];
  status: Status;
  reviewNote: string | null;
  /** Set by pnpm cke:verify: why the task is on the user's audit list. */
  auditReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
  contentMd: string;
  choices: Array<{ key: string; md: string }> | null;
  answerSpec: Json | null;
  maxPoints: number;
  facility: number | null;
  difficulty: string | null;
  sourcePage: number;
  regions: Region[];
  groupId: string | null;
  figures: ReviewFigure[];
  solution: { answer: Json; criteria: ReviewCriterion[]; officialSolutionMd: string | null } | null;
  topics: ReviewTopic[];
};
export type ReviewGroup = { id: string; label: string; introMd: string; regions: Region[]; figures: ReviewFigure[] };
export type ReviewPaper = {
  id: string;
  slug: string;
  status: Status;
  year: number;
  heldOn: string | null;
  exam: { code: string; name: string; level: string | null };
  /** Each arkusz by its rendered name ("arkusz", or "arkusz-1", "arkusz-2"), for links to the right part's page. */
  arkuszUrls: Record<string, string>;
  /** The first arkusz, zasady and sprawozdanie in paper_documents (Arkusz 1 when a paper has parts). */
  pdfUrl: string;
  markingUrl: string | null;
  reportUrl: string | null;
  /** Null for informatory and zbiory, which have no total. */
  pointsTotal: number | null;
};
export type ReviewData = { paper: ReviewPaper; groups: ReviewGroup[]; tasks: ReviewTask[] };

const db = () => devClient();
const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`);
};
const byNumber = (a: { number: string }, b: { number: string }) => {
  const x = a.number.split(".").map(Number);
  const y = b.number.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
  return 0;
};

/** Everything the review page shows for one paper, drafts and keys included. */
/** Where each figure sits in the arkusz, from the paper's paper.json in .cke-cache (scripts/cke/paths.ts): "<task number>:<position>" or "group-<label>:<position>". */
async function figureRegions(slug: string) {
  const regions = new Map<string, Region>();
  try {
    const transcription = JSON.parse(await readFile(join(process.cwd(), paperPaths(slug).transcription), "utf8")) as {
      groups: Array<{ label: string; figures?: Array<{ position: number; region: Region }> }>;
      tasks: Array<{ number: string; figures?: Array<{ position: number; region: Region }> }>;
    };
    for (const group of transcription.groups) for (const f of group.figures ?? []) regions.set(`group-${group.label}:${f.position}`, f.region);
    for (const task of transcription.tasks) for (const f of task.figures ?? []) regions.set(`${task.number}:${f.position}`, f.region);
  } catch {
    // No cached transcription: the figures show without the overlay.
  }
  return regions;
}

export async function loadReview(slug: string): Promise<ReviewData | null> {
  const client = db();
  const { data: paper, error } = await client.from("papers").select("id, slug, status, year, held_on, points_total, exams(code, name, level), paper_documents(kind, part, url, sort_order)").eq("slug", slug).maybeSingle();
  fail("paper", error);
  if (!paper || !paper.exams) return null;
  const firstDocument = (kind: string) =>
    paper.paper_documents
      .filter((d) => d.kind === kind)
      .sort((a, b) => (a.part ?? 0) - (b.part ?? 0) || a.sort_order - b.sort_order)[0]?.url ?? null;
  const pdfUrl = firstDocument("arkusz");
  if (!pdfUrl) throw new Error(`paper ${slug}: no arkusz in paper_documents`);

  const [groups, tasks] = await Promise.all([
    client.from("task_groups").select("id, label, intro_md, source_regions, task_group_assets(id, position, kind, alt, width, height, storage_path)").eq("paper_id", paper.id),
    client
      .from("tasks")
      .select(
        "id, number, type, status, review_note, audit_reason, reviewed_by, reviewed_at, published_at, content_md, choices, answer_spec, max_points, facility, difficulty, source_page, source_regions, group_id, task_assets(id, position, kind, alt, width, height, storage_path), task_solutions(answer, criteria, official_solution_md), task_topics(is_primary, topics(key, name, kind))",
      )
      .eq("paper_id", paper.id),
  ]);
  fail("groups", groups.error);
  fail("tasks", tasks.error);

  // Each figure's place in the arkusz comes from the transcription in .cke-cache (never in the database); without it, no overlay.
  const regions = await figureRegions(slug);
  // Figures only: an audio asset has no size and no crop to compare.
  type AssetRow = { id: string; position: number; kind: string; alt: string; width: number | null; height: number | null; storage_path: string };
  const figures = (owner: string, rows: AssetRow[] | null): ReviewFigure[] =>
    [...(rows ?? [])]
      .filter((row) => row.kind === "figure" && row.width !== null && row.height !== null)
      .sort((a, b) => a.position - b.position)
      .map(({ id, position, alt, width, height, storage_path }) => ({
        id,
        position,
        alt,
        width: width ?? 0,
        height: height ?? 0,
        redrawn: storage_path.endsWith(".svg"),
        region: regions.get(`${owner}:${position}`) ?? null,
      }));
  return {
    paper: {
      id: paper.id,
      slug: paper.slug,
      status: paper.status,
      year: paper.year,
      heldOn: paper.held_on,
      exam: paper.exams,
      pdfUrl,
      arkuszUrls: Object.fromEntries(
        paper.paper_documents
          .filter((d) => d.kind === "arkusz")
          .sort((a, b) => (a.part ?? 0) - (b.part ?? 0))
          .map((d, _, all) => [all.length > 1 ? `arkusz-${d.part}` : "arkusz", d.url]),
      ),
      markingUrl: firstDocument("zasady"),
      reportUrl: firstDocument("sprawozdanie"),
      pointsTotal: paper.points_total,
    },
    groups: (groups.data ?? []).map((g) => ({ id: g.id, label: g.label, introMd: g.intro_md, regions: g.source_regions as Region[], figures: figures(`group-${g.label}`, g.task_group_assets) })),
    tasks: (tasks.data ?? [])
      .map((t) => {
        const solution = Array.isArray(t.task_solutions) ? t.task_solutions[0] : t.task_solutions;
        return {
          id: t.id,
          number: t.number,
          type: t.type,
          status: t.status,
          reviewNote: t.review_note,
          auditReason: t.audit_reason,
          reviewedBy: t.reviewed_by,
          reviewedAt: t.reviewed_at,
          publishedAt: t.published_at,
          contentMd: t.content_md,
          choices: t.choices as ReviewTask["choices"],
          answerSpec: t.answer_spec,
          maxPoints: t.max_points,
          facility: t.facility,
          difficulty: t.difficulty,
          sourcePage: t.source_page,
          regions: t.source_regions as Region[],
          groupId: t.group_id,
          figures: figures(t.number, t.task_assets),
          solution: solution ? { answer: solution.answer, criteria: (solution.criteria ?? []) as ReviewCriterion[], officialSolutionMd: solution.official_solution_md } : null,
          topics: t.task_topics.flatMap((tag) => (tag.topics ? [{ key: tag.topics.key, name: tag.topics.name, kind: tag.topics.kind, primary: tag.is_primary }] : [])),
        };
      })
      .sort(byNumber),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * A figure from the private bucket, if the id is a task's or a group's figure: its bytes and type. A redrawn
 * SVG is checked again (checkFigureSvg) before it is served; one that fails is not served at all.
 */
export async function figure(id: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: "image/svg+xml" | "image/webp" } | null> {
  if (!UUID.test(id)) return null;
  const client = db();
  const [task, group] = await Promise.all([
    client.from("task_assets").select("storage_path").eq("id", id).maybeSingle(),
    client.from("task_group_assets").select("storage_path").eq("id", id).maybeSingle(),
  ]);
  fail("task figure", task.error);
  fail("group figure", group.error);
  const path = task.data?.storage_path ?? group.data?.storage_path;
  if (!path) return null;
  const { data, error } = await client.storage.from("task-assets").download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (!path.endsWith(".svg")) return { bytes, type: "image/webp" };
  try {
    checkFigureSvg(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  return { bytes, type: "image/svg+xml" };
}

/** A rendered arkusz page from the local .cke-cache (never in Storage: CKE PDFs are only linked). `doc` picks the part. */
export async function pageImage(slug: string, page: number, doc: string | null = null) {
  if (!isPaperSlug(slug) || !Number.isInteger(page) || page < 1 || page > 999) return null;
  if (doc !== null && !/^arkusz(-[1-9])?$/.test(doc)) return null;
  const { data, error } = await db().from("papers").select("id").eq("slug", slug).maybeSingle();
  fail("paper", error);
  if (!data) return null;
  try {
    const parts = await db().from("paper_documents").select("id").eq("paper_id", data.id).eq("kind", "arkusz");
    const name = doc ?? ((parts.data?.length ?? 1) > 1 ? "arkusz-1" : "arkusz");
    return await readFile(join(process.cwd(), paperPaths(slug).pages(name), `page-${String(page).padStart(2, "0")}.png`));
  } catch {
    return null;
  }
}

/* ── Status changes (the user's clicks only) ─────────────────────────────── */

const REVIEWER = "Franciszek";

async function moveTask(id: string, from: Status[], patch: Database["public"]["Tables"]["tasks"]["Update"], { unreviewed = false }: { unreviewed?: boolean } = {}) {
  if (!UUID.test(id)) throw new Error("Nieprawidłowe zadanie.");
  let query = db().from("tasks").update(patch).eq("id", id).in("status", from);
  if (unreviewed) query = query.is("reviewed_by", null);
  const { data, error } = await query.select("id");
  fail("task status", error);
  if (!data?.length) throw new Error("To zadanie ma już inny status. Odśwież stronę.");
}

/** Zatwierdź: a draft (or one sent back) becomes reviewed. */
export const approveTask = (id: string) => moveTask(id, ["draft", "needs_changes"], { status: "reviewed", reviewed_by: REVIEWER, reviewed_at: new Date().toISOString(), review_note: null });

/**
 * Zatwierdź on a task published in dev without a review (the user asked for
 * the pilot to be published before checking it): it stays published, and now
 * carries the user's review.
 */
export const approvePublishedTask = (id: string) => moveTask(id, ["published"], { reviewed_by: REVIEWER, reviewed_at: new Date().toISOString(), review_note: null }, { unreviewed: true });

/** Do poprawy: sent back with a note saying what to fix — from a published task too, which then leaves the published set. */
export const requestChanges = (id: string, note: string) => {
  const text = note.trim();
  if (!text || text.length > 2000) throw new Error("Napisz, co poprawić (do 2000 znaków).");
  return moveTask(id, ["draft", "reviewed", "published"], { status: "needs_changes", review_note: text, reviewed_by: REVIEWER, reviewed_at: new Date().toISOString() });
};

/** Opublikuj: only a reviewed task. */
export const publishTask = (id: string) => moveTask(id, ["reviewed"], { status: "published", published_at: new Date().toISOString() });

async function movePaper(id: string, from: Status[], patch: Database["public"]["Tables"]["papers"]["Update"]) {
  if (!UUID.test(id)) throw new Error("Nieprawidłowy arkusz.");
  const { data, error } = await db().from("papers").update(patch).eq("id", id).in("status", from).select("id");
  fail("paper status", error);
  if (!data?.length) throw new Error("Ten arkusz ma już inny status. Odśwież stronę.");
}

export const approvePaper = (id: string) => movePaper(id, ["draft", "needs_changes"], { status: "reviewed" });
export const publishPaper = (id: string) => movePaper(id, ["reviewed"], { status: "published", published_at: new Date().toISOString() });

/** The imported papers, newest first, with how many of their tasks are on the audit list. */
export async function listPapers(): Promise<Array<{ slug: string; tasks: number; audit: number }>> {
  const { data, error } = await db().from("papers").select("slug, year, tasks(audit_reason)").order("year", { ascending: false }).order("slug");
  fail("papers", error);
  return (data ?? []).map((p) => ({ slug: p.slug, tasks: p.tasks.length, audit: p.tasks.filter((t) => t.audit_reason !== null).length }));
}
