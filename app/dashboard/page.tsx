import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { HomeView } from "@/components/dashboard/views/HomeView";

export const metadata: Metadata = { title: "Start" };

export default async function DashboardPage() {
  // A new account goes to the onboarding before anything is painted (E4): one server hop after sign-in.
  if (DASHBOARD_ENABLED) {
    const { accountOnboarding } = await import("@/lib/dashboard/data/account.server");
    if ((await accountOnboarding()) === "pending") redirect("/dashboard/onboarding");
  }
  return <HomeView />;
}
