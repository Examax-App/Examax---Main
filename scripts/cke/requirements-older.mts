/*
 * The requirements stored with the first papers (14 Nov 2026), which scripts/cke/requirements.mts doesn't read: E8 maths
 * 2022-2026 and the basic Matura in English. Their texts are in requirements/older.json, in full from the act that
 * defines them. (Matura Polish is in its own group there, the older rows too.)
 *
 *   node scripts/cke/requirements-older.mts    the list against the acts, examax-dev and each paper.json; writes nothing
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";

register("../db/alias-hook.mjs", import.meta.url);
const { CATALOG } = await import("./catalog");
const { CACHE_ROOT, paperPaths } = await import("./paths");
const { devClient } = await import("./env");

type Row = { list: "e8/math" | "matura-2023/english"; code: string; parent?: string; description: string };
const rows = JSON.parse(readFileSync(new URL("./requirements/older.json", import.meta.url), "utf8")) as Row[];

/** An edition's acts, their pages read by act-text.swift into "older". The basic papers in English share their codes between two. */
const ACTS: Record<string, string[]> = {
  "e8/math 2022": ["2020-2314"], // pp. 20-29
  "e8/math 2024": ["2022-1591"], // pp. 8-14
  "e8/math": ["2024-996"], // pp. 182-193
  "matura-2023/english": ["2022-1246", "2024-1019"], // pp. 20-25 and 48-53
};
/** pp. 21, 22 and 25-27 of Dz.U. 2020 poz. 2314 have no text layer: read from the page by eye. */
const SCANNED = /^2022 (I|II|III|IV|V|XIII|XVI|XVII|XIX|XX|XXI|XXII)\./;
/** Formulas the text layer tears apart, read from the page by eye. */
const FORMULAS = ["IV–VI V.7)"];
/** Left as CKE cut them: the act's examples are drawings, or the two acts word the point differently. */
const CUT = ["e8/math IV–VI XI.5)", "matura-2023/english I.", "matura-2023/english VIII.2)"];
/** CKE's wording of a point that the act of 2022 writes with a slash. */
const WORDED: Record<string, [string, string]> = { "II.3)": ["nadawcy lub autora", "nadawcy/autora"], "III.2)": ["nadawcy lub autora", "nadawcy/autora"] };

