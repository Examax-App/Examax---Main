import { timingSafeEqual } from "node:crypto";
import { dashboardOff, json, notFound } from "@/lib/dashboard/data/http";
import { errorLabel } from "@/lib/errorLabel";

/*
 * POST /api/notify/tick — sends what is due (lib/notify/tick.ts): today's reminders and Monday's weekly summaries, each
 * once per student and slot, then prunes old notices. Idempotent: run it as often as wanted (`pnpm notify:tick` locally;
 * a Vercel Schedule every 15 minutes, vercel.json, once the dashboard ships with Main).
 *
 * Only with `Authorization: Bearer <CRON_SECRET>` (≥ 16 characters); without the secret set, it refuses everything.
 * The answer carries counts only.
 */

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  if (!authorized(request)) return json({ code: "EX401", message: "unauthorized" }, 401);
  const [{ serviceDb }, { tickDeps, siteOrigin }, { runTick }] = await Promise.all([import("@/lib/dashboard/data/account.server"), import("@/lib/notify/db.server"), import("@/lib/notify/tick")]);
  try {
    const db = await serviceDb();
    const result = await runTick(tickDeps(db as never, new Date(), siteOrigin(new URL(request.url).origin)));
    // Request windows that are over (lib/lastingLimit.server.ts), a bounded number a run; a failure waits for the next one.
    const { error } = await db.rpc("prune_request_windows" as never, { p_max: 10000 } as never);
    if (error) console.error("[limits] not pruned", errorLabel(error));
    return json(result);
  } catch (error) {
    console.error(`[notify] tick failed: ${errorLabel(error)}`);
    return json({ code: "EX500", message: "tick_failed" }, 500);
  }
}
