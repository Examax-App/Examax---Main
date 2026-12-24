/*
 * CKE pipeline, step 3b (dev only): cuts a listening group's part out of CKE's
 * recording. CKE publishes one mp3 for all listening zadania; a group whose
 * audio entry carries `cut: { from, to }` (seconds, chosen in the silence before
 * the next zadanie's announcement) gets only that part, so a student hears only
 * what the group's tasks need. Each part is re-encoded as speech (mono MP3, 64 kbps): the projects'
 * storage is 1 GB, and a 25 MB recording per paper would fill it. The part's length must match its cut
 * within 0.1 s.
 * Needs ffmpeg (Homebrew). Writes <paper>/audio/<CKE name>-group-<label>-<position>.mp3.
 *
 *   pnpm cke:audio <slug>
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperPaths } = await import("./paths");

type Group = { label: string; audio?: { position: number; file: string; cut?: { from: number; to: number } }[] };
const paths = paperPaths(paperFromArgv("cke:audio").slug);
const { groups } = JSON.parse(readFileSync(paths.transcription, "utf8")) as { groups: Group[] };
const pathLabel = (label: string) => label.replace(/[^0-9.]+/g, ".").replace(/^\.+|\.+$/g, "");

mkdirSync(paths.cuts, { recursive: true });
let count = 0;
for (const g of groups) {
  for (const a of g.audio ?? []) {
    if (!a.cut) continue;
    if (!(a.cut.from >= 0 && a.cut.to > a.cut.from)) throw new Error(`group ${g.label}: bad cut ${JSON.stringify(a.cut)}`);
    const out = join(paths.cuts, `${a.file.replace(/\.mp3$/, "")}-group-${pathLabel(g.label)}-${a.position}.mp3`);
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(paths.audio, a.file), "-ss", String(a.cut.from), "-to", String(a.cut.to), "-map", "0:a", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", out]);
    const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim());
    const expected = a.cut.to - a.cut.from;
    if (Math.abs(seconds - expected) > 0.1) throw new Error(`group ${g.label}: part is ${seconds.toFixed(2)} s, the cut is ${expected.toFixed(2)} s`);
    console.log(`${out} (${a.cut.from}–${a.cut.to} s → ${seconds.toFixed(2)} s, ${(statSync(out).size / 1e6).toFixed(1)} MB)`);
    count++;
  }
}
console.log(`${count} cuts`);
