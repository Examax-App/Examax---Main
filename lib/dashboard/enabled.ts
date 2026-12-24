/**
 * Whether the dashboard is on: always under `next dev`; in a production build only when it was built with
 * NEXT_PUBLIC_DASHBOARD_ENABLED=true (BE2, 24 Dec 2026). Off, every dashboard page and route is a 404 and the public
 * site is all there is, so building without it is also the emergency stop. Both values are inlined at build time, in the
 * browser's code too: a change takes a new build.
 *
 * Only for "the dashboard is on". A dev tool (the dev student, the sample account, the plan switch, the AI test mode,
 * /api/dev, the review tool) asks NODE_ENV, or `devOnly()` in data/http.ts, and never this.
 */
export const DASHBOARD_ENABLED = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_DASHBOARD_ENABLED === "true";

/** What a production build with the dashboard on can't do without, by name; null when it may go on (next.config.ts). */
export function missingForDashboard(env: Record<string, string | undefined>): string | null {
  if (env.NODE_ENV !== "production" || env.NEXT_PUBLIC_DASHBOARD_ENABLED !== "true") return null;
  // The plans live in the billing store: without it a paying student would stay on Free.
  return ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"].find((name) => !env[name]) ?? (env.BILLING_DB_ENABLED === "true" ? null : "BILLING_DB_ENABLED");
}
