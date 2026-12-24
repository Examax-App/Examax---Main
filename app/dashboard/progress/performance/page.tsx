import type { Metadata } from "next";
import { PerformanceView } from "@/components/dashboard/views/ProgressViews";

export const metadata: Metadata = { title: "Wyniki" };

export default function PerformancePage() {
  return <PerformanceView />;
}