let failures = 0;
const check = (ok: boolean, what: string, list: string[] = []) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok ? "" : list.map((line) => `\n         ${line}`).join("")}`);
  if (!ok) failures += 1;
};
const plain = (text: string) =>
  text
    .replace(/\$([^$]*)\$/g, (_, math: string) => math.replace(/\\cdot\b/g, "⋅").replace(/\\le\b/g, "≤").replace(/\\ge\b/g, "≥").replace(/\^\\circ/g, "°").replace(/\\sqrt\b/g, "√").replace(/[{}]/g, ""))
    .normalize("NFKC")
    .replace(/[\s\u00ad\ufeff\ufffc]/g, "")
    .replace(/[·∙]/g, "⋅")
    .replace(/[-−–‐‑]/g, "")
    .replace(/[;.,]+$/, "");

const texts = new Map(
  Object.entries(ACTS).map(([key, acts]) => [key, acts.map((act) => {
    const folder = join(CACHE_ROOT, "regulations", act, "older");
    const files = readdirSync(folder).filter((file) => /^page-\d+\.txt$/.test(file)).sort();
    const lines = files.flatMap((file) => readFileSync(join(folder, file), "utf8").split("\n")).map((line) => line.trim());
    return plain(lines.filter((line) => !/^(– )?\d+( –)?$|^(Strona \d+ z \d+)?Dziennik Ustaw/.test(line)).map((line) => line.replace(/^(?:\d+[.)] )+/, "")).join(" "));
  })] as const),
);
const missing: string[] = [];
const byEye: string[] = [];
for (const { list, code, description } of rows) {
  const name = `${list} ${code}`;
  if (CUT.includes(name)) continue;
  const edition = /^(2022|2024) /.exec(code)?.[1];
  const acts = texts.get(edition ? `${list} ${edition}` : list)!;
  // CKE says "Zdający" where the act of 2024 says "Uczeń"; a point has neither in the act.
  const says = (text: string) => (list === "e8/math" ? [text] : /\)$/.test(code) ? [text.replace(/^Zdający /, "")] : [text, text.replace("Zdający", "Uczeń")]).map(plain);
  const [own, slash] = [description, WORDED[code] && list !== "e8/math" ? description.replace(...WORDED[code]) : description];
  // A heading and its sentence, or an area and its part, stand on two lines of the act.
  if (acts.some((act) => [...says(own), ...says(slash)].some((text) => act.includes(text)))) continue;
  if (SCANNED.test(code) || FORMULAS.includes(code)) byEye.push(code);
  else missing.push(`${name}: ${description}`);
}
check(!missing.length, `${rows.length - CUT.length - byEye.length - missing.length} of ${rows.length} texts stand word for word in their act`, missing);
console.log(`       ${byEye.length} more read from the page by eye: ${byEye.join(", ")}\n       left as CKE cut them: ${CUT.join(", ")}`);
const marked = rows.filter((row) => /\[(…|\.\.\.)\]/.test(row.description) && !CUT.includes(`${row.list} ${row.code}`)).map((row) => row.code);
check(!marked.length, "no other text is cut", marked);

const db = devClient();
const must = <R extends { data: unknown; error: { message: string } | null }>({ data, error }: R, what: string): NonNullable<R["data"]> => {
  if (error || data === null || data === undefined) throw new Error(`${what}: ${error?.message ?? "no data"}`);
  return data as NonNullable<R["data"]>;
};
for (const list of ["e8/math", "matura-2023/english"] as const) {
  const own = rows.filter((row) => row.list === list);
  const [syllabus, subject] = list.split("/");
  const stored = must(await db.from("requirements").select("id, code, description, parent_id, syllabus_versions!inner(code), subjects!inner(code)").eq("syllabus_versions.code", syllabus).eq("subjects.code", subject).limit(1000), list);
  const at = new Map(stored.map((row) => [row.code, row]));
  const codeOf = new Map(stored.map((row) => [row.id, row.code]));
  const off = own.filter((row) => at.get(row.code)?.description !== row.description || (at.get(row.code)?.parent_id ? codeOf.get(at.get(row.code)!.parent_id!) : undefined) !== row.parent).map((row) => row.code);
  check(!off.length, `${list}: the database holds all ${own.length} as listed`, off);

  const papers = CATALOG.map((paper) => paper.slug).filter((slug) => (list === "e8/math" ? /^e8-202[2-6]-05-mat$/ : /^matura-20\d\d-05-ang-pp$/).test(slug) && existsSync(paperPaths(slug).transcription));
  const wrong: string[] = [];
  let links = 0;
  for (const slug of papers) {
    const paper = JSON.parse(readFileSync(paperPaths(slug).transcription, "utf8")) as { requirements: Row[]; tasks: Array<{ number: string; requirements?: string[] }> };
    // The papers of 2023 and 2024 print "nadawcy/autora", as their act does.
    for (const row of paper.requirements) if (at.get(row.code)?.description !== (WORDED[row.code] ? row.description.replace(WORDED[row.code][1], WORDED[row.code][0]) : row.description)) wrong.push(`${slug}: ${row.code}`);
    const { id } = must(await db.from("papers").select("id").eq("slug", slug).single(), slug);
    const tasks = new Map(must(await db.from("tasks").select("number, task_requirements(requirement_id)").eq("paper_id", id), slug).map((task) => [task.number, task.task_requirements.map((link) => codeOf.get(link.requirement_id) ?? "?").sort().join("|")]));
    for (const task of paper.tasks) {
      links += task.requirements?.length ?? 0;
      if (tasks.get(task.number) !== [...(task.requirements ?? [])].sort().join("|")) wrong.push(`${slug} ${task.number}: ${tasks.get(task.number)}`);
    }
  }
  check(!wrong.length, `${list}: each of ${papers.length} paper.json has the same texts and the same ${links} links`, wrong);
}
console.log(failures ? `\n${failures} failed` : "\nall good");
process.exit(failures ? 1 : 0);
