import type { Metadata } from "next";
import { NotificationSettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Powiadomienia" };

export default function NotificationSettingsPage() {
  return <NotificationSettingsView />;
}
