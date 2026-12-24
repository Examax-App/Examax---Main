import type { Metadata } from "next";
import { SecuritySettingsView } from "@/components/dashboard/views/SettingsViews";
import { siteFlags } from "@/lib/auth/providers";

export const metadata: Metadata = { title: "Bezpieczeństwo" };

export default function SecuritySettingsPage() {
  // Połącz follows the same site flags as the sign-in buttons (A2).
  return <SecuritySettingsView viaSite={siteFlags()} />;
}
