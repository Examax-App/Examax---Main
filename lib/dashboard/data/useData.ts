"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

/*
 * One read from the data source (source.ts), as a view needs it:
 * `{ status: "loading" | "ready" | "error", data, retry }`. The view draws a
 * skeleton while loading and the quiet error line on failure.
 *
 * `deps` are plain values (ids, codes) that say when to read again. With a
 * `cacheKey`, a result is kept for the visit: content that doesn't change
 * under the student (topics, papers, prompts) opens at once the next time,
 * with no skeleton flash.
 */

/**
 * `initial`: loading, and nothing has settled yet since the view mounted; a value shown from the cache counts as settled
 * (SWITCH, 18 Dec 2026). A view whose main read is `initial` draws its
 * section's loading screen (the segment's loading.tsx), so the route's skeleton hands over to the same one and never to
 * a second shape (D1). A later read (another filter) keeps the page and shows its in-place skeleton.
 */
export type DataState<T> = { status: "loading"; initial: boolean; data: undefined; error: undefined; retry: () => void } | { status: "ready"; initial: false; data: T; error: undefined; retry: () => void } | { status: "error"; initial: false; data: undefined; error: unknown; retry: () => void };

const cache = new Map<string, unknown>();
/** Reads under way, by cache key: a second view (or React's double effect in development) joins one instead of sending it again. */
const pending = new Map<string, Promise<unknown>>();

/** Sends the read, or joins the one under way for the same cache key; its value is kept for the visit. */
function read<T>(fn: () => Promise<T>, cached: string | null): Promise<unknown> {
  if (!cached) return fn();
  const joined = pending.get(cached);
  if (joined) return joined;
  const sent: Promise<unknown> = fn();
  pending.set(cached, sent);
  const clear = () => {
    if (pending.get(cached) === sent) pending.delete(cached);
  };
  sent.then((value) => {
    cache.set(cached, value);
    clear();
  }, clear);
  return sent;
}

/** Reads ahead what `useData` with the same deps and cache key will ask for. A failure is left to that read. */
export function preloadData<T>(fn: () => Promise<T>, deps: ReadonlyArray<string | number | boolean | null | undefined>, cacheKey: string): Promise<void> {
  const cached = `${cacheKey}:${JSON.stringify(deps)}`;
  return cache.has(cached) ? Promise.resolve() : read(fn, cached).then(() => undefined, () => undefined);
}

export function useData<T>(fn: () => Promise<T>, deps: ReadonlyArray<string | number | boolean | null | undefined>, cacheKey?: string): DataState<T> {
  const key = JSON.stringify(deps);
  const cached = cacheKey ? `${cacheKey}:${key}` : null;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; ok: boolean; value: unknown } | null>(null);

  const hit = cached !== null && cache.has(cached);
  const [settled, setSettled] = useState(hit);
  if (hit && !settled) setSettled(true);

  useEffect(() => {
    if (hit) return;
    let live = true;
    // In the cache by now: a read ahead landed between the render and this effect.
    const answer = cached && cache.has(cached) ? Promise.resolve(cache.get(cached)) : read(fn, cached);
    answer.then(
      (value) => {
        if (live) setResult({ key, attempt, ok: true, value });
      },
      (error: unknown) => {
        if (live) setResult({ key, attempt, ok: false, value: error });
      },
    );
    return () => {
      live = false;
    };
    // `fn` is read fresh for each key; the deps are what say when to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, cached]);

  const retry = useCallback(() => {
    if (cached) cache.delete(cached);
    setAttempt((current) => current + 1);
  }, [cached]);

  return useMemo<DataState<T>>(() => {
    if (cached && cache.has(cached)) return { status: "ready", initial: false, data: cache.get(cached) as T, error: undefined, retry };
    if (!result || result.key !== key || result.attempt !== attempt) return { status: "loading", initial: !result && !settled, data: undefined, error: undefined, retry };
    return result.ok ? { status: "ready", initial: false, data: result.value as T, error: undefined, retry } : { status: "error", initial: false, data: undefined, error: result.value, retry };
  }, [cached, result, key, attempt, retry, settled]);
}
