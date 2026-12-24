/**
 * A background read that meets the route's rate limit (429) waits and asks again instead of failing, so the page stays on
 * its loading screen and never shows an error for it (POL 19, 15 Dec 2026). Reads only: the limit's window is a minute, so
 * three waits of at most 20 s outlast it; a 429 after that is returned as it is. `init` is made fresh for each try (its
 * timeout signal must not run through the waits).
 */
const TRIES = 4;
const MAX_WAIT_MS = 20_000;

export async function quietFetch(path: string, init: () => RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(path, init());
    if (response.status !== 429 || attempt === TRIES) return response;
    const seconds = Number(response.headers.get("retry-after")) || 5;
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds * 1000, MAX_WAIT_MS)));
  }
}
