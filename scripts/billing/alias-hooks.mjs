// Resolves the app's "@/…" imports (tsconfig paths) for scripts run under plain Node with type stripping,
// trying .ts, .tsx and /index.ts like the bundler does. Registered by alias-register.mjs.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts"];

export async function resolve(specifier, context, next) {
  // "server-only" guards the bundle; a script is the server, so it resolves to an empty module.
  if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const base = ROOT + specifier.slice(2);
    for (const extension of EXTENSIONS) if (existsSync(base + extension) && !base.endsWith("/")) {
      if (extension === "" && !/\.(m?[jt]sx?|png|jpe?g|webp|gif|svg|avif)$/.test(base)) continue;
      return next(pathToFileURL(base + extension).href, context);
    }
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    // A package subpath without its extension ("next/image"), as bundlers allow: try the .js file.
    if (error?.code === "ERR_MODULE_NOT_FOUND" && /^[@a-z]/.test(specifier) && !/\.[cm]?js$/.test(specifier)) return next(`${specifier}.js`, context);
    throw error;
  }
}

// .tsx (an icon a shared module imports) has JSX, which Node's type stripping can't read: TypeScript turns it into JS.
export async function load(url, context, next) {
  // An image import (next/image's static import): its URL is enough outside the bundler.
  if (url.startsWith("file:") && /\.(png|jpe?g|webp|gif|svg|avif)$/.test(url)) return { format: "module", source: `export default { src: ${JSON.stringify(url)}, width: 0, height: 0 };`, shortCircuit: true };
  if (url.startsWith("file:") && url.endsWith(".tsx")) {
    const { default: ts } = await import("typescript");
    const { readFile } = await import("node:fs/promises");
    const source = await readFile(new URL(url), "utf8");
    const { outputText } = ts.transpileModule(source, { fileName: fileURLToPath(url), compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return next(url, context);
}
