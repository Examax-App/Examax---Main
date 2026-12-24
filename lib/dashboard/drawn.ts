import { connectionDown } from "@/lib/dashboard/connection";

/*
 * When a training just started is on the screen. "Nowy trening" stays on top until then, so neither the bare
 * dashboard nor a skeleton shows between the form and the first question (23 Dec 2026).
 */

const waiting = new Map<string, Set<() => void>>();

/** The session's page shows its question, or says why it can't (practice/SessionView.tsx). */
export function sessionDrawn(practiceId: string) {
  for (const done of [...(waiting.get(practiceId) ?? [])]) done();
}

/** Settles once `sessionDrawn` is called for it; at once when the page is held offline, and after 15 s whatever happened. */
export function whenDrawn(practiceId: string): Promise<void> {
  if (connectionDown()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      waiting.get(practiceId)?.delete(done);
      if (!waiting.get(practiceId)?.size) waiting.delete(practiceId);
      resolve();
    };
    const timer = window.setTimeout(done, 15_000);
    waiting.set(practiceId, (waiting.get(practiceId) ?? new Set()).add(done));
  });
}
