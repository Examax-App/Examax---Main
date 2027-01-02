"use client";

import { renderWith } from "@/lib/cke/markdown";
import type { Question } from "@/lib/dashboard/bank";
import type { RenderText } from "@/components/dashboard/practice/Question";
import { CkeSource } from "@/components/dashboard/practice/CkeSource";

const figureUrl = (figure: { id: string; url?: string | null }) => figure.url ?? `/api/dashboard/files/${figure.id}`;

/** The addresses of a task's figures, to read them before the task is shown. */
export const figureUrls = (question: Question | null | undefined) => question?.cke?.figures.map(figureUrl) ?? [];

/**
 * How a CKE task's text is drawn in the practice: CKE Markdown (lib/cke/markdown.tsx, the review tool's own
 * renderer) with the task's figures, each served by the dev file route. Undefined for a sample task, which
 * keeps the plain text it has always had. `gap` draws the answer's blanks where the arkusz prints them. The
 * task's material (rendered with `cite`) has the source line under each of its figures.
 */
export function ckeRenderText(question: Question | null | undefined, gap?: (index: number) => React.ReactNode): RenderText | undefined {
  if (!question?.cke) return undefined;
  const figures = Object.fromEntries(question.cke.figures.map((figure) => [figure.position, { id: figure.id, alt: figure.alt, width: figure.width, height: figure.height }]));
  const urls = new Map(question.cke.figures.map((figure) => [figure.id, figureUrl(figure)]));
  return renderWith({ figures, url: (id) => urls.get(id) ?? `/api/dashboard/files/${id}`, gap, credit: <CkeSource question={question} className="text-center" /> });
}
