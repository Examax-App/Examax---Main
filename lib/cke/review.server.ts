import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { devClient } from "@/scripts/cke/env";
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
type Region = { page: number; x: number; y: number; w: number; h: number };

export type ReviewFigure = { id: string; position: number; alt: string; width: number; height: number };
export type ReviewTopic = { key: string; name: string; kind: string; primary: boolean };
export type ReviewCriterion = { name: string; points: number | null; description: string };
export type ReviewTask = {
  id: string;
  number: string;
  type: Database["public"]["Enums"]["task_type"];
  status: Status;
  reviewNote: string | null;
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
  pdfUrl: string;
  markingUrl: string | null;
  reportUrl: string | null;
  pointsTotal: number;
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
export async function loadReview(slug: string): Promise<ReviewData | null> {
  const client = db();
  const { data: paper, error } = await client.from("papers").select("id, slug, status, year, held_on, pdf_url, marking_url, report_url, points_total, exams(code, name, level)").eq("slug", slug).maybeSingle();
  fail("paper", error);
  if (!paper || !paper.exams) return null;

  const [groups, tasks] = await Promise.all([
    client.from("task_groups").select("id, label, intro_md, source_regions, task_group_assets(id, position, alt, width, height)").eq("paper_id", paper.id),
    client
      .from("tasks")
      .select(
        "id, number, type, status, review_note, reviewed_by, reviewed_at, published_at, content_md, choices, answer_spec, max_points, facility, difficulty, source_page, source_regions, group_id, task_assets(id, position, alt, width, height), task_solutions(answer, criteria, official_solution_md), task_topics(is_primary, topics(key, name, kind))",
      )
      .eq("paper_id", paper.id),
  ]);
  fail("groups", groups.error);
  fail("tasks", tasks.error);

  const figures = (rows: Array<ReviewFigure> | null) => [...(rows ?? [])].sort((a, b) => a.position - b.position);
  return {
    paper: {
      id: paper.id,
      slug: paper.slug,
      status: paper.status,
      year: paper.year,
      heldOn: paper.held_on,
      exam: paper.exams,
      pdfUrl: paper.pdf_url,
      markingUrl: paper.marking_url,
      reportUrl: paper.report_url,
      pointsTotal: paper.points_total,
    },
    groups: (groups.data ?? []).map((g) => ({ id: g.id, label: g.label, introMd: g.intro_md, regions: g.source_regions as Region[], figures: figures(g.task_group_assets) })),
    tasks: (tasks.data ?? [])
      .map((t) => {
        const solution = Array.isArray(t.task_solutions) ? t.task_solutions[0] : t.task_solutions;
        return {
          id: t.id,
          number: t.number,
          type: t.type,
          status: t.status,
          reviewNote: t.review_note,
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
          figures: figures(t.task_assets),
          solution: solution ? { answer: solution.answer, criteria: (solution.criteria ?? []) as ReviewCriterion[], officialSolutionMd: solution.official_solution_md } : null,
          topics: t.task_topics.flatMap((tag) => (tag.topics ? [{ key: tag.topics.key, name: tag.topics.name, kind: tag.topics.kind, primary: tag.is_primary }] : [])),
        };
      })
      .sort(byNumber),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A figure's bytes from the private bucket, if the id is a task's or a group's figure. */
export async function figureBytes(id: string) {
  if (!UUID.test(id)) return null;
  const client = db();
  const [task, group] = await Promise.all([
    client.from("task_assets").select("storage_path, task_id").eq("id", id).maybeSingle(),
    client.from("task_group_assets").select("storage_path, group_id").eq("id", id).maybeSingle(),
  ]);
  fail("task figure", task.error);
  fail("group figure", group.error);
  const path = task.data?.storage_path ?? group.data?.storage_path;
  if (!path) return null;
  const { data, error } = await client.storage.from("task-assets").download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** A rendered arkusz page from the local .cke-cache (never in Storage: CKE PDFs are only linked). */
export async function pageImage(slug: string, page: number) {
  if (!/^[a-z0-9-]+$/.test(slug) || !Number.isInteger(page) || page < 1 || page > 99) return null;
  const { data, error } = await db().from("papers").select("id").eq("slug", slug).maybeSingle();
  fail("paper", error);
  if (!data) return null;
  try {
    return await readFile(join(process.cwd(), ".cke-cache", slug, "arkusz", `page-${String(page).padStart(2, "0")}.png`));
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
