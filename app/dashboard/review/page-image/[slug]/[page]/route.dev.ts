import { pageImage } from "@/lib/cke/review.server";

/*
 * GET /dashboard/review/page-image/<paper slug>/<page> — dev only
 * (route.dev.ts): one rendered page of the arkusz from the local .cke-cache
 * (?doc=arkusz-2 for a paper's second part),
 * which the review page crops to a task's source region. CKE PDFs are never
 * stored or served anywhere else.
 */

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; page: string }> }) {
  const { slug, page } = await params;
  const bytes = await pageImage(slug, Number(page), new URL(request.url).searchParams.get("doc"));
  if (!bytes) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
