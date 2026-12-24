import { redirect } from "next/navigation";

/**
 * The plans moved to Ustawienia › Plan › Ulepsz plan (/dashboard/settings/upgrade). This address still
 * works — Stripe's checkout returns here on cancel (lib/stripe/checkout.ts) — and keeps its query.
 */
export default async function PlansRedirect({ searchParams }: PageProps<"/dashboard/settings/billing/plans">) {
  const { period, plan } = await searchParams;
  const query = new URLSearchParams();
  if (period === "yearly") query.set("period", "yearly");
  if (plan === "pro" || plan === "max") query.set("plan", plan);
  redirect(`/dashboard/settings/upgrade${query.size ? `?${query}` : ""}`);
}
