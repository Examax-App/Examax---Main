/*
 * CKE pipeline, requirements (dev only): the marking scheme's tables as cells, from the PDF's own ruled lines. In the
 * English papers one requirement cell stands beside several tasks; only the lines say which.
 *
 *   node scripts/cke/table-cells.mts <slug>…     writes pages/zasady/cells.json for each paper
 *
 * Output: [{ page, cells: [{ x0, y0, x1, y1, text }] }], in PDF points from the top left. Text outside a table is left out.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

register("../db/alias-hook.mjs", import.meta.url);
const { paperPaths } = await import("./paths");
const run = promisify(execFile);
const big = { maxBuffer: 1 << 28 };

type Word = { t: string; x: number; y: number; w: number; h: number };
type Cell = { x0: number; y0: number; x1: number; y1: number; text: string };
type Rule = { at: number; from: number; to: number };

const tools = mkdtempSync(join(tmpdir(), "cke-"));
await Promise.all(["words", "vectors"].map((name) => run("swiftc", ["-O", join(import.meta.dirname, `${name}.swift`), "-o", join(tools, name)])));

/** A table's lines are drawn as thin filled boxes, or as strokes. */
function rules(paths: Array<{ d: string }>): { across: Rule[]; down: Rule[] } {
  const across: Rule[] = [];
  const down: Rule[] = [];
  // One path may hold several lines.
  for (const d of paths.flatMap((path) => path.d.split(/(?=M )/))) {
    if (d.includes("C") || !d.includes("L")) continue;
    const points = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const [x0, x1] = [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0]))];
    const [y0, y1] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))];
    if (y1 - y0 < 1.6 && x1 - x0 > 1.6) across.push({ at: (y0 + y1) / 2, from: x0, to: x1 });
    else if (x1 - x0 < 1.6 && y1 - y0 > 1.6) down.push({ at: (x0 + x1) / 2, from: y0, to: y1 });
  }
  return { across, down };
}

/** A table printed sideways, its lines of text running up the page: turned so that it reads from left to right. */
function upright(words: Word[], { across, down }: ReturnType<typeof rules>): [Word[], ReturnType<typeof rules>] {
  const long = words.filter((word) => word.t.length > 4);
  if (long.filter((word) => word.h > word.w).length <= long.length / 2) return [words, { across, down }];
  const turned = (rule: Rule) => ({ at: -rule.at, from: rule.from, to: rule.to });
  return [
    words.map((word) => ({ t: word.t, x: -(word.y + word.h), y: word.x, w: word.h, h: word.w })),
    { across: down.map((rule) => ({ at: rule.at, from: -rule.to, to: -rule.from })), down: across.map(turned) },
  ];
}

function cells(words: Word[], { across, down }: ReturnType<typeof rules>): Cell[] {
  const found = new Map<string, Cell & { words: Word[] }>();
  for (const word of words) {
    const [x, y] = [word.x + word.w / 2, word.y + word.h / 2];
    const near = (list: Rule[], along: number, at: number) => {
      const own = list.filter((rule) => rule.from - 0.8 <= along && along <= rule.to + 0.8).map((rule) => rule.at);
      return [Math.max(...own.filter((value) => value <= at)), Math.min(...own.filter((value) => value > at))];
    };
    const [x0, x1] = near(down, y, x);
    const [y0, y1] = near(across, x, y);
    if (![x0, x1, y0, y1].every(Number.isFinite)) continue;
    const key = [x0, y0, x1, y1].map((value) => Math.round(value / 2)).join(" ");
    if (!found.has(key)) found.set(key, { x0, y0, x1, y1, text: "", words: [] });
    found.get(key)!.words.push(word);
  }
  return [...found.values()]
    .map(({ words: own, ...cell }) => {
      const lines: Word[][] = [];
      for (const word of own.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
        const line = lines.at(-1);
        if (line && Math.abs(line[0].y + line[0].h / 2 - (word.y + word.h / 2)) < 4) line.push(word);
        else lines.push([word]);
      }
      return { ...cell, text: lines.map((line) => line.sort((a, b) => a.x - b.x).map((word) => word.t).join(" ")).join("\n") };
    })
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

for (const slug of process.argv.slice(2)) {
  const { pages } = paperPaths(slug);
  const pdf = join(pages("zasady"), "..", "..", "source", "zasady.pdf");
  const words = JSON.parse((await run(join(tools, "words"), [pdf], big)).stdout) as Word[][];
  const all: Array<{ page: number; cells: Cell[] }> = [];
  for (let at = 0; at < words.length; at += 8) {
    all.push(
      ...(await Promise.all(
        words.slice(at, at + 8).map(async (own, n) => {
          const page = at + n + 1;
          return { page, cells: cells(...upright(own, rules(JSON.parse((await run(join(tools, "vectors"), [pdf, String(page)], big)).stdout) as Array<{ d: string }>))) };
        }),
      )),
    );
  }
  writeFileSync(join(pages("zasady"), "cells.json"), JSON.stringify(all));
  console.log(`${slug}: ${all.reduce((sum, page) => sum + page.cells.length, 0)} cells on ${all.length} pages`);
}
