import type { Metadata } from "next";
import { AppearanceSettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Wygląd" };

export default function AppearanceSettingsPage() {
  return <AppearanceSettingsView />;
}
