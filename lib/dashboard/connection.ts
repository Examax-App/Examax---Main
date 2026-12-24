"use client";

import { useSyncExternalStore } from "react";

/*
 * Whether the dashboard is online (E8, docs/private/offline-mode.md §1): the one source of truth. Nothing else listens
 * to the browser's online/offline events or reads navigator.onLine; everything reads `useConnection()` (or, outside
 * React, `connectionDown()`).
 *
 *   offline       the browser says so (navigator.onLine false, an "offline" event), or the probe (HEAD /api/health,
 *                 no-store, 4 s) failed twice in a row. Never because a data call was slow or answered an error: a
 *                 failed fetch only asks for a probe (`reportNetworkFailure`).
 *   debounce      "offline" is shown after 1.5 s down, so a blip never flashes it.
 *   reconnecting  one probe answered: the reconnect handlers run in order (the sync's outbox, then the /me reload),
 *                 then "online" again.
 */

export type Connection = "online" | "offline" | "reconnecting";

const PROBE_URL = "/api/health";
const PROBE_TIMEOUT_MS = 4_000;
const SECOND_PROBE_MS = 1_000;
const DOWN_PROBE_EVERY_MS = 5_000;
const DEBOUNCE_MS = 1_500;
const RECONNECT_TIMEOUT_MS = 20_000;
const BACK_SHOWN_MS = 2_500;
/** How long after beforeunload a page that is still here counts as staying (its navigation was called off). */
const LEAVE_GRACE_MS = 1_000;

let phase: Connection = "online";
/** The page is being left (beforeunload, pagehide): the fetches a navigation cuts off say nothing about the network. */
let leaving = false;
/** The network is down right now (the browser said so, or two probes failed), whether or not "offline" is shown yet. */
let down = false;
/** The dev panel's "Przełącz tryb offline" (development only): down, whatever the network does. */
let forced = false;
let started = false;
let debounce: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;
let probing: Promise<boolean> | null = null;
let checking = false;
/** "Połączenie wróciło." is showing: 2.5 s after an offline that was shown ended. */
let back = false;
let backTimer: ReturnType<typeof setTimeout> | null = null;

const listeners = new Set<() => void>();
const reconnectHandlers: Array<() => Promise<void> | void> = [];

const emit = () => {
  for (const listener of listeners) listener();
};

const setPhase = (next: Connection) => {
  if (phase === next) return;
  const shownOffline = phase !== "online";
  phase = next;
  if (backTimer) clearTimeout(backTimer);
  backTimer = null;
  back = next === "online" && shownOffline;
  if (back)
    backTimer = setTimeout(() => {
      back = false;
      emit();
    }, BACK_SHOWN_MS);
  emit();
};

const browserOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** One probe: any answer at all means the network is up. */
function probe(): Promise<boolean> {
  if (forced || browserOffline()) return Promise.resolve(false);
  probing ??= fetch(PROBE_URL, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
    .then(() => !forced)
    .catch(() => false)
    .finally(() => {
      probing = null;
    });
  return probing;
}

function goDown() {
  if (down) return;
  down = true;
  emit();
  debounce ??= setTimeout(() => {
    debounce = null;
    if (down) setPhase("offline");
  }, DEBOUNCE_MS);
  poll ??= setInterval(() => void tryUp(), DOWN_PROBE_EVERY_MS);
}

/** While down: one answered probe brings the connection back, after the reconnect handlers ran. */
async function tryUp() {
  if (!down || !(await probe()) || !down) return;
  down = false;
  emit();
  if (poll) clearInterval(poll);
  poll = null;
  if (debounce) clearTimeout(debounce);
  debounce = null;
  const shown = phase === "offline";
  if (shown) setPhase("reconnecting");
  // A blip that never showed "offline" still sends what waited during it, quietly.
  await Promise.race([runReconnectHandlers(), new Promise((resolve) => setTimeout(resolve, RECONNECT_TIMEOUT_MS))]);
  if (!down) setPhase("online");
}

async function runReconnectHandlers() {
  for (const handler of [...reconnectHandlers]) {
    try {
      await handler();
    } catch {
      // One handler's failure never keeps the others or the banner waiting.
    }
  }
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("offline", goDown);
  window.addEventListener("online", () => void tryUp());
  // A navigation away cancels the page's fetches as it starts (beforeunload), before pagehide. If it is called off
  // (the sitting's "leave?" prompt), the page is still here a moment later.
  window.addEventListener("beforeunload", () => {
    leaving = true;
    setTimeout(() => {
      leaving = false;
    }, LEAVE_GRACE_MS);
  });
  window.addEventListener("pagehide", () => {
    leaving = true;
  });
  // Back from the back/forward cache: the page is live again.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) leaving = false;
  });
  if (browserOffline()) goDown();
}

/**
 * A request failed without an answer (the fetch threw): maybe the network, maybe not. Two probes in a row decide;
 * a slow or erroring answer is never a reason to call this. A fetch that was aborted, or cut off because the page is
 * being left, is not a network failure: no probe (W1, 15 Dec 2026: Safari reported each such probe as an error).
 */
export function reportNetworkFailure(error?: unknown) {
  start();
  if (leaving || (error instanceof DOMException && error.name === "AbortError")) return;
  if (down || checking) return;
  checking = true;
  void (async () => {
    try {
      if (await probe()) return;
      await new Promise((resolve) => setTimeout(resolve, SECOND_PROBE_MS));
      if (!(await probe())) goDown();
    } finally {
      checking = false;
    }
  })();
}

/** Outside React: whether the network is down now (the outbox waits instead of sending). False while reconnecting, so the outbox can flush. */
export function connectionDown() {
  start();
  return down;
}

/** Runs once the connection is back, before "online" is shown: in the order registered. */
export function onReconnect(handler: () => Promise<void> | void) {
  reconnectHandlers.push(handler);
  return () => {
    const index = reconnectHandlers.indexOf(handler);
    if (index >= 0) reconnectHandlers.splice(index, 1);
  };
}

/** The dev panel's switch (development only): down at once, or a probe to come back. */
export function simulateOffline(on: boolean) {
  start();
  forced = on;
  if (on) goDown();
  else void tryUp();
}

export const simulatingOffline = () => forced;

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** True for the 2.5 s "Połączenie wróciło." shows after a shown offline (the banner's third state). */
export function useBackOnline(): boolean {
  return useSyncExternalStore(subscribe, () => back, () => false);
}

/** The immediate signal (no debounce): the browser said offline or two probes failed. Held navigations follow it. */
export function useNetworkDown(): boolean {
  return useSyncExternalStore(subscribe, () => down, () => false);
}

/** "online" | "offline" | "reconnecting": the dashboard's one connection state. */
export function useConnection(): Connection {
  return useSyncExternalStore(subscribe, () => phase, () => "online");
}

/** Anything that needs the server waits: offline, or while reconnecting (the outbox goes first). */
export function useOffline(): boolean {
  return useConnection() !== "online";
}
