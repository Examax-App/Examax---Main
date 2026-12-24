import type { Metadata } from "next";
import { ActivityView } from "@/components/dashboard/views/ProgressViews";

export const metadata: Metadata = { title: "Aktywność" };

export default function ActivityPage() {
  return <ActivityView />;
}
