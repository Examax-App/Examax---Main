import type { Metadata } from "next";
import { TrainingAgentView } from "@/components/dashboard/views/TrainingPlanViews";

export const metadata: Metadata = { title: "Trening z Korepetytorem" };

export default function TrainingAgentPage() {
  return <TrainingAgentView />;
}
