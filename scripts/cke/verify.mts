/*
 * CKE pipeline, step 5 (dev only): checks every task of an imported paper
 * against the PDF and decides what is published without a human review.
 *
 *   pnpm cke:verify <slug>          checks and writes
 *   pnpm cke:verify <slug> --dry    checks and reports, writes nothing
 *
 * Per task (results go to tasks.checks):
 * - schema       the transcription's fields are complete and well formed
 * - numbering    the task numbers and their points match the PDF's "Zadanie N. (0–k)" headings; a one-task paper without one, its cover
 * - points       the paper's points add up to its total
 * - key          CKE's key has the shape its task type needs and, for closed tasks, equals the
 *                answer printed in the zasady (the first, wersja X / A)
 * - no_leak      the printed answer form (answer_spec) gives nothing of the key away
 * - assets       every asset:N in the text has its figure in the database
 * - facility     CKE's łatwość is present when the paper has a sprawozdanie
 * - text         the PDF's text layer in the task's regions matches the transcription
 *                (prose: Levenshtein ratio ≥ 0.97; maths: character-multiset overlap ≥ 0.90,
 *                because the text layer reorders fractions and exponents)
 * - words        every word of 3+ letters, as a multiset, equals the PDF's
 * - numbers      every digit of the transcription, in reading order, equals the PDF's
 * - figures      each redrawn figure scores ≥ FIGURE_PASS against its crop (scripts/cke/compare.ts);
 *                a WebP crop instead of a redraw goes to the audit list, except an approved photo crop
 *                (`photo: true`, the user's yes of 25 Nov 2026) whose `credit` is printed as text with it
 * - credit       each photo crop's credit line is in the task's (or its group's) text, verbatim; a credit the
 *                arkusz doesn't print ("Źródło: arkusz CKE <symbol>", `credit_added`) is ours and isn't compared
 *                with the PDF
 * - explanation  when Examax's help is written: its last step ends at CKE's key and no hint gives the key away
 *                (a task without one is not held back; the official key and criteria are what publishing needs)
 * - duplicate    the same task (content, choices and key) on another paper → duplicate_of
 *
 * A task that passes everything is published with reviewed_by 'auto-check'; anything else stays
 * a draft with an audit_reason (the user's audit list). A task the user reviewed (reviewed_by set
 * to anything but 'auto-check') is never touched, and the script checks that afterwards.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";
import type { Json } from "../../lib/supabase/database.types";

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperPaths } = await import("./paths");
const { devClient } = await import("./env");
const { figureScore, FIGURE_PASS } = await import("./compare");

type Region = { doc?: string; page: number; x: number; y: number; w: number; h: number };
/**
 * `photo`: an approved crop of a photo, poster or drawing that can't be redrawn (the user's yes, 25 Nov 2026); it passes
 * the figure check when its `credit` line is printed with it. `credit_added`: the arkusz prints no credit, so the line is
 * ours ("Źródło: arkusz CKE <symbol>") and is left out of the comparison with the PDF. `credit_in_crop`: the arkusz prints
 * the credit inside the picture's region, or outside the transcribed regions (a page-foot "Źródło: …"), so the PDF text
 * compared doesn't hold it; the line printed under the crop is left out of the comparison too.
 */
type Figure = { position: number; region: Region; alt: string; photo?: boolean; credit?: string; credit_added?: boolean; credit_in_crop?: boolean };
type Explanation = { hints: string[]; steps: string[]; mistakes?: string[]; option_mistakes?: Record<string, string>; answer?: string };
type Task = {
  number: string;
  group?: string;
  type: string;
  max_points: number;
  facility: number | null;
  regions: Region[];
  content_md: string;
  choices: { key: string; md: string }[] | null;
  answer_spec: Record<string, unknown> | null;
  figures?: Figure[];
  solution: { answer: Record<string, unknown>; criteria: unknown };
  topics: string[];
  explanation?: Explanation;
  /**
   * Decorative pictures left out of the transcription (director, 22 Nov 2026): a photo or drawing that carries no answer
   * and isn't needed to answer the task, with its credit line. Recorded in checks, never shown to the student.
   */
  omitted_images?: Array<{ page: number; region: { x: number; y: number; w: number; h: number; doc?: string }; credit: string | null; reason: string }>;
  /** A true/false table whose labels are printed once, above the rows (English papers: "T F"), not on every row. */
  tf_header?: boolean;
  /** An approved self-marked open answer (essay, written text): published when every check passes, its note kept. */
  self_marked?: boolean;
  /**
   * The options are printed inside a picture (book covers, a card), so the PDF has no text layer for them: they are
   * transcribed from the picture, left out of the comparison with the PDF and recorded as read by eye.
   */
  image_text?: boolean;
  /** The transcriber's own doubt: always sends the task to the audit list. */
  audit?: string;
  /** The transcriber's level when the default (private.default_difficulty) is wrong, with a one-line reason. Never audited. */
  difficulty?: "easy" | "medium" | "hard";
  difficulty_basis?: string;
};
type Group = { label: string; intro_md: string; source_regions: Region[]; figures?: Figure[]; audio?: { position: number; file: string; cut?: { from: number; to: number } }[] };
type Transcription = { paper: { slug: string; points_total: number | null }; groups: Group[]; tasks: Task[] };
type Line = { text: string; x: number; y: number; w: number; h: number };
type Page = { page: number; lines: Line[] };

