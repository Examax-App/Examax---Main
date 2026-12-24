import { after } from "next/server";
import { dashboardOff, fail, notFound } from "@/lib/dashboard/data/http";
import type { FinishResult } from "@/lib/dashboard/data/contract";

/*
 * POST → FinishResult: hands a session in (`finish_session` as the dev test
 * student) and returns every result with its reveal. Development only,
 * examax-dev sessions only.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "bank:finish", { perIp: 150, perUser: 10 });
  if (refused) return refused;
  const { id } = await params;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return notFound();
  if (!bank.isUuid(id)) return fail({ code: "EX422", message: "Not a session id." });
  const { finishSession } = await import("@/lib/dashboard/data/devBank.server");
  const origin = new URL(request.url).origin;
  return bank.answer(async (): Promise<FinishResult> => {
    const results = await finishSession(id);
    // "Ukończony trening" (round E3), after the answer: never holds it up, never fails it. The student is read now:
    // once the answer is out, a refreshed session could no longer be kept in their cookies.
    const { userId } = await (await import("@/lib/dashboard/data/account.server")).studentDb();
    after(() => notifyFinished(id, userId, origin));
    return { sessionId: id, results };
  });
}

/** The finished training's notice from the server's own line ("Ukończono trening: …", "8/10 pkt · 80%"), once per session. */
async function notifyFinished(sessionId: string, userId: string, origin: string) {
  try {
    const [{ serviceDb }, { notifyDeps, settingsRows, siteOrigin }, { deliverPracticeDone }] = await Promise.all([
      import("@/lib/dashboard/data/account.server"),
      import("@/lib/notify/db.server"),
      import("@/lib/notify/tick"),
    ]);
    const db = (await serviceDb()) as unknown as import("@supabase/supabase-js").SupabaseClient;
    const [row] = await settingsRows(db, userId);
    if (!row) return;
    const { data: event } = await db.from("activity_events").select("title, detail").eq("user_id", userId).eq("kind", "practice_completed").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!event) return;
    await deliverPracticeDone(notifyDeps(db, new Date(), siteOrigin(origin)), row, sessionId, event as { title: string; detail: string | null });
  } catch (error) {
    console.error(`[notify] practice notice failed session=${sessionId} ${error instanceof Error ? error.name : "error"}`);
  }
}
