/*
 * CKE pilot, step 1 (dev only): downloads the paper's official PDFs from
 * cke.gov.pl into .cke-cache/<slug>/ and renders their pages. Nothing here is
 * committed or uploaded: the database keeps only cke.gov.pl links
 * (papers.pdf_url, marking_url, report_url), never copies.
 *
 *   pnpm cke:fetch
 *
 * Writes sources.json (URL, size, sha256, fetch time per document) and, per
 * document, page PNGs plus each page's text layer with line boxes in PDF
 * points (scripts/cke/render.swift, macOS PDFKit).
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";

// The repo's TypeScript modules load through the same hook as scripts/db (extension-less imports).
register("../db/alias-hook.mjs", import.meta.url);
const { CACHE, DOCUMENTS, SCALE } = await import("./paper");

async function download(url: string, file: string) {
  if (existsSync(file)) return readFileSync(file);
  const response = await fetch(url, { headers: { "user-agent": "Examax CKE review tooling (dev)" } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.subarray(0, 5).toString() !== "%PDF-") throw new Error(`${url}: not a PDF (${response.headers.get("content-type")})`);
  writeFileSync(file, body);
  return body;
}

mkdirSync(CACHE, { recursive: true });
const sources: Record<string, { url: string; file: string; bytes: number; sha256: string; fetched_at: string }> = {};
for (const [name, url] of Object.entries(DOCUMENTS) as [keyof typeof DOCUMENTS, string][]) {
  const file = join(CACHE, `${name}.pdf`);
  const body = await download(url, file);
  sources[name] = { url, file, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex"), fetched_at: new Date().toISOString() };
  execFileSync("swift", ["scripts/cke/render.swift", file, join(CACHE, name), String(SCALE[name])], { stdio: "inherit" });
}
writeFileSync(join(CACHE, "sources.json"), `${JSON.stringify(sources, null, 2)}\n`);
console.log(`Sources recorded in ${join(CACHE, "sources.json")}`);
