/**
 * Pages the site links to but has not built yet. Their links land on the
 * 404 by design (see the footer and navbar), so they are never prefetched —
 * otherwise every page load would quietly fetch a handful of 404s as their
 * links scroll into view. Remove a path here once its page exists.
 */
const UNBUILT_ROUTES = new Set(["/docs", "/help", "/reviews", "/tutors", "/careers"]);

/**
 * Route handlers a link may point at (A1, 7 Dec 2026): /dashboard/enter decides where a signed-in visitor goes and counts
 * each visit against a loop, so a prefetch must never call it. A click is a plain full request.
 */
const HANDLER_ROUTES = new Set(["/dashboard/enter"]);

/** `prefetch` for a Link: off for an unbuilt page or a route handler, Next's default otherwise. */
export function prefetchFor(href: string): false | undefined {
  const path = href.split(/[?#]/)[0];
  return UNBUILT_ROUTES.has(path) || HANDLER_ROUTES.has(path) ? false : undefined;
}
