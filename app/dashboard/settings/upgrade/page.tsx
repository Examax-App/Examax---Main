import type { Metadata } from "next";
import { PlansView } from "@/components/dashboard/views/PlansView";

export const metadata: Metadata = { title: "Ulepsz plan" };

/**
 * Ustawienia › Plan › Ulepsz plan: the plans, "Dobierz plan" and the comparison (PlansView), on their own
 * page beside Subskrypcja. The billing period is the URL's (`?period=yearly`); `?plan=pro|max`
 * highlights the plan an upgrade popup asked for.
 */
export default async function UpgradePage({ searchParams }: PageProps<"/dashboard/settings/upgrade">) {
  const { period, plan } = await searchParams;
  return <PlansView initialPeriod={period === "yearly" ? "yearly" : "monthly"} initialPlan={plan === "pro" || plan === "max" ? plan : undefined} />;
}
