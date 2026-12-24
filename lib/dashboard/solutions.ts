"use client";

import { useCallback, useEffect, useState } from "react";
import { questionOf } from "@/lib/dashboard/bank";
import { applyReveal, isCkeTask } from "@/lib/dashboard/bank/cke";
import { bankSessionOf } from "@/lib/dashboard/answers";
import { connectionDown, useOffline } from "@/lib/dashboard/connection";
import type { SessionSolutions } from "@/lib/dashboard/data/me";
import { applyServer } from "@/lib/dashboard/store";
import type { Practice, SimulationAttempt } from "@/lib/dashboard/types";

/*
 * A past session's solutions (LOAD item 1, 21 Dec 2026): the history comes without them, so a report, a review or a
 * practice taken up again asks for its own session's when it opens, once. They stay in this browser (bank/cke.ts), so a
 * report opened before reads whole offline; one never opened says so in one line (SolutionsLine).
 */

/** Sessions whose solutions have come this visit: what is still missing then isn't the student's to see. */
const read = new Set<string>();
const reading = new Map<string, Promise<boolean>>();

/** Whether a task here is one the server would explain, and this browser holds no solution for it. */
const lacks = (owner: Practice | SimulationAttempt, id: string) => {
  if (!isCkeTask(id)) return false;
  // A session still running explains only what has been answered; a test, nothing before its end.
  if (owner.status === "in_progress" && (!("mode" in owner) || owner.mode === "test" || !owner.answers[id])) return false;
  const question = questionOf(owner, id);
  return !!question?.cke && !question.cke.reveal;
};

function load(session: string) {
  const running = reading.get(session);
  if (running) return running;
  const run = (async () => {
    try {
      const response = await fetch(`/api/dashboard/sessions/${encodeURIComponent(session)}/solutions`, { cache: "no-store" });
      if (!response.ok) return false;
      const { solutions } = (await response.json()) as SessionSolutions;
      for (const [taskId, reveal] of Object.entries(solutions)) applyReveal(taskId, session, reveal);
      read.add(session);
      // The tasks live outside the store: one emit, so what is on screen draws them.
      applyServer(() => {});
      return true;
    } catch {
      return false;
    } finally {
      reading.delete(session);
    }
  })();
  reading.set(session, run);
  return run;
}

export type Solutions = { status: "ready" | "loading" | "offline" | "failed"; retry: () => void };

/** The solutions of the session on screen: read when it opens and this browser lacks any, and again when the connection is back. */
export function useSolutions(owner: Practice | SimulationAttempt | undefined): Solutions {
  const offline = useOffline();
  const session = owner ? bankSessionOf(owner) : null;
  const wanted = !!owner && !!session && !read.has(session) && owner.questionIds.some((id) => lacks(owner, id));
  const [failed, setFailed] = useState<string | null>(null);
  const start = useCallback(() => {
    if (!session) return;
    setFailed(null);
    void load(session).then((done) => {
      if (!done && !connectionDown()) setFailed(session);
    });
  }, [session]);
  const failedHere = failed !== null && failed === session;
  useEffect(() => {
    if (!wanted || offline || failedHere) return;
    const timer = window.setTimeout(start, 0);
    return () => window.clearTimeout(timer);
  }, [wanted, offline, failedHere, start]);
  return { status: !wanted ? "ready" : offline ? "offline" : failedHere ? "failed" : "loading", retry: start };
}