const catalogPaper = paperFromArgv("cke:verify");
const paths = paperPaths(catalogPaper.slug);
const data = JSON.parse(readFileSync(paths.transcription, "utf8")) as Transcription;
// Examax's explanations beside the transcription (the same merge as cke:import).
if (existsSync(paths.explanations)) {
  const byNumber = JSON.parse(readFileSync(paths.explanations, "utf8")) as Record<string, Explanation>;
  for (const [number, e] of Object.entries(byNumber)) {
    const task = data.tasks.find((t) => t.number === number);
    if (task) task.explanation = e;
  }
}
// A difficulty override needs its level and a one-line reason; a malformed one stops the run (it is not an audit item).
for (const t of data.tasks) {
  if (t.difficulty === undefined && t.difficulty_basis === undefined) continue;
  if (!["easy", "medium", "hard"].includes(t.difficulty ?? "") || !t.difficulty_basis?.trim() || /\n/.test(t.difficulty_basis)) {
    throw new Error(`task ${t.number}: a difficulty override needs difficulty (easy|medium|hard) and a one-line difficulty_basis`);
  }
}
const db = devClient();
const firstArkusz = catalogPaper.documents.arkusz.length > 1 ? "arkusz-1" : "arkusz";
const docOf = (region: Region) => region.doc ?? firstArkusz;
const maths = catalogPaper.subject === "math";
const dry = process.argv.includes("--dry");

// ── Text helpers ─────────────────────────────────────────────────────────
const pageCache = new Map<string, Page[]>();
const pagesOf = (doc: string) => {
  if (!pageCache.has(doc)) pageCache.set(doc, JSON.parse(readFileSync(join(paths.pages(doc), "pages.json"), "utf8")));
  return pageCache.get(doc)!;
};
const inside = (line: Line, r: Region) => {
  const cx = line.x + line.w / 2;
  const cy = line.y + line.h / 2;
  return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
};
/** The PDF's text in the regions, without the task heading and without labels inside figures. */
function pdfText(regions: Region[], figures: Figure[] = [], number?: string) {
  // The score box's label in the margin ("22.") can share the task's last text line in the PDF's text layer; it is the
  // task's own number, never its content, so it is dropped from the end of a line.
  // Only the task's last line (the lowest line of its last region) is stripped: an earlier line ending in the same
  // number ("C. … mniejsza od 8." in e8-2022 zad. 8) is content.
  const margin = number ? new RegExp(`\\s${number.replace(/\./g, "\\.")}\\.$`) : null;
  const perRegion = regions.map((r) =>
    pagesOf(docOf(r))[r.page - 1].lines.filter(
      (l) => inside(l, r) && !/^Zadanie \d+(\.\d+)*\.( \(0–\d+\)|$)/.test(l.text.trim()) && !figures.some((f) => docOf(f.region) === docOf(r) && f.region.page === r.page && inside(l, f.region)),
    ),
  );
  const lastLine = (perRegion.at(-1) ?? []).reduce<(typeof perRegion)[number][number] | undefined>((low, l) => (!low || l.y > low.y ? l : low), undefined);
  return perRegion
    .flat()
    // Some arkusze set |KL| with U+01C0 (ǀ, a letter), not a vertical bar: read it as the bar.
    .map((l) => (margin && l === lastLine ? l.text.trim().replace(margin, "") : l.text).replace(/ǀ/g, "|"))
    .join(" ");
}
/** The text without the credit lines the PDF comparison can't see: ours (`credit_added`) and those inside a crop (`credit_in_crop`). */
function withoutAddedCredits(md: string, figures: Figure[] = []) {
  return figures.filter((f) => (f.credit_added || f.credit_in_crop) && f.credit).reduce((text, f) => text.split(f.credit!).join(" "), md);
}

/** Markdown + LaTeX down to the characters a reader sees. */
function plain(md: string) {
  return md
    .replace(/!\[[^\]]*\]\(asset:\d+\)/g, " ")
    .replace(/<\/?[iu]>/g, "")
    .replace(/\\(?:begin|end)\{[a-zA-Z*]+\}/g, " ")
    .replace(/\\(?:text|mathrm|mathbf|boldsymbol|operatorname)\{([^}]*)\}/g, "$1")
    .replace(/\\(sin|cos|tan|cot|log|ln)(?![a-zA-Z])/g, " $1 ")
    .replace(/\\(?:frac|dfrac|tfrac)/g, " ")
    .replace(/\\(?:cdot|times)/g, "·")
    .replace(/\\(?:ldots|dots)/g, "…")
    .replace(/\\(?:alpha)/g, "α").replace(/\\beta/g, "β").replace(/\\gamma/g, "γ").replace(/\\delta/g, "δ")
    .replace(/\\circ/g, "°")
    .replace(/\\(?:sqrt)/g, "√")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}$*_^\\|]/g, " ");
}
const normal = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
function levenshteinRatio(a: string, b: string) {
  if (!a.length && !b.length) return 1;
  let prev = new Uint32Array(b.length + 1).map((_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Uint32Array(b.length + 1);
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}
function multisetOverlap(a: string, b: string) {
  const count = (s: string) => [...s].reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map<string, number>());
  const ca = count(a);
  const cb = count(b);
  let shared = 0;
  for (const [c, n] of ca) shared += Math.min(n, cb.get(c) ?? 0);
  return shared / Math.max(a.length, b.length, 1);
}
const TEXT_PASS = maths ? 0.9 : 0.97;
const similarity = (expected: string, printed: string) => (maths ? multisetOverlap(normal(expected), normal(printed)) : levenshteinRatio(normal(expected), normal(printed)));
/** What a task prints: its text and, for closed tasks, the option letters with their options. */
/** An option that is only an approved photo crop: its letter is printed with the pictures, outside the task's text. */
function pictureOnly(t: Task, md: string) {
  const only = md.trim().match(/^!\[[^\]]*\]\(asset:(\d+)\)$/);
  return !!only && !!t.figures?.find((f) => f.position === Number(only[1]))?.photo;
}

