"use client";

import { useId } from "react";
import { useRouter } from "next/navigation";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { questionOf } from "@/lib/dashboard/bank";
import { connectionDown } from "@/lib/dashboard/connection";
import { dataSource } from "@/lib/dashboard/data/source";
import { preloadData } from "@/lib/dashboard/data/useData";
import { holdIfOffline } from "@/lib/dashboard/navigation";
import { holdPage, pressStart, useStartingKey, type Start } from "@/lib/dashboard/starting";
import { getState } from "@/lib/dashboard/store";

/**
 * Opens a training just made: its first question is read while the page stays, then the page goes straight to it. A
 * student who went elsewhere meanwhile (`start`, from `startUnderWay()` before the first wait) is left there; the
 * training waits in their history. Gives the id back.
 */
export function useOpenSession() {
  const router = useRouter();
  return async (id: string, start: Start | null): Promise<string> => {
    const practice = getState().practices.find((candidate) => candidate.id === id);
    const first = practice?.questionIds[practice.current];
    // The same read as the session's own (practice/SessionView.tsx), so it finds it done. Failed, that page says so.
    if (first && !start?.left && !questionOf(practice!, first) && !connectionDown()) await preloadData(() => dataSource.getTasks(id, [first]), [id, first, false], "session-tasks");
    if (start?.left) return id;
    const path = `/dashboard/training/session/${id}`;
    if (holdIfOffline(path)) return id;
    holdPage(path, id);
    router.push(path);
    return id;
  };
}

/**
 * The one way a button starts a training: `press(key, run)` on click, `busy(key)` for its loading look. One start at a
 * time, whichever button; the button stays focusable, so the keyboard keeps its place when a start is refused.
 */
export function useStartPress() {
  const { notify } = useDashboard();
  const scope = useId();
  const active = useStartingKey();
  return {
    press: (key: string, run: () => Promise<string | null>): Promise<boolean> =>
      pressStart(`${scope}${key}`, run).catch(() => {
        notify("Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
        return false;
      }),
    busy: (key: string) => active === `${scope}${key}`,
  };
}
