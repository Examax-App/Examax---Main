import type { Metadata } from "next";
import { ExamProfilesView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Profile egzaminów" };

export default function ExamProfilesPage() {
  return <ExamProfilesView />;
}
