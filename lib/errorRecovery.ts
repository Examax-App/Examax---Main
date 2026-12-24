/*
 * "Spróbuj ponownie" on every error screen (PAY3 B, 16 Dec 2026). Next's `retry` fetches the page again and redraws
 * it; `reset` only redraws, which can't help after a failed load. A script chunk that failed to load (a deploy
 * replaced it while the tab was open) can't come back that way either, so it gets a full reload.
 */

const CHUNK_FAILED = /ChunkLoadError|Loading (CSS )?chunk [\w./-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export function isChunkLoadError(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || CHUNK_FAILED.test(error.message);
}

/** Retries the failed segment, or reloads the whole page when a chunk failed to load. */
export function recover(error: unknown, retry: () => void) {
  if (isChunkLoadError(error)) window.location.reload();
  else retry();
}
