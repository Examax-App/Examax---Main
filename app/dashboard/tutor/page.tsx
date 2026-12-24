import type { Metadata } from "next";
import { AiIntro } from "@/components/dashboard/ai/Intro";
import { TutorWorkspace } from "@/components/dashboard/ai/Workspace";

export const metadata: Metadata = { title: "Korepetytor AI" };

/**
 * `?q=` fills the composer (links from the roadmap and analytics); `?agent=` picks who answers.
 * The introduction shows here only, once: Korepetytor's other pages (Pamięć AI, Historia…) open directly.
 */
export default async function TutorPage({ searchParams }: PageProps<"/dashboard/tutor">) {
  const { q, agent } = await searchParams;
  return (
    <>
      <TutorWorkspace q={typeof q === "string" ? q : undefined} agent={typeof agent === "string" ? agent : undefined} />
      <AiIntro />
    </>
  );
}
