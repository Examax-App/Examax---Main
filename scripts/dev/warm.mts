/*
 * `pnpm dev:warm` — compiles every dashboard route of a running `next dev` once, one after another (2c, 2 Dec 2026),
 * so the first click on each page doesn't wait for Turbopack. Prints each route's time, the slowest first. `pnpm dev`
 * runs it in the background once the server answers (scripts/dev/run.mjs).
 *
 *   pnpm dev:warm                 http://localhost:3000
 *   pnpm dev:warm --port 3001
 *
 * It asks as the dev tool student (the localhost-only cookie lib/dashboard/data/account.server.ts honours), so the
 * pages render rather than 404. Dynamic routes are asked with a placeholder id: they compile, then answer not found.
 * Development only; it never touches a deployed site.
 */

const portAt = process.argv.indexOf("--port");
const port = portAt > 0 ? Number(process.argv[portAt + 1]) : Number(process.env.PORT ?? 3000);
const base = `http://localhost:${port}`;

const ROUTES = [
  "/dashboard",
  "/dashboard/onboarding",
  "/dashboard/training",
  "/dashboard/training/new",
  "/dashboard/training/discover",
  "/dashboard/training/recommended",
  "/dashboard/training/custom",
  "/dashboard/training/history",
  "/dashboard/training/review",
  "/dashboard/training/scheduled",
  "/dashboard/training/essay",
  "/dashboard/training/agent",
  "/dashboard/training/warm",
  "/dashboard/training/session/warm",
  "/dashboard/simulations",
  "/dashboard/simulations/papers",
  "/dashboard/simulations/history",
  "/dashboard/simulations/start/warm",
  "/dashboard/simulations/attempt/warm",
  "/dashboard/simulations/attempt/warm/report",
  "/dashboard/roadmap",
  "/dashboard/roadmap/chapters",
  "/dashboard/roadmap/completed",
  "/dashboard/roadmap/subjects",
  "/dashboard/roadmap/topics/warm",
  "/dashboard/review",
  "/dashboard/progress",
  "/dashboard/progress/activity",
  "/dashboard/progress/performance",
  "/dashboard/recent",
  "/dashboard/subjects",
  "/dashboard/subjects/math",
  "/dashboard/tutor",
  "/dashboard/tutor/agents",
  "/dashboard/tutor/agents/warm",
  "/dashboard/tutor/chat/warm",
  "/dashboard/tutor/history",
  "/dashboard/tutor/materials",
  "/dashboard/tutor/memory",
  "/dashboard/tutor/routines",
  "/dashboard/settings",
  "/dashboard/settings/appearance",
  "/dashboard/settings/billing",
  "/dashboard/settings/billing/plans",
  "/dashboard/settings/exam",
  "/dashboard/settings/learning",
  "/dashboard/settings/notifications",
  "/dashboard/settings/privacy",
  "/dashboard/settings/security",
  "/dashboard/settings/upgrade",
];

async function up() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await fetch(base, { method: "HEAD" });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  return false;
}

if (!(await up())) {
  console.error(`[warm] nothing answers on ${base}`);
  process.exit(1);
}

const times: Array<{ route: string; ms: number; status: number | string }> = [];
const started = Date.now();
for (const route of ROUTES) {
  const at = Date.now();
  let status: number | string;
  try {
    const response = await fetch(`${base}${route}`, { headers: { cookie: "examax-dev-student=1" }, redirect: "manual", signal: AbortSignal.timeout(120_000) });
    await response.arrayBuffer();
    status = response.status;
  } catch (error) {
    status = error instanceof Error ? error.name : "error";
  }
  times.push({ route, ms: Date.now() - at, status });
}

times.sort((a, b) => b.ms - a.ms);
console.log(`[warm] ${ROUTES.length} routes in ${((Date.now() - started) / 1000).toFixed(1)} s, slowest first:`);
for (const { route, ms, status } of times) console.log(`  ${String(ms).padStart(6)} ms  ${status}  ${route}`);
