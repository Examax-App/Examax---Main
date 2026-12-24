/*
 * One paper's documents and local files, for the CKE scripts. The papers
 * themselves are in scripts/cke/catalog.ts and the cache layout in
 * scripts/cke/paths.ts. The links are cke.gov.pl's own; the database stores
 * them, never copies (docs/database/SCHEMA.md §3).
 */
import { basename, join } from "node:path";
import type { CatalogPaper } from "./catalog";
import { paperPaths } from "./paths";

/** The pilot paper, Matura maj 2025 matematyka PP, which the review tool opens. */
export const PAPER_SLUG = "matura-2025-05-mat-pp";

type Kind = "arkusz" | "zasady" | "sprawozdanie" | "wzory" | "transkrypcja";

/** Page renders per kind of document, in multiples of PDF points. The arkusz is rendered at 4× (288 dpi), so a figure crop is at least 3× the width it is shown at. */
export const SCALE: Record<Kind, number> = { arkusz: 4, zasady: 2, sprawozdanie: 2, wzory: 2, transkrypcja: 2 };

export type PaperDocument = { name: string; kind: Kind; url: string; file: string; pages: string };
export type AudioFile = { name: string; url: string; file: string };

/**
 * A paper's PDFs under stable local names: "arkusz", "zasady", … for one file,
 * "arkusz-1", "arkusz-2" when a kind has several (Matura polski PP).
 */
export function paperDocuments(paper: CatalogPaper): PaperDocument[] {
  const paths = paperPaths(paper.slug);
  const { arkusz, zasady, sprawozdanie, wzory, transkrypcja } = paper.documents;
  const listed: [Kind, string[]][] = [
    ["arkusz", arkusz],
    ["zasady", zasady],
    ["sprawozdanie", sprawozdanie ? [sprawozdanie] : []],
    ["wzory", wzory ? [wzory] : []],
    ["transkrypcja", transkrypcja ? [transkrypcja] : []],
  ];
  return listed.flatMap(([kind, urls]) =>
    urls.map((url, index) => {
      const name = urls.length === 1 ? kind : `${kind}-${index + 1}`;
      return { name, kind, url, file: join(paths.source, `${name}.pdf`), pages: paths.pages(name) };
    }),
  );
}

/** A paper's recordings, under CKE's own file names in source/audio/. */
export function paperAudio(paper: CatalogPaper): AudioFile[] {
  const paths = paperPaths(paper.slug);
  return paper.documents.audio.map((url) => {
    const name = decodeURIComponent(basename(new URL(url).pathname));
    return { name, url, file: join(paths.audio, name) };
  });
}
