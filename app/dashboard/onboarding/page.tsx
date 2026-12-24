import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaidArrival } from "@/components/dashboard/PaidArrival";
import { OnboardingView } from "@/components/dashboard/views/OnboardingView";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { readDraft } from "@/lib/dashboard/onboardingDraft";

export const metadata: Metadata = { title: "Personalizacja" };

/** Back from Stripe Checkout (E4c): a sandbox session id or "cancel"; anything else is ignored. */
const CHECKOUT_RETURN = /^(cs_(?:test|live)_[A-Za-z0-9]{1,200}|cancel)$/;

export default async function OnboardingPage({ searchParams }: PageProps<"/dashboard/onboarding">) {
  // A finished account goes to Start instead (E4), decided on the server.
  if (DASHBOARD_ENABLED) {
    const { accountOnboarding, accountOnboardingResume, mainSession, wantsDevStudent } = await import("@/lib/dashboard/data/account.server");
    // The layout shows the failure screen then, but a page is sent with it all the same.
    if (!(await wantsDevStudent()) && (await mainSession()) === "unreachable") return null;
    const state = await accountOnboarding();
    const finished = state === "done" || state === "skipped";
    const { checkout } = await searchParams;
    const back = typeof checkout === "string" && CHECKOUT_RETURN.test(checkout) ? checkout : undefined;
    // Back from Stripe comes first (PAY7): a plan can be paid for after the onboarding was saved, and is still confirmed here.
    if (finished && !back) redirect("/dashboard");
    // Paid, and never came back here: the answers were saved before the payment, so the dashboard opens (23 Dec 2026).
    if (state === "pending" && !back) {
      const { settlePaidOnboarding } = await import("@/lib/dashboard/data/paidOnboarding.server");
      if (await settlePaidOnboarding()) return <PaidArrival />;
    }
    // A real account's onboarding saves as it goes and opens where it was left (E4 state 3), from the first paint.
    const resume = await accountOnboardingResume();
    // A shared training opened before signing in opens after the last step (its code waits in a cookie, /t/<code>).
    const { cookies } = await import("next/headers");
    const { SHARE_COOKIE } = await import("@/lib/dashboard/data/shares.server");
    const shared = (await cookies()).has(SHARE_COOKIE);
    if (resume) return <OnboardingView shared={shared} resume={{ id: resume.id, firstName: resume.firstName, draft: readDraft(resume.draft) }} checkout={back} finished={finished} />;
  }
  return <OnboardingView />;
}
