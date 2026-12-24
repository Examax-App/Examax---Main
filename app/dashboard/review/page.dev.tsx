import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewView } from "@/components/dashboard/review/ReviewView";
import { listPapers, loadReview } from "@/lib/cke/review.server";
import { PAPER_SLUG } from "@/scripts/cke/paper";
import { isPaperSlug } from "@/scripts/cke/paths";

/*
 * /dashboard/review — dev only (page.dev.tsx, next.config.ts pageExtensions):
 * the CKE review tool. Each task of an imported paper (?paper=<slug>, the
 * pilot by default) beside its crop from the PDF, as a student will see it,
 * with its key and criteria; ?audit=1 lists only the tasks cke:verify put on
 * the audit list. Only the user approves, sends back or publishes
 * (docs/database/SCHEMA.md §10).
 */

export const metadata: Metadata = { title: "Przegląd zadań CKE" };
export const dynamic = "force-dynamic";

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { task, paper, audit } = await searchParams;
  const slug = typeof paper === "string" && isPaperSlug(paper) ? paper : PAPER_SLUG;
  const [data, papers] = await Promise.all([loadReview(slug), listPapers()]);
  if (!data) notFound();
  const auditOnly = audit === "1";
  const shown = auditOnly ? data.tasks.filter((t) => t.auditReason !== null) : data.tasks;
  const selected = shown.find((t) => t.number === task) ?? shown[0];
  return <ReviewView data={data} papers={papers} auditOnly={auditOnly} selectedId={selected?.id ?? null} />;
}
