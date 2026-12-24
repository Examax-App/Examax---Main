import type { Metadata } from "next";
import { RoadmapOverviewView } from "@/components/dashboard/views/RoadmapViews";

export const metadata: Metadata = { title: "Roadmapa" };

/** The subject is the URL's (`?subject=polish`), so a tab can be linked to and survives a reload. */
export default async function RoadmapPage({ searchParams }: PageProps<"/dashboard/roadmap">) {
  const { subject } = await searchParams;
  return <RoadmapOverviewView subject={typeof subject === "string" ? subject : undefined} />;
}
