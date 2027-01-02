import "server-only";

/*
 * What is the same for every student (the published papers, how many tasks a topic has), kept in this server's memory
 * for five minutes, so a busy hour asks the database once and not once per student (the user, 2 Jan 2027). Only for
 * reads that don't depend on who asks: a student's own rows never go here. The routes check the sign-in and the limits
 * before they come to it. A failed read is never kept, and requests that arrive together share one read.
 */

const KEEP_MS = 5 * 60_000;
/** More keys than the app can ask for; anything past it is a made-up one, read but not kept. */
const MOST = 200;

const kept = new Map<string, { value: unknown; until: number }>();
const reading = new Map<string, Promise<unknown>>();

export function sharedRead<T>(key: string, read: () => Promise<T>, now = Date.now()): Promise<T> {
  const hit = kept.get(key);
  if (hit && hit.until > now) return Promise.resolve(hit.value as T);
  const joined = reading.get(key);
  if (joined) return joined as Promise<T>;
  const sent = read()
    .then((value) => {
      for (const [old, entry] of kept) if (entry.until <= now) kept.delete(old);
      if (kept.size < MOST) kept.set(key, { value, until: Date.now() + KEEP_MS });
      return value;
    })
    .finally(() => reading.delete(key));
  reading.set(key, sent);
  return sent;
}
