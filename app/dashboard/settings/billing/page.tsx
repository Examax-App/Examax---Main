import type { Metadata } from "next";
import { BillingSettingsView } from "@/components/dashboard/views/SettingsViews";

export const metadata: Metadata = { title: "Subskrypcja" };

export default function BillingSettingsPage() {
  return <BillingSettingsView />;
}
