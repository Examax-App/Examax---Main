import { Route } from "lucide-react";
import { RoadmapChanges } from "@/components/agents/RoadmapChanges";
import { glue } from "@/components/agents/parts";
import { GridSection } from "@/components/roadmap/sections";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";

/** The heading on the left over one wide panel with captions under it, as dub.co's home shows each product. */
export function RoadmapSection() {
  return (
    <GridSection labelledBy="changes-heading" className="border-t" innerClassName="pt-16 sm:pt-24">
      <Reveal className="px-4 pb-12 sm:px-10 sm:pb-20">
        <p className="mb-3 flex items-center gap-2 text-base font-medium text-fog">
          <Route className="size-4" strokeWidth={2} aria-hidden />
          Roadmapa
        </p>
        <h2 id="changes-heading" className="text-balance font-satoshi text-3xl font-medium text-charcoal sm:text-4xl md:text-5xl">
          {glue("Napisz, a zaproponuje zmianę planu")}
        </h2>
        <p className="mt-3 max-w-[600px] text-pretty text-base text-fog sm:text-lg">{glue("Masz sprawdzian albo umiesz już temat? Korepetytor AI przygotuje zmianę, a Twoja roadmapa zmieni się dopiero po „Zezwól”.")}</p>
        <Button href="/roadmap" variant="outline" className="mt-8">
          Zobacz roadmapę
        </Button>
      </Reveal>
      <RoadmapChanges />
    </GridSection>
  );
}
