import { Users } from "lucide-react";
import { TutorBuilder } from "@/components/agents/TutorBuilder";
import { glue } from "@/components/agents/parts";
import { GridSection, SectionHeader } from "@/components/roadmap/sections";

/** The centred header over one wide window, as dub.co/links shows its link builder. */
export function BuilderSection() {
  return (
    <GridSection labelledBy="builder-heading" innerClassName="pt-16 sm:pt-24">
      <SectionHeader id="builder-heading" icon={Users} eyebrow="Własny korepetytor" title={glue("Stwórz korepetytora do jednego celu")} sub={glue("Wybierz mu twarz, głos i zadanie. Ty decydujesz, co może robić.")} />
      <div className="mt-14 bg-gradient-to-b from-white to-paper-mist px-3 pb-16 sm:px-8 sm:pb-24">
        <TutorBuilder />
      </div>
    </GridSection>
  );
}
