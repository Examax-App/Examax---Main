"use client";

import { useEffect, useSyncExternalStore } from "react";
import { connectionDown, onReconnect } from "@/lib/dashboard/connection";
import { dataSource } from "@/lib/dashboard/data/source";
import type { SimulationUsageDTO } from "@/lib/dashboard/data/contract";

/*
 * The plan's "Arkusze" as the bank counts them (`simulation_usage`), one read shared by the sidebar's usage and the
 * Symulacje page. A read already in flight is joined, never repeated; Symulacje asks for a fresh one on each visit,
 * and a sitting asks again once it has started. `data` is null where the bank isn't the source or the read failed:
 * the caller then counts the local sittings.
 */
type UsageState = { status: "loading" | "ready"; data: SimulationUsageDTO | null };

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
export const simulationUsageNow = () => state.data;

/** Counts the reads: only the newest one's answer is shown. */
let newest = 0;

/**
 * Reads the usage again, or joins the read already under way. `anew`: the plan has just changed, so a read under way may
 * carry the old plan's limit; it isn't joined, and its late answer is dropped (PAY9).
 */
export function refreshSimulationUsage({ anew = false }: { anew?: boolean } = {}): Promise<void> {
  if (inflight && !anew) return inflight;
  // Offline the last known numbers stay, with no skeleton (E8); they are read again on reconnect.
  if (connectionDown() && read) return Promise.resolve();
  read = true;
  const mine = ++newest;
  const settle = (next: UsageState) => {
    if (mine === newest) set(next);
  };
  inflight = dataSource
    .getSimulationUsage()
    .then(
      (data) => settle({ status: "ready", data }),
      // A read lost to the network keeps the last known numbers; a refused one falls back to the local count.
      () => settle({ status: "ready", data: connectionDown() ? state.data : null }),
    )
    .finally(() => {
      if (mine !== newest) return;
      inflight = null;
      readAt = Date.now();
    });
  return inflight;
}

/** The server's plan replaced another one: Arkusze are read again for it, if they were read at all. */
export function planChanged() {
  if (read) void refreshSimulationUsage({ anew: true });
}

onReconnect(() => {
  if (read) void refreshSimulationUsage();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const SERVER: UsageState = { status: "loading", data: null };

/** The shared usage; `fresh` reads it again when the caller mounts (Symulacje), otherwise only if nothing has read it yet. */
export function useSimulationUsage({ fresh = false }: { fresh?: boolean } = {}): UsageState {
  useEffect(() => {
    if (!read || (fresh && Date.now() - readAt > FRESH_MS)) void refreshSimulationUsage();
  }, [fresh]);
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
