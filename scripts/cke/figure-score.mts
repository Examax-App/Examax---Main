/*
 * CKE pipeline, figures (dev only): scores redrawn figures against their PDF crops, as cke:verify does
 * (scripts/cke/compare.ts, pass at FIGURE_PASS), before anything is imported.
 *
 *   pnpm cke:figure-score <slug> [name …]      every figures/<name>.svg, or the ones named
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { register } from "node:module";

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperPaths } = await import("./paths");
const { figureScore, FIGURE_PASS } = await import("./compare");
const { SCALE } = await import("./paper");

const paper = paperFromArgv("cke:figure-score");
const paths = paperPaths(paper.slug);
const only = process.argv.slice(3);
const names = readdirSync(paths.figures)
  .filter((file) => file.endsWith(".fig.mjs"))
  .map((file) => file.replace(/\.fig\.mjs$/, ""))
  .filter((name) => !only.length || only.includes(name))
  .sort();
let failed = 0;
for (const name of names) {
  const spec = (await import(pathToFileURL(join(paths.figures, `${name}.fig.mjs`)).href)).default as { box: [number, number, number, number]; doc?: string; page?: number };
  const page = spec.page ?? Number(/p\. (\d+)/.exec(readFileSync(join(paths.figures, `${name}.fig.mjs`), "utf8"))?.[1]);
  const doc = spec.doc ?? "arkusz";
  const [x, y, w, h] = spec.box;
  const s = SCALE.arkusz;
  const svg = readFileSync(join(paths.figures, `${name}.svg`), "utf8");
  const { score, recall, precision } = await figureScore(svg, join(paths.pages(doc), `page-${String(page).padStart(2, "0")}.png`), { left: Math.round(x * s), top: Math.round(y * s), width: Math.round(w * s), height: Math.round(h * s) });
  const ok = score >= FIGURE_PASS;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok    " : "LOW   "} ${name}  ${score.toFixed(3)}  (recall ${recall.toFixed(2)}, precision ${precision.toFixed(2)})`);
}
console.log(failed ? `\n${failed} under ${FIGURE_PASS}` : `\nAll ${names.length} at or over ${FIGURE_PASS}`);