function expectedText(t: Task) {
  // A true/false table prints its labels on every row (P F), or, with `tf_header`, once above the rows (English: T F).
  const tfLabels = ((t.answer_spec?.labels as string[] | undefined) ?? ["P", "F"]).join(" ");
  const options = t.type === "true_false" && t.tf_header
    ? `${tfLabels} ${(t.choices ?? []).map((c) => plain(c.md)).join(" ")}`
    : t.image_text
      ? "" // the options and their letters are printed inside the picture
      : (t.choices ?? []).map((c) => (t.type === "true_false" ? `${plain(c.md)} ${tfLabels}` : (pictureOnly(t, c.md) ? "" : `${c.key} ${plain(c.md)}`))).join(" ");
  // A match task's printed boxes: their labels when the PDF numbers them in an answer table ("1.1." … "1.5."; a label the
  // text already carries, as in "4.1." over a paragraph, is not printed twice), else the options per box ("A B", "C D").
  // A numbered reason ("ponieważ 1. … 2. … 3.") is printed once, with its text, so its numbers are not counted again.
  const gapBoxes = t.type === "match" ? (t.answer_spec?.gaps as { label: string | null; options: string[] }[] | undefined)?.map((g) => (g.label ? (plain(t.content_md).includes(g.label) ? "" : g.label) : g.options.filter((o) => !/^\d+$/.test(o)).join(" "))).join(" ") ?? "" : "";
  return `${plain(withoutAddedCredits(t.content_md, t.figures))} ${gapBoxes} ${options}`;
}

// ── Key helpers ──────────────────────────────────────────────────────────
/** CKE's key has the shape its type needs (the student-side rule is private.valid_answer). */
function keyValid(type: string, a: Record<string, unknown>) {
  const list = (k: string, kind: string) => Array.isArray(a[k]) && (a[k] as unknown[]).length >= 1 && (a[k] as unknown[]).every((v) => typeof v === kind);
  switch (type) {
    case "closed_single": return typeof a.choice === "string" && /^[A-Z0-9]{1,4}$/.test(a.choice);
    case "closed_multi": return list("choices", "string");
    case "true_false": return list("statements", "boolean");
    case "match": return list("gaps", "string");
    case "numeric": return list("values", "number");
    case "open_short": case "open_long": return typeof a.model === "string" && a.model.length > 0;
    default: return false;
  }
}
/** The key as the final step states it: "Odpowiedź: B." / "A, C." / "P, F." / the numbers. */
function keyWords(type: string, a: Record<string, unknown>): string[] {
  switch (type) {
    case "closed_single": return [String(a.choice)];
    case "closed_multi": return (a.choices as string[]).map(String);
    case "true_false": return [(a.statements as boolean[]).map((s) => (s ? "P" : "F")).join(", ")];
    case "match": return [(a.gaps as string[]).join(", ")];
    case "numeric": return (a.values as number[]).map((v) => String(v).replace(".", ","));
    default: return [...String(a.model).matchAll(/\d+(?:[.,{}]+\d+)*/g)].map((m) => m[0].replace(/[{}]/g, ""));
  }
}
const ALLOWED_SPEC_KEYS = new Set(["form", "labels", "blanks", "gaps", "label", "options", "unit", "boxes"]);

// ── Load what the database holds for the paper ───────────────────────────
const must = <R extends { data: unknown; error: { message: string } | null }>(result: R, what: string): NonNullable<R["data"]> => {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  if (result.data === null || result.data === undefined) throw new Error(`${what}: no row`);
  return result.data as NonNullable<R["data"]>;
};
const paperRow = must(await db.from("papers").select("id, status, source_kind, held_on, year").eq("slug", catalogPaper.slug).single(), "paper (import it first)");
const rows = must(
  await db.from("tasks").select("id, number, status, reviewed_by, reviewed_at, published_at, duplicate_of, task_assets(position), task_solutions(answer), task_explanations(task_id)").eq("paper_id", paperRow.id),
  "tasks",
);
const byNumber = new Map(rows.map((r) => [r.number, r]));
const human = (r: { reviewed_by: string | null }) => r.reviewed_by !== null && r.reviewed_by !== "auto-check";
const before = JSON.stringify(rows.filter(human).map((r) => [r.id, r.status, r.reviewed_by, r.reviewed_at, r.published_at]));

