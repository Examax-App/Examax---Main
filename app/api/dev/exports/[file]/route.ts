import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EXPORTS } from "@/lib/dev/exports";

/*
 * One render from remotion/out/, for the dev panel's Eksporty menu: sent as
 * a download, or inline with `?inline` (the menu's cover thumbnail). Only
 * the files lib/dev/exports.ts lists can be asked for. Development only: a
 * production build answers 404 and never reads the disk.
 */

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const { file } = await params;
  const entry = EXPORTS.find((candidate) => candidate.file === file);
  if (!entry) return new Response("Not found", { status: 404 });

  const location = path.join(process.cwd(), "remotion", "out", entry.file);
  let size: number;
  try {
    size = (await stat(location)).size;
  } catch {
    return new Response(`Not rendered yet — run \`${entry.command}\`.`, { status: 404 });
  }

  const inline = new URL(request.url).searchParams.has("inline");
  const body = Readable.toWeb(createReadStream(location)) as ReadableStream;
  return new Response(body, {
    headers: {
      "content-type": entry.type,
      "content-length": String(size),
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${entry.file}"`,
      "cache-control": "no-store",
    },
  });
}
