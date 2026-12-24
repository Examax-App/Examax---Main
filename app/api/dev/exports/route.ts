import { stat } from "node:fs/promises";
import path from "node:path";
import { EXPORTS, type ExportStatus } from "@/lib/dev/exports";

/*
 * The dev panel's Eksporty menu (components/dev/DevTools.tsx): which renders
 * in remotion/out/ exist, and how big they are. Development only: a
 * production build answers 404 and never looks at the disk.
 */

export async function GET() {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });

  const files: ExportStatus[] = await Promise.all(
    EXPORTS.map(async (entry) => {
      try {
        const info = await stat(path.join(process.cwd(), "remotion", "out", entry.file));
        return { ...entry, size: info.size, updatedAt: info.mtime.toISOString() };
      } catch {
        return { ...entry, size: null, updatedAt: null };
      }
    }),
  );
  return Response.json(files, { headers: { "cache-control": "no-store" } });
}
