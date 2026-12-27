import { PencilLine, Route, Timer } from "lucide-react";
import { glue } from "@/components/agents/parts";
import { GridSection } from "@/components/roadmap/sections";
import { GridPattern } from "@/components/training/GridPattern";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import Link from "@/components/ui/Link";
import type { IconComponent } from "@/lib/icon";

const CARDS: Array<{ title: string; line: string; href: string; icon: IconComponent; accent: Accent }> = [
  { title: "Trening zadań", line: "Zadania CKE sprawdzane od razu.", href: "/training", icon: PencilLine, accent: "green" },
  { title: "Roadmapa nauki", line: "Tematy do egzaminu ułożone po kolei.", href: "/roadmap", icon: Route, accent: "blue" },
  { title: "Symulacja egzaminu", line: "Pełny arkusz CKE i czas jak na sali.", href: "/simulation", icon: Timer, accent: "lavender" },
];

/** Dub's "All you need to get started": three cards, a faint slanted grid in each one's corner. */
export function StartCards() {
  return (
    <GridSection labelledBy="start-heading" innerClassName="px-4 py-16 sm:px-8 sm:py-24">
      <h2 id="start-heading" className="text-balance text-center font-satoshi text-3xl font-medium text-charcoal sm:text-4xl">
        Od czego zacząć
      </h2>
      <ul className="mt-12 grid gap-4 md:grid-cols-3 md:gap-6">
        {CARDS.map((card) => (
          <li key={card.href} className="relative flex min-h-[200px] flex-col justify-end overflow-hidden rounded-2xl border border-ash bg-canvas-muted p-6 transition-colors duration-200 hover:border-smoke">
            <div aria-hidden className="absolute inset-0 [mask-image:linear-gradient(215deg,black_10%,transparent_65%)]">
              <div className="absolute inset-x-0 -top-24 h-[360px] -skew-y-[18deg]">
                <GridPattern id={`start-grid-${card.accent}`} size={72} className="inset-0 text-ash" />
                <span className="absolute left-[216px] top-[73px] size-[71px] bg-black/[0.025]" />
              </div>
            </div>
            <AccentTile icon={card.icon} accent={card.accent} size="lg" className="relative" />
            <h3 className="mt-4 text-body-lg font-semibold text-charcoal">
              <Link href={card.href} className="focus-ring rounded-sm after:absolute after:inset-0 after:z-10">
                {card.title}
              </Link>
            </h3>
            <p className="relative mt-2 text-pretty text-body text-steel">{glue(card.line)}</p>
          </li>
        ))}
      </ul>
    </GridSection>
  );
}
