import type { Metadata } from "next";
import { ChaptersView } from "@/components/dashboard/views/RoadmapViews";

export const metadata: Metadata = { title: "Działy" };

export default async function ChaptersPage({ searchParams }: PageProps<"/dashboard/roadmap/chapters">) {
  const { subject } = await searchParams;
  return <ChaptersView subject={typeof subject === "string" ? subject : undefined} />;
}
