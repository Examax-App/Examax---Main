import { CalendarCheck, Clock, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { DisplayCards, type DisplayCardItem } from "@/components/ui/DisplayCards";
import { AccentTile } from "@/components/ui/FeaturePill";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";
import { SECTION_H2 } from "@/lib/type";

/** The stack, back to front: the tutor's lesson, Examax between lessons, and the plan that ties them together. */
const CARDS: DisplayCardItem[] = [
  {
    icon: Clock,
    accent: "tangerine",
    title: "Korepetycje",
    description: "Omawiasz to, co sprawia Ci trudność",
    date: "W ustalonym terminie",
  },
  {
    icon: PencilLine,
    accent: "blue",
    title: "Examax Pro",
    description: "Zadania CKE, roadmapa i Korepetytor AI",
    date: "Uczysz się, kiedy chcesz",
  },
  {
    icon: CalendarCheck,
    accent: "green",
    title: "Uczysz się z planem",
    description: "Wiesz, co zrobić dziś i do czego wrócić później",
    date: "Przez cały rok szkolny",
  },
];

/**
 * Examax beside a tutor: the lesson is for what is hard, and Examax shows
 * what to practise between lessons and keeps the progress.
 *
 * One band: eyebrow, heading, sub and CTAs on the left, and beside them the
 * skewed card stack (`ui/DisplayCards`). It makes no claim about cost.
 */
export function TutoringCompare() {
  return (
    <section id="value" aria-labelledby="value-heading" className="border-t border-ash bg-white">
      <div className="col-rules">
        <Container className="grid items-center gap-16 py-20 lg:grid-cols-2">
          <Reveal>
            <div className="flex items-center gap-2.5 text-[12px] font-medium leading-5 text-steel">
              <AccentTile icon={CalendarCheck} accent="green" size="sm" />
              Examax i&nbsp;korepetycje
            </div>
            <h2 id="value-heading" className={cn("mt-3 max-w-xl text-charcoal", SECTION_H2)}>
              Plan, zadania i wyjaśnienia wtedy, kiedy się uczysz.
            </h2>
            <p className="mt-3 max-w-xl text-pretty text-body-xl text-fog">
              Na zajęciach pracujesz z&nbsp;korepetytorem. Między nimi Examax pokazuje, co przećwiczyć, i&nbsp;zapisuje Twoje postępy.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="/signup" variant="primary" size="lg">
                Zacznij za darmo
              </Button>
              <Button href="/pricing" variant="outline" size="lg">
                Zobacz cennik
              </Button>
            </div>
          </Reveal>
          <Reveal delay={120} className="flex justify-center py-10 lg:justify-start lg:pl-8">
            {/* The fan is wider than a phone; scaled there, not clipped, so the hover lift stays whole. */}
            <div className="max-sm:scale-[0.82]">
              <DisplayCards items={CARDS} className="-translate-x-6 sm:-translate-x-12" />
            </div>
          </Reveal>
        </Container>
      </div>
    </section>
  );
}
