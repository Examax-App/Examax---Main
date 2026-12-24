import type { Metadata } from "next";
import { TopicView } from "@/components/dashboard/views/RoadmapViews";
import { TOPICS } from "@/lib/dashboard/curriculum";

export async function generateMetadata({ params }: PageProps<"/dashboard/roadmap/topics/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: TOPICS[decodeURIComponent(id)]?.name ?? "Temat" };
}

export default async function TopicPage({ params }: PageProps<"/dashboard/roadmap/topics/[id]">) {
  const { id } = await params;
  return <TopicView id={decodeURIComponent(id)} />;
}
