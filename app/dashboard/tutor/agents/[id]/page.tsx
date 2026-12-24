import type { Metadata } from "next";
import { AgentDetailView } from "@/components/dashboard/views/AiViews";

export const metadata: Metadata = { title: "Korepetytor" };

/** One tutor's page: `tutor` is Korepetytor AI itself, anything else a tutor the student made. */
export default async function AgentPage({ params }: PageProps<"/dashboard/tutor/agents/[id]">) {
  const { id } = await params;
  return <AgentDetailView id={decodeURIComponent(id)} />;
}
