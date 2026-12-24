import Link from "@/components/ui/Link";
import { Workflow } from "lucide-react";
import { FeatureCell, GridSection, SectionHeader } from "@/components/roadmap/sections";
import { ConnectedHub } from "@/components/agents/WorkVisuals";

/**
 * How the agents work — the band after the builder. The house feature grid
 * (dub.co/links', as /roadmap and /progress run it), one row deep, carrying
 * the card under Grok Bot's window that says it works where you learn.
 */
export function WorkSection() {
  return (
    <GridSection id="work" labelledBy="work-heading" innerClassName="pt-20 sm:pt-24">
      <SectionHeader
        id="work-heading"
        icon={Workflow}
        eyebrow="Jak pracują"
        title="Znają Twój postęp, więc od razu wiedzą, gdzie jesteś"
        sub="Pomocnicy korzystają z Twojego treningu, roadmapy i postępów, więc nie musisz za każdym razem zaczynać od początku. Zadania nadal rozwiązujesz sam."
      />
      <div className="mt-14">
        {/* The routine's card (RoutineCard) comes back beside this cell once the app has routines */}
        <div className="border-t border-ash">
          <div className="mx-auto max-w-[540px]">
            <FeatureCell
              cell={{
                title: "Pracuje tam, gdzie się uczysz",
                description: (
                  <>
                    Agent widzi Twój <Link href="/training">trening</Link>, roadmapę i postępy. Nie musisz niczego przeklejać ani tłumaczyć od nowa —
                    wie, nad czym pracujesz.
                  </>
                ),
                cta: { label: "Zobacz trening", href: "/training" },
                visual: <ConnectedHub />,
              }}
            />
          </div>
        </div>
      </div>
    </GridSection>
  );
}