// ── Paper-level checks ───────────────────────────────────────────────────
const headings = new Map<string, number>();
for (const doc of catalogPaper.documents.arkusz.map((_, i, all) => (all.length > 1 ? `arkusz-${i + 1}` : "arkusz"))) {
  for (const page of pagesOf(doc)) for (const line of page.lines) {
    const m = line.text.match(/^Zadanie (\d+(?:\.\d+)*)\. \(0–(\d+)\)/);
    if (m) headings.set(m[1], Number(m[2]));
  }
}
const pointsOf = (number: string) => data.tasks.filter((t) => t.number === number || t.number.startsWith(`${number}.`)).reduce((sum, t) => sum + t.max_points, 0);
const sum = data.tasks.reduce((total, t) => total + t.max_points, 0);
const pointsOk = data.paper.points_total === null || sum === data.paper.points_total;
// The cover of each arkusz prints its points ("… DO UZYSKANIA: 30", "… ZA ARKUSZ 2. (WYPRACOWANIE): 35"); the paper's total is their sum.
const coverPoints = (() => {
  const found = catalogPaper.documents.arkusz.map((_, i, all) => {
    const cover = pagesOf(all.length > 1 ? `arkusz-${i + 1}` : "arkusz")[0].lines.map((l) => l.text).join(" ");
    return cover.match(/LICZBA PUNKTÓW DO UZYSKANIA[^:]*:\s*(\d+)/)?.[1];
  });
  return found.every((n) => n !== undefined) ? found.reduce((total, n) => total + Number(n), 0) : null;
})();

// CKE's printed key for each closed task, read from the zasady's text layer: after "Rozwiązanie" the
// first answer (wersja X / A), e.g. "A", "PP", "AC". A task whose key cannot be found there is reported, not failed.
const zasadyDocs = catalogPaper.documents.zasady.map((_, i, all) => (all.length > 1 ? `zasady-${i + 1}` : "zasady"));
const printedKeys = new Map<string, string>();
for (const doc of zasadyDocs) {
  if (!existsSync(join(paths.pages(doc), "pages.json"))) continue;
  const text = pagesOf(doc).flatMap((p) => p.lines.map((l) => l.text)).join("\n");
  for (const section of text.split(/\n(?=Zadanie \d+(?:\.\d+)*\. \(0–\d+\))/)) {
    const head = section.match(/^Zadanie (\d+(?:\.\d+)*)\./);
    const after = section.match(/Rozwiązanie[^\n]*\n([A-ZPF]{1,6})(?:\s|$)/);
    if (head && after) printedKeys.set(head[1], after[1]);
  }
}
// Papers whose zasady print the key as a table per version ("Wersja arkusza A B", e.g. matura English): an item's
// label ("1.1.") and its row's letters ("E B") sit at nearly the same height (rows are ~30 pt apart; the nearest within 10 pt). The arkusz's version picks the column.
const versionColumn = catalogPaper.documents.arkusz.some((url) => /-B-\d{4}-arkusz/.test(url)) ? 1 : 0;
const itemKeys = new Map<string, string>();
for (const doc of zasadyDocs) {
  if (!existsSync(join(paths.pages(doc), "pages.json"))) continue;
  for (const page of pagesOf(doc)) {
    const rows = page.lines.map((l) => ({ y: l.y, pair: l.text.trim().match(/(?:^|\s)([A-H]) ([A-H])$/) })).filter((r) => r.pair);
    for (const l of page.lines) {
      const label = l.text.trim().match(/^(\d+\.\d+)\.(\s|$)/)?.[1];
      // A pair printed on the label's own line ("12.4. A A") is that item's row, whatever lies nearest.
      const own = l.text.trim().match(/(?:^|\s)([A-H]) ([A-H])$/);
      const row = label && (own ? { y: l.y, pair: own } : rows.filter((r) => Math.abs(r.y - l.y) <= 10).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0]);
      if (label && row && !itemKeys.has(label)) itemKeys.set(label, row.pair![1 + versionColumn]);
    }
  }
}
/** The key as the zasady's table prints it, for a task or for the items a match task's gaps stand for. */
function tableKey(t: Task) {
  if (t.type === "closed_single") return itemKeys.get(t.number);
  if (t.type === "match") {
    const labels = (t.answer_spec?.gaps as { label: string | null }[] | undefined)?.map((g) => g.label?.replace(/\.$/, ""));
    const letters = labels?.map((label) => (label ? itemKeys.get(label) : undefined));
    return letters && letters.every(Boolean) ? letters.join("") : undefined;
  }
  return undefined;
}
const keyAsPrinted = (type: string, a: Record<string, unknown>) =>
  type === "closed_single" ? String(a.choice) : type === "true_false" ? (a.statements as boolean[]).map((v) => (v ? "P" : "F")).join("") : type === "match" ? (a.gaps as string[]).join("") : type === "closed_multi" ? (a.choices as string[]).join("") : null;

// Every task of every other paper, for the duplicate check (the bank is a few thousand rows).
const others = must(await db.from("tasks").select("id, number, content_md, choices, paper_id, duplicate_of, papers(slug, source_kind, held_on, year), task_solutions(answer)").neq("paper_id", paperRow.id), "other tasks");
const fingerprint = (content: string, choices: unknown) => createHash("sha256").update(normal(plain(content)) + "|" + normal(plain(JSON.stringify(choices ?? [])))).digest("hex");
const sameKey = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rank = (p: { source_kind: string; held_on: string | null; year: number }) => [p.source_kind === "exam" ? 0 : 1, p.held_on ?? `${p.year}-12-31`] as const;

// ── Per task ─────────────────────────────────────────────────────────────
type Result = { ok: boolean; detail?: string };

