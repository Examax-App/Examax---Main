import type { Metadata } from "next";
import { LearningSettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Preferencje nauki" };

export default function LearningSettingsPage() {
  return <LearningSettingsView />;
}
