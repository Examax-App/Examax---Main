import { expect, test } from "@playwright/test";
import { isChunkLoadError, recover } from "@/lib/errorRecovery";

/*
 * PAY3 B (16 Dec 2026): "Spróbuj ponownie" on every error screen (app/error.tsx, app/global-error.tsx,
 * app/dashboard/error.tsx) goes through recover(): Next's `retry` (fetch the page again), or a full reload when a
 * script chunk failed to load after a deploy, which `retry` can't bring back. No browser: the helper alone.
 * The screens themselves were forced once with temporary triggers (shots in the PAY3 B report); they leave no trigger
 * in the code.
 */

const chunkErrors = [
  Object.assign(new Error("Loading chunk 1234 failed."), { name: "ChunkLoadError" }),
  new Error("Loading chunk app/about/page failed."),
  new Error("Loading CSS chunk 77 failed."),
  new TypeError("Failed to fetch dynamically imported module: https://examax.app/_next/static/chunks/abc.js"),
  new TypeError("Importing a module script failed."),
  new TypeError("error loading dynamically imported module"),
];

test("a failed chunk is told apart from any other error", () => {
  for (const error of chunkErrors) expect(isChunkLoadError(error), error.message).toBe(true);
  for (const error of [new Error("Nie udało się wczytać."), new TypeError("Cannot read properties of undefined"), "Loading chunk 1 failed.", null]) expect(isChunkLoadError(error)).toBe(false);
});

test("recover: retry for an ordinary error, a full reload for a failed chunk", () => {
  const reloads: number[] = [];
  const original = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { location: { reload: () => reloads.push(1) } };
  try {
    let retried = 0;
    recover(new Error("A server component failed."), () => (retried += 1));
    expect([retried, reloads.length]).toEqual([1, 0]);
    recover(chunkErrors[0], () => (retried += 1));
    expect([retried, reloads.length]).toEqual([1, 1]);
  } finally {
    (globalThis as { window?: unknown }).window = original;
  }
});
