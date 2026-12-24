/*
 * What a production build must not contain (BE2). Runs after every `next build` (package.json) and fails it: the
 * development bridge to examax-dev, the dev tools and scripted tutor, and a secret in what the browser downloads.
 * Also that the dashboard's routes are there with the switch on (NEXT_PUBLIC_DASHBOARD_ENABLED). Prints names and
 * files, never a value it found.
 *
 *   node scripts/build/check.mjs [folder]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.argv[2] ?? ".next";
if (!existsSync(join(root, "BUILD_ID"))) {
  console.error(`[build check] no finished build in ${root}`);
  process.exit(1);
}

/** The development database's project. Only in a build made for it on purpose (the rollout rehearsal, where it plays production). */
const DEV_PROJECT = "nslmrkruladzrcdwjvyp";
const rehearsal = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes(DEV_PROJECT);

/** Anywhere in the build. */
const NEVER = [
  ["the examax-dev bridge", "devBridge.server is for development only"],
  ["the examax-dev environment file", ".env.cke.local"],
  ["the examax-dev variables", "EXAMAX_DEV_SUPABASE"],
  ["the scripted tutor", "Woli krótkie wyjaśnienia, jeden krok naraz."],
  ...(rehearsal ? [] : [["the development database's project", DEV_PROJECT]]),
];
/** In what the browser downloads. */
const NEVER_IN_BROWSER = [
  ["a Supabase secret key", /sb_secret_[A-Za-z0-9_-]{8,}/],
  ["a Stripe secret key", /\b[sr]k_(live|test)_[A-Za-z0-9]{8,}/],
  ["a Stripe webhook secret", /whsec_[A-Za-z0-9+/=]{8,}/],
  ["an AI Gateway key", /vck_[A-Za-z0-9]{8,}/],
  ["a Resend key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/],
];

function* files(folder) {
  if (!existsSync(folder)) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (/\.(m?js|json|html|rsc|body|css|txt|meta)$/.test(entry.name) && !entry.name.endsWith(".nft.json")) yield path;
  }
}

const problems = [];
let read = 0;
for (const part of ["server", "static"])
  for (const path of files(join(root, part))) {
    const text = readFileSync(path, "utf8");
    read++;
    for (const [what, needle] of NEVER) if (text.includes(needle)) problems.push(`${what}: ${relative(root, path)}`);
    // Pages are sent to the browser as well as scripts.
    if (part === "static" || /\.(html|rsc|body)$/.test(path)) for (const [what, pattern] of NEVER_IN_BROWSER) if (pattern.test(text)) problems.push(`${what}: ${relative(root, path)}`);
  }

/** Ordinary files that answer 404 in production by themselves (scripts/build/rehearsal.mts asks them). A new one has to be a route.dev.ts. */
const CLOSED = new Set(["/api/dev/email/[name]/route", "/api/dev/exports/route", "/api/dev/exports/[file]/route"]);
const routes = Object.keys(JSON.parse(readFileSync(join(root, "server", "app-paths-manifest.json"), "utf8")));
for (const route of routes) if (!CLOSED.has(route) && (/^\/(api\/dev|dashboard\/review)\//.test(route) || route.startsWith("/api/dashboard/account/forget"))) problems.push(`a development route: ${route}`);
for (const needed of ["/dashboard/page", "/dashboard/enter/route", "/api/dashboard/me/route", "/api/dashboard/tutor/route", "/api/notify/tick/route", "/t/[code]/route"])
  if (!routes.includes(needed)) problems.push(`missing: ${needed}`);

if (problems.length) {
  console.error(`[build check] refused, ${problems.length} found:\n${problems.slice(0, 40).map((line) => `  ${line}`).join("\n")}`);
  process.exit(1);
}
console.log(`[build check] clean: ${read} files, ${routes.length} routes${rehearsal ? ", built for examax-dev" : ""}`);