// A shared text (the reading texts of a group) is checked as a task's text is: prose, every word, every digit.
// Its result goes on each task of the group, so a wrong word in the shared text keeps all of them off the bank.
const groupResults = new Map<string, Result>();
for (const g of data.groups) {
  // A group that only carries a recording (its task holds all the printed text): nothing printed to compare.
  if (!g.intro_md.trim() && !g.figures?.length) {
    groupResults.set(g.label, { ok: true, detail: "recording only" });
    continue;
  }
  const printed = pdfText(g.source_regions, g.figures);
  const expected = plain(withoutAddedCredits(g.intro_md, g.figures));
  const score = similarity(expected, printed);
  const words = (text: string) => (text.normalize("NFKC").toLowerCase().match(/\p{L}{3,}/gu) ?? []).sort().join(" ");
  const digits = (text: string) => text.normalize("NFKC").replace(/[^0-9]/g, "");
  const failures = [
    ...(score >= TEXT_PASS ? [] : [`text ${score.toFixed(3)}`]),
    ...(words(expected) === words(printed) ? [] : ["words differ"]),
    ...(digits(expected) === digits(printed) ? [] : [`numbers: transcribed ${digits(expected)} · printed ${digits(printed)}`]),
  ];
  // The group's own figures, scored as a task's are (the import names them group-<label>-<position>).
  const label = g.label.replace(/[^0-9.]+/g, ".").replace(/^\.+|\.+$/g, "");
  for (const f of g.figures ?? []) {
    const svgFile = join(paths.figures, `group-${label}-${f.position}.svg`);
    if (!existsSync(svgFile)) {
      if (!f.photo) failures.push(`figure ${f.position}: crop, not redrawn`);
      else if (!f.credit || !g.intro_md.includes(f.credit)) failures.push(`figure ${f.position}: photo crop without its credit line`);
      continue;
    }
    const png = join(paths.pages(docOf(f.region)), `page-${String(f.region.page).padStart(2, "0")}.png`);
    const { score: s } = await figureScore(readFileSync(svgFile, "utf8"), png, { left: Math.round(f.region.x * 4), top: Math.round(f.region.y * 4), width: Math.round(f.region.w * 4), height: Math.round(f.region.h * 4) });
    if (s < FIGURE_PASS) failures.push(`figure ${f.position}: ${s.toFixed(3)} (≥ ${FIGURE_PASS})`);
  }
  if (process.env.CKE_VERIFY_DEBUG) console.log(`group ${g.label}`, score.toFixed(3), failures.join("; ") || "ok");
  groupResults.set(g.label, { ok: !failures.length, detail: `${score.toFixed(3)}${failures.length ? `; ${failures.join("; ")}` : ""}` });
}
const report: { number: string; points: number; passed: number; total: number; audit: string | null }[] = [];
let touched = 0;
for (const t of data.tasks) {
  const row = byNumber.get(t.number);
  const results: Record<string, Result> = {};
  if (!row) {
    report.push({ number: t.number, points: t.max_points, passed: 0, total: 1, audit: "not imported" });
    continue;
  }
  const key = (row.task_solutions as unknown as { answer: Record<string, unknown> } | null)?.answer ?? t.solution.answer;

  results.schema = { ok: Boolean(t.number && t.type && t.max_points > 0 && t.content_md && t.regions.length && t.topics.length && (!["closed_single", "closed_multi", "true_false", "match"].includes(t.type) || (t.choices && t.choices.length))) };
  const top = t.number.split(".")[0];
  // A paper of one task (the Polish PR wypracowanie) prints no "Zadanie 1. (0–k)" heading; its cover's points stand in.
  const soleTask = headings.size === 0 && data.tasks.length === 1 && coverPoints !== null;
  // A zbiór task without a "(0–k)" heading of its own (E8 „Szybka powtórka” prints none for its maths) has no points to compare: reported, not failed.
  const unscored = paperRow.source_kind === "zbior" && !headings.has(t.number) && !headings.has(top);
  results.numbering = unscored
    ? { ok: true, detail: "the zbiór prints no points" }
    : soleTask
    ? { ok: coverPoints === t.max_points, detail: `the only task; cover ${coverPoints} pkt` }
    : headings.has(t.number) ? { ok: headings.get(t.number) === t.max_points, detail: `PDF (0–${headings.get(t.number)})` } : { ok: headings.get(top) === pointsOf(top), detail: `PDF zadanie ${top}: (0–${headings.get(top) ?? "?"}), transcribed ${pointsOf(top)}` };
  results.points = { ok: pointsOk && (coverPoints === null || coverPoints === sum), detail: `sum ${sum}, total ${data.paper.points_total}${coverPoints !== null ? `, cover ${coverPoints}` : ""}` };
  const asPrinted = keyAsPrinted(t.type, key);
  const zasadyKey = printedKeys.get(t.number) ?? tableKey(t);
  results.key = {
    ok: keyValid(t.type, key) && (asPrinted === null || zasadyKey === undefined || zasadyKey === asPrinted),
    detail: asPrinted === null ? undefined : zasadyKey === undefined ? "not found in the zasady text" : zasadyKey === asPrinted ? `zasady: ${zasadyKey}` : `zasady print ${zasadyKey}, transcribed ${asPrinted}`,
  };
  const specKeys = JSON.stringify(t.answer_spec ?? {}).match(/"([a-z_]+)":/g)?.map((k) => k.slice(1, -2)) ?? [];
  const keyNumbers = t.type === "numeric" ? (key.values as number[]).map(String) : [];
  results.no_leak = { ok: specKeys.every((k) => ALLOWED_SPEC_KEYS.has(k)) && keyNumbers.every((v) => !JSON.stringify(t.answer_spec ?? {}).includes(v)) };
  const referenced = [...(t.content_md + JSON.stringify(t.choices ?? [])).matchAll(/asset:(\d+)/g)].map((m) => Number(m[1]));
  const stored = new Set((row.task_assets as { position: number }[]).map((a) => a.position));
  results.assets = { ok: referenced.every((n) => stored.has(n)), detail: referenced.length ? `asset ${referenced.join(", ")}` : undefined };
  results.facility = { ok: !catalogPaper.documents.sprawozdanie || (t.facility !== null && t.facility >= 0 && t.facility <= 1) };
  // A sub-item prints its own label ("2.1. The woman is talking about"), which the transcription leaves to the task's number:
  // the label is dropped from both sides before comparing.
  const label = /\./.test(t.number) ? new RegExp(`(^|\\s)${t.number.replace(/\./g, "\\.")}\\.(?=\\s|$)`, "g") : null;
  const unlabel = (text: string) => (label ? text.replace(label, " ") : text);
  const printed = unlabel(pdfText(t.regions, t.figures, t.number));
  const expectedFull = unlabel(expectedText(t));
  const score = similarity(expectedFull, printed);
  results.text = { ok: score >= TEXT_PASS, detail: `${score.toFixed(3)} (≥ ${TEXT_PASS})` };
  // Every word of three letters or more, as a multiset: a changed or missing word fails even in maths.
  const wordList = (text: string) => (text.normalize("NFKC").toLowerCase().match(/\p{L}{3,}/gu) ?? []).sort();
  const expectedWords = wordList(expectedFull);
  const printedWords = wordList(printed);
  const missing = printedWords.filter((w, i, all) => all.indexOf(w) === i && printedWords.filter((x) => x === w).length > expectedWords.filter((x) => x === w).length);
  const extra = expectedWords.filter((w, i, all) => all.indexOf(w) === i && expectedWords.filter((x) => x === w).length > printedWords.filter((x) => x === w).length);
  results.words = { ok: !missing.length && !extra.length, detail: missing.length || extra.length ? `printed only: ${missing.join(", ") || "–"}; transcribed only: ${extra.join(", ") || "–"}` : undefined };
  // Every digit, in reading order: a changed number fails even when the rest of the text matches.
  const digits = (text: string) => text.normalize("NFKC").replace(/[^0-9]/g, "");
  const expectedDigits = digits(expectedFull);
  const printedDigits = digits(printed);
  if (t.group) results.group = groupResults.get(t.group) ?? { ok: false, detail: `unknown group ${t.group}` };
  // A stacked fraction's numerator and denominator sit on their own lines, so the PDF's reading order can put a
  // numerator before the text it belongs to ("7" "Liczbę 1" "15 …"). Then the same numbers in another order pass;
  // a changed, missing or extra number still fails.
  const numberList = (text: string) => (text.normalize("NFKC").match(/\d+/g) ?? []).sort().join(" ");
  const sameNumbers = expectedDigits !== printedDigits && numberList(expectedFull) === numberList(printed);
  // An E8 gap task prints each sentence's options (A B, C D) right under it, while the transcription lists the sentences
  // first; with exponents the text layer also runs digits together ("10⁸" → "108"). Then the same digits, as a multiset, pass.
  const sortedDigits = (text: string) => [...text].sort().join("");
  const interleavedGaps = !sameNumbers && t.type === "match" && !!(t.answer_spec?.gaps as { label: string | null }[] | undefined)?.every((g) => !g.label) && sortedDigits(expectedDigits) === sortedDigits(printedDigits);
  // Exponents (a^2, 10^8) and stacked fractions sit on their own baselines, so the text layer splits and reorders their
  // digits ("2 33 2a b" for (2a+3b)(3b-2a), "52 3 / 77 2" for 5/7 − 2/7·(−3/2)): with either in the transcription, the same
  // digits as a multiset pass; a changed digit still fails.
  const exponents = !sameNumbers && !interleavedGaps && /\^|\\[dt]?frac/.test(`${t.content_md} ${JSON.stringify(t.choices ?? [])}`) && sortedDigits(expectedDigits) === sortedDigits(printedDigits);
  results.numbers = {
    ok: expectedDigits === printedDigits || sameNumbers || interleavedGaps || exponents,
    detail: expectedDigits === printedDigits ? undefined : sameNumbers ? "same numbers, PDF order differs (stacked fractions)" : interleavedGaps ? "same digits, options printed under each sentence" : exponents ? "same digits, exponents or fractions set apart in the PDF" : `transcribed ${expectedDigits} · printed ${printedDigits}`,
  };
  if (process.env.CKE_VERIFY_DEBUG) console.log(t.number, `key ${printedKeys.get(t.number) ?? tableKey(t) ?? "–"}`, score.toFixed(3), expectedDigits === printedDigits ? "digits =" : `digits ≠\n  T ${expectedDigits}\n  P ${printedDigits}`);

  const figureDetails: string[] = [];
  let figuresOk = true;
  for (const f of t.figures ?? []) {
    const svgFile = join(paths.figures, `${t.number}-${f.position}.svg`);
    if (!existsSync(svgFile)) {
      if (f.photo) {
        // An approved photo crop: its credit line must be printed with it (in the task, its options or its group's text).
        const shown = `${t.content_md} ${JSON.stringify(t.choices ?? [])} ${data.groups.find((g) => g.label === t.group)?.intro_md ?? ""}`;
        const credited = !!f.credit && shown.includes(f.credit);
        if (!credited) figuresOk = false;
        figureDetails.push(`${f.position}: photo crop, ${credited ? "credit printed" : "credit missing"}`);
        continue;
      }
      figuresOk = false;
      figureDetails.push(`${f.position}: crop, not redrawn`);
      continue;
    }
    const png = join(paths.pages(docOf(f.region)), `page-${String(f.region.page).padStart(2, "0")}.png`);
    const { score: s } = await figureScore(readFileSync(svgFile, "utf8"), png, { left: Math.round(f.region.x * 4), top: Math.round(f.region.y * 4), width: Math.round(f.region.w * 4), height: Math.round(f.region.h * 4) });
    if (s < FIGURE_PASS) figuresOk = false;
    figureDetails.push(`${f.position}: ${s.toFixed(3)}`);
  }
  if (t.figures?.length) results.figures = { ok: figuresOk, detail: `${figureDetails.join("; ")} (≥ ${FIGURE_PASS})` };
  if (t.image_text) results.image_text = { ok: true, detail: "options read from the picture (no text layer), checked by eye" };

  const e = t.explanation;
  const needsHelp = !["open_short", "open_long"].includes(t.type);
  if (e) {
    const words = keyWords(t.type, key);
    // The explanation's own answer (`answer`, never shown; the sheet's Odpowiedź row carries CKE's key) must be CKE's
    // key: for a closed task exactly ("B", "P, F", "A, C"); for an open task it must contain each of the key's numbers.
    // Older explanations still state it as a last step "Odpowiedź: …", which the sheet no longer shows (2026-11-26).
    const last = e.steps.at(-1) ?? "";
    const legacy = last.match(/^Odpowiedź:\s*(.+?)\.?$/)?.[1] ?? null;
    const stated = e.answer ?? legacy;
    const closed = ["closed_single", "closed_multi", "true_false", "match"].includes(t.type);
    // The same number pattern as keyWords: an item label in a model ("3.1. Italy") stays one token ("3.1").
    const tokens = (text: string) => new Set([...(text.replace(/\$|\\[a-z]+/g, " ").matchAll(/\d+(?:[.,{}]+\d+)*/g))].map((m) => m[0].replace(/[{}]/g, "")));
    const endsAtKey =
      (!closed && words.length === 0) ||
      (stated !== null &&
      (closed ? stated.replace(/\s+/g, "") === words.join(", ").replace(/\s+/g, "") : words.every((w) => tokens(stated).has(w))));
    const hintGives = e.hints.some((h) => /Odpowiedź/i.test(h) || (["closed_single", "true_false", "match"].includes(t.type) && words.some((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(h) && w.length > 1)));
    // option_mistakes: closed single-choice tasks only, keyed by an existing wrong option.
    const options = new Set(((t.choices as Array<{ key: string }> | null) ?? []).map((c) => c.key));
    const optionKeys = Object.keys(e.option_mistakes ?? {});
    const badOption = optionKeys.find((k) => t.type !== "closed_single" || !options.has(k) || words.includes(k));
    const problems = [
      !endsAtKey && (stated === null ? "no answer to check against the key" : "the answer does not match the key"),
      hintGives && "a hint gives the key away",
      e.hints.length !== 3 && "not three hints",
      badOption && `option_mistakes["${badOption}"] is not a wrong option of a closed single-choice task`,
    ].filter(Boolean);
    results.explanation = { ok: problems.length === 0, detail: problems.length ? problems.join("; ") : legacy !== null ? "last step states the answer (old form)" : undefined };
  } else results.explanation = { ok: true, detail: needsHelp ? "none yet (Examax's help is not required to publish; CKE's key and criteria are)" : "none (open task)" };

  // Duplicates: the same content and choices with the same key on another paper.
  const mine = fingerprint(t.content_md, t.choices);
  const twins = others.filter((o) => fingerprint(o.content_md, o.choices) === mine);
  let duplicateOf: string | null = null;
  if (twins.length) {
    const matching = twins.filter((o) => sameKey((o.task_solutions as unknown as { answer: unknown } | null)?.answer, key));
    const candidates = [...matching.map((o) => ({ id: o.duplicate_of ?? o.id, p: o.papers as unknown as { source_kind: string; held_on: string | null; year: number } })), { id: row.id, p: paperRow }];
    candidates.sort((a, b) => (rank(a.p)[0] - rank(b.p)[0]) || rank(a.p)[1].localeCompare(rank(b.p)[1]));
    const canonical = candidates[0].id;
    duplicateOf = canonical === row.id ? null : canonical;
    results.duplicate = { ok: matching.length === twins.length, detail: `${twins.length} twin(s) on other papers, ${matching.length} with the same key${duplicateOf ? `; canonical ${duplicateOf}` : "; this is the canonical copy"}` };
  }

  // Topic completeness, a warning only (never an audit item; the transcriber decides): a maths task that talks about
  // percentages, in its text or its group's, should carry a math.liczby.procenty tag.
  const groupText = data.groups.find((g) => g.label === t.group)?.intro_md ?? "";
  const warnings: string[] = [];
  if (catalogPaper.subject === "math" && /%|procent/i.test(t.content_md + groupText) && !t.topics.some((key) => key.startsWith("math.liczby.procenty"))) {
    warnings.push("mentions % or procent but has no math.liczby.procenty tag");
  }
  for (const warning of warnings) console.warn(`task ${t.number}: warning: ${warning}`);
  const failed = Object.entries(results).filter(([, r]) => !r.ok).map(([name, r]) => (r.detail ? `${name}: ${r.detail}` : name));
  const auditReason = [...failed, ...(t.audit ? [`transcriber: ${t.audit}`] : [])].join(" · ") || null;
  // A listening task's recording: which part of CKE's file its group plays (pnpm cke:audio).
  const audioCut = (data.groups.find((g) => g.label === t.group)?.audio ?? []).filter((a) => a.cut).map((a) => ({ position: a.position, source: a.file, from_s: a.cut!.from, to_s: a.cut!.to }));
  const checks = { version: 1, at: new Date().toISOString(), results, figure_scores: figureDetails, facility_source: (t as unknown as { facility_source?: unknown }).facility_source ?? null, ...(audioCut.length ? { audio_cut: audioCut } : {}), ...(t.difficulty_basis ? { difficulty_basis: t.difficulty_basis.trim() } : {}), ...(t.omitted_images?.length ? { omitted_images: t.omitted_images } : {}), ...(warnings.length ? { warnings } : {}) };
  // An override is the level and its reason together; without a reason the database keeps the default (private.default_difficulty).
  const level = t.difficulty ? { difficulty: t.difficulty } : {};

  // --why: each failed check with its detail, for any task (also the ones a human review keeps).
  if (process.argv.includes("--why")) for (const [name, r] of Object.entries(results)) if (!r.ok) console.error(`${t.number} ✗ ${name}${r.detail ? `: ${r.detail}` : ""}`);
  if (dry) {
    report.push({ number: t.number, points: t.max_points, passed: Object.values(results).filter((r) => r.ok).length, total: Object.keys(results).length, audit: human(row) ? "human review kept" : auditReason });
    continue;
  }
  if (human(row)) {
    report.push({ number: t.number, points: t.max_points, passed: Object.values(results).filter((r) => r.ok).length, total: Object.keys(results).length, audit: "human review kept" });
    continue;
  }
  const now = new Date().toISOString();
  // An approved self-marked open answer (essays and written texts, approved 21 Nov 2026): published once every check
  // passes, keeping the transcriber's note as its audit_reason and no reviewer, as the first ones were published by hand.
  const selfMarked = t.self_marked === true && !failed.length;
  const patch = selfMarked
    ? { checks: checks as unknown as Json, ...level, audit_reason: auditReason, status: "published" as const, reviewed_by: null, reviewed_at: null, published_at: row.published_at ?? now, duplicate_of: duplicateOf }
    : auditReason
      ? { checks: checks as unknown as Json, ...level, audit_reason: auditReason, status: "draft" as const, reviewed_by: null, reviewed_at: null, published_at: null, duplicate_of: duplicateOf }
      : { checks: checks as unknown as Json, ...level, audit_reason: null, status: "published" as const, reviewed_by: "auto-check", reviewed_at: now, published_at: row.published_at ?? now, duplicate_of: duplicateOf };
  // The filter is the guard: a row a human reviewed in the meantime is not matched.
  must(await db.from("tasks").update(patch).eq("id", row.id).or("reviewed_by.is.null,reviewed_by.eq.auto-check").select("id"), `task ${t.number} update`);
  if (row.task_explanations) must(await db.from("task_explanations").update({ status: auditReason && !selfMarked ? "draft" : "published" }).eq("task_id", row.id).select("task_id"), `task ${t.number} explanation status`);
  touched++;
  report.push({ number: t.number, points: t.max_points, passed: Object.values(results).filter((r) => r.ok).length, total: Object.keys(results).length, audit: selfMarked ? `published (self-marked) · ${auditReason}` : auditReason });
}

// The paper goes live once it has a published task (it is never unpublished here).
const published = dry ? 0 : await countPublished();
async function countPublished() {
  return must(await db.from("tasks").select("id").eq("paper_id", paperRow.id).eq("status", "published"), "published tasks").length;
}
if (published > 0 && paperRow.status !== "published") must(await db.from("papers").update({ status: "published", published_at: new Date().toISOString() }).eq("id", paperRow.id).select("id"), "paper publish");

// ── The guard: no human review changed ───────────────────────────────────
const after = must(await db.from("tasks").select("id, status, reviewed_by, reviewed_at, published_at").eq("paper_id", paperRow.id), "tasks after");
const afterHuman = JSON.stringify(after.filter(human).map((r) => [r.id, r.status, r.reviewed_by, r.reviewed_at, r.published_at]));
if (afterHuman !== before) {
  console.error("A human review changed during cke:verify. Stopping.");
  process.exit(1);
}

// ── Report ───────────────────────────────────────────────────────────────
const selfMarkedPublished = (r: { audit: string | null }) => !!r.audit?.startsWith("published (self-marked)");
const audited = report.filter((r) => r.audit && r.audit !== "human review kept" && !selfMarkedPublished(r));
console.log(report.map((r) => `${r.number.padEnd(6)} ${String(r.points).padStart(2)} pkt  ${r.passed}/${r.total}  ${r.audit ?? "published (auto-check)"}`).join("\n"));
console.log(
  JSON.stringify(
    {
      paper: catalogPaper.slug,
      tasks: data.tasks.length,
      points: sum,
      published_auto: report.filter((r) => !r.audit).length,
      published_self_marked: report.filter(selfMarkedPublished).length,
      human_kept: report.filter((r) => r.audit === "human review kept").length,
      audit: audited.length,
      touched,
    },
    null,
    2,
  ),
);
