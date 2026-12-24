/*
 * `pnpm dev` — `next dev` as before, plus the dashboard warm-up (scripts/dev/warm.mts) in the background once the
 * server answers (2c, 2 Dec 2026). Arguments pass through to `next dev` (`pnpm dev --port 3001`). The warm-up's
 * timings print when it finishes; it never stops or slows the server, and EXAMAX_NO_WARM=1 skips it.
 */

import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const portAt = args.findIndex((arg) => arg === "--port" || arg === "-p");
const port = portAt >= 0 ? args[portAt + 1] : (process.env.PORT ?? "3000");

const next = spawn("next", ["dev", ...args], { stdio: "inherit", shell: process.platform === "win32" });

let warm = null;
if (process.env.EXAMAX_NO_WARM !== "1") {
  warm = spawn(process.execPath, ["--no-warnings", "--experimental-transform-types", "scripts/dev/warm.mts", "--port", port], { stdio: ["ignore", "inherit", "inherit"] });
  warm.on("exit", () => (warm = null));
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    warm?.kill(signal);
    next.kill(signal);
  });
}
next.on("exit", (code, signal) => {
  warm?.kill("SIGTERM");
  process.exit(code ?? (signal ? 1 : 0));
});
