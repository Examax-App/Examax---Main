import type { Metadata } from "next";
import { AgentsView } from "@/components/dashboard/views/AiViews";

export const metadata: Metadata = { title: "Korepetytorzy" };

/** `?new=1` opens the builder at once (the chat's tutor menu links here). */
export default async function AgentsPage({ searchParams }: PageProps<"/dashboard/tutor/agents">) {
  const { new: fresh } = await searchParams;
  return <AgentsView startNew={fresh === "1"} />;
}
