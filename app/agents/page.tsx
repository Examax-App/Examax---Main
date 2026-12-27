import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { CtaBand } from "@/components/sections/CtaBand";
import { AiHero } from "@/components/agents/AiHero";
import { AskSection } from "@/components/agents/AskSection";
import { RoadmapSection } from "@/components/agents/RoadmapSection";
import { KnowsSection } from "@/components/agents/KnowsSection";
import { TaskSection } from "@/components/agents/TaskSection";
import { GridOfFive } from "@/components/agents/GridOfFive";
import { BuilderSection } from "@/components/agents/BuilderSection";
import { AbilitySection } from "@/components/agents/AbilitySection";
import { StartCards } from "@/components/agents/StartCards";
import { agentFaqs } from "@/components/agents/questions";
import { Faq } from "@/components/sections/Faq";
import { JsonLd } from "@/components/layout/JsonLd";
import { breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Korepetytor AI do matury i egzaminu ósmoklasisty",
  description:
    "Korepetytor AI tłumaczy krok po kroku, układa sprawdziany i planuje naukę, ale zadania rozwiązujesz sam. Pytania do AI masz też w planie Free.",
  keywords: [
    "korepetytor AI",
    "korepetycje online",
    "matura bez korepetytora",
    "pomoc w nauce do matury",
    "AI do nauki matematyki",
    "alternatywa dla korepetycji",
  ],
  path: "/agents",
  social: { description: "Korepetytor, który nie odrabia za Ciebie: prowadzi krok po kroku, aż umiesz to zrobić sam." },
});

/** Korepetytor AI, built from ready dub.co sections (docs/private/brief-2026-12-27-AI-PAGE.md); what it says about the product is proven in the brief's facts list. */
export default function AgentsPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Korepetytor AI", path: "/agents" }])} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-buttons focus:bg-midnight-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Przejdź do treści
      </a>
      <Navbar />
      <main id="main" className="flex-1 bg-white">
        <AiHero />
        <AskSection />
        <RoadmapSection />
        <KnowsSection />
        <TaskSection />
        <GridOfFive />
        <BuilderSection />
        <AbilitySection />
        <StartCards />
        <Faq items={agentFaqs} className="border-t-0" />
        <CtaBand
          title="Ucz się z pomocą AI, nie zamiast siebie"
          sub="Pierwsze pytanie zadasz za darmo."
        />
      </main>
      <Footer />
    </>
  );
}
