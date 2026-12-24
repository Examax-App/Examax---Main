import { setPlan } from "@/lib/dashboard/store";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { followServerPlan } from "@/lib/dashboard/sync";
import { ensureStripeSync } from "@/lib/dashboard/stripeSync";

/**
 * The plan after a checkout or on load. With the bank on, the plan has one writer, the server's /me (E5, 29 Nov): this
 * only reads it again; Stripe's current-plan (the signed-in Main account's) never writes it there. Without the bank,
 * Stripe's answer is the plan. No account or no customer changes nothing.
 */
export async function syncPlan() {
  if (BANK_MODE) return void (await followServerPlan());
  try {
    await ensureStripeSync();
    const response = await fetch("/api/stripe/current-plan", { method: "POST" });
    if (!response.ok) return null;
    const { plan }: { plan?: unknown } = await response.json();
    if (plan !== "free" && plan !== "pro" && plan !== "max") return null;
    setPlan(plan);
    return plan;
  } catch {
    return null;
  }
}
