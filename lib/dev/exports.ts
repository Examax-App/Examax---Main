/*
 * The files the dev panel's Eksporty menu offers for download — renders
 * that live in remotion/out/ (gitignored) and never ship with the site.
 * Served by app/api/dev/exports, development only.
 */

export type ExportFile = {
  file: string;
  label: string;
  detail: string;
  type: string;
  /** The script that makes the file, shown while it has not been rendered yet. */
  command: string;
};

export const EXPORTS: ExportFile[] = [
  {
    file: "examax-short.mp4",
    label: "Film na Instagram, TikTok i X",
    detail: "1080 × 1920 · 30 kl./s · 1:30 · H.264 + AAC",
    type: "video/mp4",
    command: "pnpm short:render",
  },
  {
    file: "examax-short-cover.jpg",
    label: "Okładka filmu",
    detail: "1080 × 1920 · JPG",
    type: "image/jpeg",
    command: "pnpm short:cover",
  },
];

/** What the list endpoint reports for each file: its size, or null while it has not been rendered. */
export type ExportStatus = ExportFile & { size: number | null; updatedAt: string | null };
