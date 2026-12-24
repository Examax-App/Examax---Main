"use client";

import { useEffect, useMemo, useState } from "react";
import { useNetworkDown } from "@/lib/dashboard/connection";
import type { MeActivity } from "@/lib/dashboard/data/me";
import { scoreAnswers } from "@/lib/dashboard/engine";
import { useHeldSessions } from "@/lib/dashboard/history";
import { useDashboardState } from "@/lib/dashboard/store";
import { useSyncStatus } from "@/lib/dashboard/sync";
import type { ActivityEvent, ActivityKind } from "@/lib/dashboard/types";

/*
 * Ostatnia praca from the server (my_activity): one page of the whole history with its search, the same on every device.
 * This browser's own list holds only the sessions read so far. It stands in without the server, offline, or when the
 * read fails (`null`).
 */

/** A search waits for a pause in typing; a change made here waits until it has been sent. */
const TYPING_MS = 300;
const SENT_MS = 1_500;

type Query = { profileId: string; kinds: ActivityKind[]; search: string; page: number; pageSize: number };

export function useServerActivity({ profileId, kinds, search, page, pageSize }: Query): { events: ActivityEvent[]; total: number; page: number; loading: boolean } | null {
  const state = useDashboardState();
  const sync = useSyncStatus();
  const [read, setRead] = useState<{ key: string; data: MeActivity | null } | null>(null);
  const [changes, setChanges] = useState(0);
  const needle = search.trim().slice(0, 100);
  const query = new URLSearchParams({ parts: "activity", profile: profileId, limit: String(pageSize), offset: String(page * pageSize), ...(kinds.length ? { kinds: kinds.join(",") } : {}), ...(needle ? { search: needle } : {}) }).toString();
  const newest = state.activity[0]?.id ?? "";
  const on = sync === "server";
  const down = useNetworkDown();

  useEffect(() => {
    if (!on || down) return;
    const stop = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/dashboard/me?${query}`, { cache: "no-store", signal: stop.signal });
        const data = response.ok ? ((await response.json()) as MeActivity) : null;
        if (!stop.signal.aborted) setRead((had) => ({ key: query, data: data ?? (had?.key === query ? had.data : null) }));
      } catch {
        // A page read before stays when only its re-read failed.
        if (!stop.signal.aborted) setRead((had) => ({ key: query, data: had?.key === query ? had.data : null }));
      }
    };
    const first = window.setTimeout(load, needle ? TYPING_MS : 0);
    return () => {
      stop.abort();
      window.clearTimeout(first);
    };
  }, [on, down, query, needle, changes]);

  // Something done here since: the page on screen by then is read again, once it has had time to reach the server.
  useEffect(() => {
    if (!on || !newest) return;
    const again = window.setTimeout(() => setChanges((count) => count + 1), SENT_MS);
    return () => window.clearTimeout(again);
  }, [on, newest]);

  // The page before stays up until the next has come, but never another exam profile's.
  const shown = on && read && new URLSearchParams(read.key).get("profile") === profileId ? read : null;
  const data = shown?.data ?? null;
  const shownKey = shown?.key;
  // Which page the rows are, not the one asked for.
  const shownPage = shownKey ? Number(new URLSearchParams(shownKey).get("offset")) / pageSize : 0;
  const loading = !down && shownKey !== query;
  useHeldSessions(useMemo(() => (data?.lines ?? []).flatMap((line) => (line.session_id ? [line.session_id] : [])), [data]), false);

  return useMemo(() => {
    if (!data) return null;
    const own = new Map([...state.practices, ...state.simulations].flatMap((entry) => [[entry.id, entry] as const, ...(entry.bankSessionId ? [[entry.bankSessionId, entry] as const] : [])]));
    const events = data.lines.map((line): ActivityEvent => {
      const session = line.session_id ? own.get(line.session_id) : undefined;
      const score = session && line.kind !== "practice_started" ? scoreAnswers(session.questionIds, session.answers) : null;
      return {
        id: line.id,
        profileId,
        at: line.at,
        kind: line.kind,
        title: line.title,
        ...(score?.max ? { detail: `${score.points}/${score.max} pkt · ${score.percent}%` } : {}),
        ...(line.href ? { href: session && line.session_id ? line.href.replace(line.session_id, session.id) : line.href } : {}),
        ...(line.subject ? { subject: line.subject } : {}),
      };
    });
    return { events, total: data.total, page: shownPage, loading };
  }, [data, shownPage, loading, state.practices, state.simulations, profileId]);
}
