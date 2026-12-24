import type { Metadata } from "next";
import { CompletedTopicsView } from "@/components/dashboard/views/RoadmapViews";

export const metadata: Metadata = { title: "Ukończone tematy" };

export default function CompletedTopicsPage() {
  return <CompletedTopicsView />;
}
