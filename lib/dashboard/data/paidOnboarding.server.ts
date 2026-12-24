import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { studentDb } from "@/lib/dashboard/data/account.server";
import { customerOfUser } from "@/lib/billing/store.server";
import { syncFromStripe } from "@/lib/billing/sync.server";
import { logStripeError } from "@/lib/stripe/client";

/*
 * Paid while the onboarding is pending (23 Dec 2026). The answers are saved before the browser leaves for Stripe, so a
 * student who paid and closed the window has everything the app needs: the onboarding is marked done here, on the
 * server, whichever browser they open next. The onboarding's page asks before it draws anything.
 */

/** How long the page waits for Stripe before it opens as it would have. */
const STRIPE_WAIT_MS = 6_000;

/** True when the onboarding was marked done: a paid plan and an exam profile. Anything else, a failed read included, changes nothing. */
export async function settlePaidOnboarding(): Promise<boolean> {
  try {
    const { db, userId } = await studentDb();
    const [profile, exams] = await Promise.all([
      db.from("profiles").select("active_exam_profile_id").eq("id", userId).maybeSingle(),
      db.from("exam_profiles").select("id").eq("user_id", userId).order("created_at").limit(1),
    ]);
    const exam = profile.data?.active_exam_profile_id ?? exams.data?.[0]?.id;
    if (!exam) return false;

    // With a signal: within one page render Next answers an identical read from memory, so asking again after Stripe
    // got the first answer, "free", back.
    const paid = async () => {
      const { data } = await db.from("user_plans").select("plan").eq("user_id", userId).abortSignal(AbortSignal.timeout(STRIPE_WAIT_MS)).maybeSingle();
      return Boolean(data && data.plan !== "free");
    };
    if (!(await paid())) {
      // A customer is stored as Checkout opens. Its webhook may be late or, on localhost, never come: Stripe is asked.
      if (!(await customerOfUser(userId))) return false;
      await Promise.race([syncFromStripe(userId), new Promise((resolve) => setTimeout(resolve, STRIPE_WAIT_MS))]);
      if (!(await paid())) return false;
    }
    // As the onboarding's own finish leaves them: done, no draft, the tour due. The passkey offer was answered in it.
    const { error } = await db.from("profiles").update({ onboarding_state: "done", onboarding_draft: null, active_exam_profile_id: exam } as never).eq("id", userId);
    if (error) return false;
    await (db as unknown as SupabaseClient).from("user_settings").update({ tour_state: "pending" }).eq("user_id", userId);
    return true;
  } catch (error) {
    logStripeError("paid onboarding not settled", error);
    return false;
  }
}
