/*
 * Where one CKE paper lives in the local cache (gitignored, never committed):
 *
 *   .cke-cache/<e8|matura>/<math|polish|english>/<slug>/
 *     source/        the downloaded documents (arkusz.pdf, zasady.pdf, …) and audio/
 *     pages/<doc>/   page renders and text layers, per document
 *     figures/       the redrawn SVGs
 *     audio/         a listening group's part of CKE's recording, cut by pnpm cke:audio
 *     paper.json     the transcription
 *     explanations.json  Examax's explanations per task number (optional)
 *     sources.json   what was downloaded, when, and each file's sha256
 *
 * The folder follows from the slug alone, so the review tool can find a paper
 * without loading the catalog.
 */
import { join } from "node:path";

export const CACHE_ROOT = ".cke-cache";

// <exam>[-<kind>]-<yyyy>[-<mm>]-<subject>[-<level>]: exam papers carry no kind; dated kinds carry a month; informatory and zbiory don't.
const SLUG = /^(matura|e8)(?:-(probny|diagnostyczny|pokazowy|informator|zbior))?-(\d{4})(?:-(\d{2}))?-(mat|pol|ang)(?:-(pp|pr))?$/;
const SUBJECT = { mat: "math", pol: "polish", ang: "english" } as const;

/**
 * True for a well-formed paper slug, e.g. `matura-2025-05-mat-pp`, `e8-2025-05-mat`,
 * `matura-diagnostyczny-2024-12-mat-pp`, `e8-informator-2025-mat`.
 */
export function isPaperSlug(slug: string) {
  const match = SLUG.exec(slug);
  if (!match) return false;
  const [, exam, kind, , month, , level] = match;
  const undated = kind === "informator" || kind === "zbior";
  return (exam === "matura") === Boolean(level) && undated === !month;
}

/** A paper's cache folder, relative to the repo root. Throws on a malformed slug, so no path is ever built from bad input. */
export function paperDir(slug: string) {
  const match = SLUG.exec(slug);
  if (!match || !isPaperSlug(slug)) throw new Error(`Not a paper slug: ${JSON.stringify(slug)}`);
  return join(CACHE_ROOT, match[1], SUBJECT[match[5] as keyof typeof SUBJECT], slug);
}

export const paperPaths = (slug: string) => {
  const dir = paperDir(slug);
  return {
    dir,
    source: join(dir, "source"),
    audio: join(dir, "source", "audio"),
    pages: (document: string) => join(dir, "pages", document),
    figures: join(dir, "figures"),
    cuts: join(dir, "audio"),
    transcription: join(dir, "paper.json"),
    /** Examax's own explanations, keyed by task number (never CKE's text). */
    explanations: join(dir, "explanations.json"),
    sources: join(dir, "sources.json"),
  };
};
