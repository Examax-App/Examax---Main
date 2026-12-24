import type { Metadata } from "next";
import { ScheduledView } from "@/components/dashboard/views/TrainingPlanViews";

export const metadata: Metadata = { title: "Zaplanowane treningi" };

export default function ScheduledPage() {
  return <ScheduledView />;
}
