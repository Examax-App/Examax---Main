// Lets Node load the repo's TypeScript modules for scripts/db: resolves the
// "@/…" path alias (tsconfig) and extension-less relative imports to .ts files.
// Node strips the types itself (22.18+); no build step, no extra dependency.
import { existsSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), "../..");

function candidate(base) {
  for (const suffix of ["", ".ts", "/index.ts"]) {
    const path = base + suffix;
    if (existsSync(path) && !path.endsWith("/")) return path;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const path = candidate(resolvePath(ROOT, specifier.slice(2)));
    if (path) return next(pathToFileURL(path).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const path = candidate(resolvePath(dirname(fileURLToPath(context.parentURL)), specifier));
    if (path) return next(pathToFileURL(path).href, context);
  }
  return next(specifier, context);
}
