import type { Metadata } from "next";
import { TrainingHistoryView } from "@/components/dashboard/views/TrainingViews";

export const metadata: Metadata = { title: "Historia treningów" };

export default function TrainingHistoryPage() {
  return <TrainingHistoryView />;
}
