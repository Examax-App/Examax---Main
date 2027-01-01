/**
 * Pages the site links to but has not built yet. Their links land on the
 * 404 by design (see the footer and navbar), so they are never prefetched —
 * otherwise every page load would quietly fetch a handful of 404s as their
 * links scroll into view. Remove a path here once its page exists.
 */
const UNBUILT_ROUTES = new Set(["/help", "/reviews", "/careers"]);

/**
 * Addresses a link may point at that are no page of ours. /dashboard/enter (A1, 7 Dec 2026) decides where a signed-in
 * visitor goes and counts each visit against a loop, so a prefetch must never call it; /docs redirects to the
 * documentation on another site (next.config.ts). A click is a plain full request.
 */
const HANDLER_ROUTES = new Set(["/dashboard/enter", "/docs"]);

/** `prefetch` for a Link: off for an unbuilt page or a route handler, Next's default otherwise. */
export function prefetchFor(href: string): false | undefined {
  const path = href.split(/[?#]/)[0];
  return UNBUILT_ROUTES.has(path) || HANDLER_ROUTES.has(path) ? false : undefined;
}
