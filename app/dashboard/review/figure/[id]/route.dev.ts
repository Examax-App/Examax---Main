import { figure } from "@/lib/cke/review.server";

/*
 * GET /dashboard/review/figure/<asset id> — dev only (route.dev.ts): a task's
 * or a group's figure from the private task-assets bucket, drafts included,
 * read with examax-dev's secret key. Same origin, so the page's CSP needs
 * nothing. A redrawn SVG is checked again before it is served, and carries its
 * own locked-down policy: it may draw, and load or run nothing.
 * Students will get figures through /api/figures/<id> (SCHEMA.md §7), which
 * only serves published ones.
 */

const SVG_POLICY = "default-src 'none'; style-src 'unsafe-inline'";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await figure(id);
  if (!found) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const headers: Record<string, string> = { "Content-Type": found.type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (found.type === "image/svg+xml") headers["Content-Security-Policy"] = SVG_POLICY;
  return new Response(found.bytes, { headers });
}
