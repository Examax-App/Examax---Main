/*
 * CKE pipeline, step 1 (dev only): downloads one paper's official documents
 * from cke.gov.pl into its cache folder (scripts/cke/paths.ts) and renders the
 * PDF pages. Nothing here is committed or uploaded: the database keeps only
 * cke.gov.pl links (paper_documents), never copies.
 *
 *   pnpm cke:fetch <slug>      e.g. pnpm cke:fetch matura-2025-05-mat-pp
 *
 * A file already in source/ is not downloaded again. Writes sources.json (URL,
 * size, sha256, fetch time per file; the time is kept while the file is
 * unchanged) and, per PDF, page PNGs plus each page's text layer with line
 * boxes in PDF points (scripts/cke/render.swift, macOS PDFKit) in pages/<doc>/.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

// The repo's TypeScript modules load through the same hook as scripts/db (extension-less imports).
register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperAudio, paperDocuments, SCALE } = await import("./paper");
const { paperPaths } = await import("./paths");

const USER_AGENT = "examax-cke-fetch";
const paper = paperFromArgv("cke:fetch");
const paths = paperPaths(paper.slug);

type Check = (body: Buffer) => boolean;
const isPdf: Check = (body) => body.subarray(0, 5).toString() === "%PDF-";
// An MP3 starts with an ID3 tag or an MPEG frame sync.
const isMp3: Check = (body) => body.subarray(0, 3).toString() === "ID3" || (body[0] === 0xff && (body[1] & 0xe0) === 0xe0);

async function download(url: string, file: string, check: Check, what: string) {
  if (existsSync(file)) return readFileSync(file);
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (!check(body)) throw new Error(`${url}: not ${what} (${response.headers.get("content-type")})`);
  writeFileSync(file, body);
  await sleep(500); // be gentle with cke.gov.pl
  return body;
}

type Source = { url: string; file: string; bytes: number; sha256: string; fetched_at: string };
const previous: Record<string, Source> = existsSync(paths.sources) ? JSON.parse(readFileSync(paths.sources, "utf8")) : {};
const sources: Record<string, Source> = {};
const record = (name: string, url: string, file: string, body: Buffer) => {
  const sha256 = createHash("sha256").update(body).digest("hex");
  const before = previous[name];
  sources[name] = { url, file, bytes: body.length, sha256, fetched_at: before?.sha256 === sha256 && before.url === url ? before.fetched_at : new Date().toISOString() };
};

mkdirSync(paths.source, { recursive: true });
for (const doc of paperDocuments(paper)) {
  const body = await download(doc.url, doc.file, isPdf, "a PDF");
  record(doc.name, doc.url, doc.file, body);
  execFileSync("swift", ["scripts/cke/render.swift", doc.file, doc.pages, String(SCALE[doc.kind])], { stdio: "inherit" });
}
const audio = paperAudio(paper);
if (audio.length) mkdirSync(paths.audio, { recursive: true });
for (const file of audio) record(`audio/${file.name}`, file.url, file.file, await download(file.url, file.file, isMp3, "an MP3"));

writeFileSync(paths.sources, `${JSON.stringify(sources, null, 2)}\n`);
console.log(`Sources recorded in ${paths.sources}`);
