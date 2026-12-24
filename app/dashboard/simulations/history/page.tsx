import type { Metadata } from "next";
import { HistoryView } from "@/components/dashboard/views/SimulationViews";

export const metadata: Metadata = { title: "Historia symulacji" };

export default function SimulationHistoryPage() {
  return <HistoryView />;
}
