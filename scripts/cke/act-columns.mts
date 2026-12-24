/*
 * CKE pipeline, requirements (dev only): an act's pages that set the basic and the extended level side by side. The
 * text layer mixes the two columns; here each is read by place, from the first page to the last.
 *
 *   node scripts/cke/act-columns.mts <act> <folder> <first page> <last page> <x where the right column starts>
 *
 * Writes .cke-cache/regulations/<act>/<folder>/page-01.txt (whole lines: the aims and headings), page-02.txt (the left
 * column) and page-03.txt (the right one).
 */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

register("../db/alias-hook.mjs", import.meta.url);
const { CACHE_ROOT } = await import("./paths");
const run = promisify(execFile);

type Word = { t: string; x: number; y: number; w: number; h: number };
const [act, name, ...numbers] = process.argv.slice(2);
const [first, last, split] = numbers.map(Number);
if (!act || !name || ![first, last, split].every((value) => value > 0)) {
  console.error("usage: node scripts/cke/act-columns.mts <act> <folder> <first page> <last page> <x>");
  process.exit(2);
}
const folder = join(CACHE_ROOT, "regulations", act);
const tool = join(mkdtempSync(join(tmpdir(), "cke-")), "words");
await run("swiftc", ["-O", join(import.meta.dirname, "words.swift"), "-o", tool]);
const pages = JSON.parse((await run(tool, [join(folder, "act.pdf")], { maxBuffer: 1 << 28 })).stdout) as Word[][];

const middle = (word: Word) => word.y + word.h / 2;
const texts: string[][] = [[], [], []];
for (const words of pages.slice(first - 1, last)) {
  const lines: Word[][] = [];
  for (const word of [...words].sort((a, b) => middle(a) - middle(b))) {
    const line = lines.at(-1);
    if (line && Math.abs(middle(line[0]) - middle(word)) < 4) line.push(word);
    else lines.push([word]);
  }
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    const text = (own: Word[]) => own.map((word) => word.t).join(" ");
    if (/^Dziennik Ustaw|^– \d+ –$/.test(text(line))) continue;
    [line, line.filter((word) => word.x < split), line.filter((word) => word.x >= split)].forEach((own, at) => own.length && texts[at].push(text(own)));
  }
}
mkdirSync(join(folder, name), { recursive: true });
texts.forEach((lines, at) => writeFileSync(join(folder, name, `page-0${at + 1}.txt`), `${lines.join("\n")}\n`));
console.log(`${act}/${name}: ${texts.map((lines) => lines.length).join(" + ")} lines from pages ${first}–${last}`);
