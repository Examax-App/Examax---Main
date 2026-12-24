"use client";

import { useEffect, useSyncExternalStore } from "react";
import { connectionDown, onReconnect } from "@/lib/dashboard/connection";
import { dataSource } from "@/lib/dashboard/data/source";
import type { PracticeUsageDTO } from "@/lib/dashboard/data/contract";

/*
 * "Zadania dziś" as the bank counts it (`practice_usage`), one read shared by the sidebar's usage, the builder's
 * limit tip and its limit line. A read already in flight is joined, never repeated; the builder asks for a fresh one
 * when it opens, and a practice asks again once it has started or a task was added. `data` is null where the bank
 * isn't the source or the read failed: the caller then counts the local practices.
 */
type UsageState = { status: "loading" | "ready"; data: PracticeUsageDTO | null };

let state: UsageState = { status: "loading", data: null };
let inflight: Promise<void> | null = null;
let read = false;
/** When the last read settled: a "fresh" read within FRESH_MS of it is that read (a page opening reads once, not twice). */
let readAt = 0;
const FRESH_MS = 10_000;
const listeners = new Set<() => void>();

function set(next: UsageState) {
  state = next;
  for (const listener of listeners) listener();
}

/** The last usage read, or null (none yet, or the bank isn't the source). */
export const practiceUsageNow = () => state.data;

/** Reads the usage again, or joins the read already under way. */
export function refreshPracticeUsage(): Promise<void> {
  if (inflight) return inflight;
  // Offline the last known numbers stay, with no skeleton (E8); they are read again on reconnect.
  if (connectionDown() && read) return Promise.resolve();
  read = true;
  inflight = dataSource
    .getPracticeUsage()
    .then(
      (data) => set({ status: "ready", data }),
      // A read lost to the network keeps the last known numbers; a refused one falls back to the local count.
      () => set({ status: "ready", data: connectionDown() ? state.data : null }),
    )
    .finally(() => {
      inflight = null;
      readAt = Date.now();
    });
  return inflight;
}

onReconnect(() => {
  if (read) void refreshPracticeUsage();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const SERVER: UsageState = { status: "loading", data: null };

/** The shared usage; `fresh` reads it again when the caller mounts (the builder), otherwise only if nothing has read it yet. */
export function usePracticeUsage({ fresh = false }: { fresh?: boolean } = {}): UsageState {
  useEffect(() => {
    if (!read || (fresh && Date.now() - readAt > FRESH_MS)) void refreshPracticeUsage();
  }, [fresh]);
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
