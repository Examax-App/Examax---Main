/*
 * CKE pipeline, step 3 (dev only): writes each redrawn figure of a paper.
 * Every .cke-cache/…/<slug>/figures/<name>.fig.mjs exports a default FigureSpec
 * (scripts/cke/draw.ts); this writes <name>.svg next to it, checked with the
 * same allowlist the import and the figure route use.
 *
 *   pnpm cke:figures <slug>
 */
import { readdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperPaths } = await import("./paths");
const { drawFigure } = await import("./draw");
const { checkFigureSvg } = await import("../../lib/cke/svg");

const paths = paperPaths(paperFromArgv("cke:figures").slug);
const specs = readdirSync(paths.figures).filter((file) => file.endsWith(".fig.mjs")).sort();
for (const file of specs) {
  const spec = (await import(pathToFileURL(resolve(join(paths.figures, file))).href)).default;
  const svg = drawFigure(spec);
  const { width, height } = checkFigureSvg(svg);
  const out = join(paths.figures, file.replace(/\.fig\.mjs$/, ".svg"));
  writeFileSync(out, svg);
  console.log(`${out} (${width}×${height})`);
}
console.log(`${specs.length} figures`);
