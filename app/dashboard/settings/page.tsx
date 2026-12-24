import type { Metadata } from "next";
import { GeneralSettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Ogólne" };

export default function GeneralSettingsPage() {
  return <GeneralSettingsView />;
}
