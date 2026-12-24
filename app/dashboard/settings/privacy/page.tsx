import type { Metadata } from "next";
import { PrivacySettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Prywatność i dane" };

export default function PrivacySettingsPage() {
  return <PrivacySettingsView />;
}
