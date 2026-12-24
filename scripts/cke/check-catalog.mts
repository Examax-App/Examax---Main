/*
 * Checks every link in the CKE catalog (scripts/cke/catalog.ts) against
 * cke.gov.pl: one request at a time, ~500 ms apart, with a generic
 * User-Agent. Downloads nothing: a HEAD request, or a GET for the first byte
 * when the server refuses HEAD.
 *
 *   pnpm cke:check                 the catalog
 *   pnpm cke:check --candidates    the catalog plus CANDIDATES
 *
 * Prints the number of papers per exam × subject × source kind × session, then every
 * missing or broken document. Exits 1 when a link is broken.
 */
import { register } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

register("../db/alias-hook.mjs", import.meta.url);
const { CANDIDATES, CATALOG } = await import("./catalog");

const USER_AGENT = "examax-cke-fetch";
const EXPECTED = { pdf: /pdf|octet-stream/i, mp3: /audio|mpeg|octet-stream/i } as const;

type Result = { ok: true } | { ok: false; reason: string };

async function probe(url: string): Promise<Result> {
  const kind = url.toLowerCase().endsWith(".mp3") ? "mp3" : "pdf";
  try {
    let response = await fetch(url, { method: "HEAD", headers: { "user-agent": USER_AGENT }, redirect: "follow" });
    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, { headers: { "user-agent": USER_AGENT, range: "bytes=0-0" }, redirect: "follow" });
      await response.body?.cancel();
    }
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` };
    const type = response.headers.get("content-type") ?? "";
    if (!EXPECTED[kind].test(type)) return { ok: false, reason: `unexpected content-type "${type}"` };
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

const problems: string[] = [];
let checked = 0;
async function check(owner: string, label: string, url: string) {
  if (checked++) await sleep(500);
  const result = await probe(url);
  if (!result.ok) problems.push(`${owner}  ${label}: ${result.reason}  ${url}`);
}

// ── Links ────────────────────────────────────────────────────────────────
for (const paper of CATALOG) {
  const { arkusz, zasady, sprawozdanie, wzory, transkrypcja, audio, audio_never_import } = paper.documents;
  const sheet = paper.source_kind !== "informator" && paper.source_kind !== "zbior"; // these print their answers in the same document
  if (!arkusz.length) problems.push(`${paper.slug}  arkusz: missing`);
  if (sheet && !zasady.length) problems.push(`${paper.slug}  zasady: missing`);
  if (paper.source_kind === "exam" && !sprawozdanie) problems.push(`${paper.slug}  sprawozdanie: missing`);
  if (paper.subject === "math" && paper.formula_sheet && !wzory) problems.push(`${paper.slug}  wzory: missing`);
  if (sheet && paper.subject === "english" && !transkrypcja) problems.push(`${paper.slug}  transkrypcja: missing`);
  if (sheet && paper.subject === "english" && !audio.length) problems.push(`${paper.slug}  audio: missing (CKE lists no recording)`);
  for (const [label, urls] of [["arkusz", arkusz], ["zasady", zasady], ["sprawozdanie", sprawozdanie ? [sprawozdanie] : []], ["wzory", wzory ? [wzory] : []], ["transkrypcja", transkrypcja ? [transkrypcja] : []], ["audio", audio], ["audio (never imported)", audio_never_import]] as const) {
    for (const url of urls) await check(paper.slug, label, url);
  }
}
if (process.argv.includes("--candidates")) {
  for (const candidate of CANDIDATES) {
    for (const [label, value] of Object.entries(candidate.documents)) {
      for (const url of Array.isArray(value) ? value : value ? [value] : []) await check(`candidate "${candidate.title}"`, label, url);
    }
  }
}

// ── Counts per exam × subject × source kind × session ────────────────────
const counts = new Map<string, number>();
for (const paper of CATALOG) {
  const key = [paper.exam, paper.subject, paper.source_kind, paper.session].join("\t");
  counts.set(key, (counts.get(key) ?? 0) + 1);
}
const rows = [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => [...key.split("\t"), String(count)]);
const header = ["exam", "subject", "kind", "session", "papers"];
const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
const line = (cells: string[]) => cells.map((cell, i) => cell.padEnd(widths[i])).join("  ");
console.log(line(header));
for (const row of rows) console.log(line(row));
console.log(`\n${CATALOG.length} papers, ${checked} links checked.`);

const missing = problems.filter((p) => p.includes(": missing"));
const broken = problems.filter((p) => !p.includes(": missing"));
console.log(missing.length ? `\nMissing (${missing.length}):\n  ${missing.join("\n  ")}` : "\nMissing: none");
console.log(broken.length ? `\nBroken (${broken.length}):\n  ${broken.join("\n  ")}` : "Broken: none");
if (broken.length) process.exitCode = 1;
