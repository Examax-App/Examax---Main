import type { Metadata } from "next";
import { RoadmapSubjectsView } from "@/components/dashboard/views/RoadmapViews";

export const metadata: Metadata = { title: "Przedmioty" };

export default function RoadmapSubjectsPage() {
  return <RoadmapSubjectsView />;
}
