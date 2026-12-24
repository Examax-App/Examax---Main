import type { BrowserContext } from "@playwright/test";
import { devClient, devStudentEnv } from "@/scripts/cke/env";

/*
 * S1 (12 Dec 2026): the specs that run as the dev student remove the sessions they started, and only those. Every bank
 * start answers with the new session's id (POST /api/dashboard/questions; /papers/<slug>/start for a sitting or a paper
 * as a training): `recordSessions` keeps them per worker, `removeRecordedSessions` deletes exactly those rows in
 * afterAll (their tasks and attempts go with them). The student's other data is never touched.
 */

const STARTS = /^\/api\/dashboard\/(questions|papers\/[^/]+\/start)$/;
const made = new Set<string>();

/**
 * Watches a context's session starts; call it for every context a spec opens (the fixture's and its own). The answer is
 * read here, before the page gets it, so a test that ends right after a start still has its id kept. A page's own
 * route for the same address (a mocked refusal) runs first and never starts a session.
 */
export async function recordSessions(context: BrowserContext) {
  await context.route(
    (url) => STARTS.test(url.pathname),
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await route.fetch();
      const body = await response.text();
      try {
        const id = (JSON.parse(body) as { sessionId?: unknown }).sessionId;
        if (response.ok() && typeof id === "string") made.add(id);
      } catch {}
      await route.fulfill({ response, body });
    },
  );
}

/** A session a test started without a page (`page.request`), which no route sees. */
export function keepSession(id: string) {
  made.add(id);
}

/** Deletes the sessions this worker's tests started; the counts go to the log so a run shows what it cleaned. */
export async function removeRecordedSessions() {
  if (!made.size || !devStudentEnv()) return;
  const ids = [...made];
  made.clear();
  const db = devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
  for (let index = 0; index < ids.length; index += 100) {
    const { error } = await db.from("training_sessions").delete().in("id", ids.slice(index, index + 100));
    if (error) throw error;
  }
}
