import Image from "next/image";
import { Ban, Flag } from "lucide-react";
import { DrawnButton, LATE, Panel, after, glue } from "@/components/enterprise/pieces";
import { YearsPicture } from "@/components/enterprise/SchoolSection";
import { Stage } from "@/components/enterprise/Stage";
import { StageStack } from "@/components/roadmap/ScheduleVisuals";
import { FiveCells, type FeatureCellData } from "@/components/roadmap/sections";
import { TutorChat } from "@/components/training/AutopilotVisuals";
import { CkeIcon } from "@/components/ui/CkeIcon";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";

import clouds from "@/public/about/clouds.jpg";

/*
 * dub.co/about's "Our values": a strip of sky drifting sideways behind the
 * heading (two copies of one tile on a 60s loop, half-transparent, a touch
 * more saturated, cut to a soft oval by a radial mask) and a flag over the
 * title. Under it the values stand on Dub's ruled grid, a picture over each.
 *
 * The sky is Examax's own tile (`public/about/clouds.jpg`, generated to wrap
 * seamlessly), not dub's, and a little stronger and wider than dub's (65%
 * rather than 50%, its fade starting a third of the way out) so it reads
 * on any screen.
 */

const VALUES: FeatureCellData[] = [
  {
    title: "Indywidualna ścieżka nauki",
    description: glue("Każdy zaczyna z innego miejsca. Examax pomaga skupić się na tematach, które wymagają największej pracy, zamiast powtarzać wszystko od początku."),
    visual: <StageStack />,
  },
  {
    title: "Bez reklam",
    description: glue("Nie chcemy przerywać nauki reklamami. Budujemy produkt, który rozwija się dzięki użytkownikom i jakości doświadczenia."),
    visual: <NoAds />,
  },
  {
    title: "Rozumieć, nie kopiować",
    description: glue("Najważniejsze jest zrozumienie rozwiązania. AI pomaga znaleźć drogę, ale to uczeń wykonuje pracę i buduje własne umiejętności."),
    visual: <TutorChat />,
  },
  {
    title: "Ciągle rozwijamy",
    description: glue("Examax rozwija się razem z użytkownikami. Opinie uczniów i nauczycieli pomagają nam poprawiać platformę i budować kolejne funkcje."),
    visual: <Opinion />,
  },
  {
    title: "Materiały zgodne z CKE",
    description: glue("Korzystamy z oficjalnych materiałów egzaminacyjnych CKE. Naszą wartością są narzędzia wokół nich: plan nauki, analiza wyników i środowisko pomagające lepiej przygotować się do egzaminu."),
    visual: <Years />,
  },
];

export function ValuesSection() {
  return (
    <section aria-labelledby="values-heading" className="relative overflow-clip border-b border-ash bg-white px-4">
      <div className="relative z-0 mx-auto max-w-[var(--page-max-width)] border-x border-ash pt-16">
        <div className="relative pt-48">
          {/* The sky, drifting */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-6 left-1/2 h-[calc(100%+3rem)] w-full max-w-2xl -translate-x-1/2 overflow-hidden opacity-[0.65] saturate-[1.25] [mask-image:radial-gradient(closest-side,black_35%,transparent)]"
          >
            <div className="absolute inset-0 flex w-[200vw]">
              {[0, 1].map((copy) => (
                <Image
                  key={copy}
                  src={clouds}
                  alt=""
                  sizes="900px"
                  className={cn(
                    "relative block h-full w-auto max-w-none animate-infinite-scroll [--scroll-duration:60s] [--scroll:-100%] motion-reduce:animate-none",
                    copy === 1 && "-ml-px",
                  )}
                />
              ))}
            </div>
          </div>

          <Reveal className="relative flex flex-col items-center text-center">
            <Flag className="size-6 text-graphite" strokeWidth={1.75} aria-hidden />
            <h2 id="values-heading" className="mt-3 text-balance font-satoshi text-3xl font-medium text-charcoal sm:text-4xl">
              Nasze wartości
            </h2>
          </Reveal>
        </div>

        <div className="mt-24">
          <FiveCells cells={VALUES} />
        </div>
      </div>
    </section>
  );
}

const STAGE = "group/stage flex size-full select-none flex-col items-center justify-center";

/** A task with nothing beside it: the place for an advert is crossed out. */
function NoAds() {
  return (
    <Stage className={cn(STAGE, "gap-3")}>
      <Panel className="max-w-[380px] p-5">
        <p className="text-xs text-fog">Zadanie 6 z{"\u00a0"}15</p>
        <p className="mt-2 text-body font-medium text-charcoal">Oblicz 15% z{"\u00a0"}liczby 240.</p>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center text-body text-charcoal">
          {["24", "36", "40", "48"].map((answer) => (
            <span key={answer} className={cn("rounded-lg border py-2 tabular-nums", answer === "36" ? "border-charcoal" : "border-ash")}>
              {answer}
            </span>
          ))}
        </div>
      </Panel>
      <p className={cn("flex h-16 w-full max-w-[380px] items-center justify-center gap-2 rounded-cards border border-dashed border-smoke text-body text-fog", LATE)} style={after(300)}>
        <Ban className="size-4" strokeWidth={1.75} />
        <span className="line-through">Reklama</span>
      </p>
    </Stage>
  );
}

function Opinion() {
  return (
    <Stage className={STAGE}>
      <Panel className="max-w-[290px] p-4">
        <p className="text-xs font-medium text-charcoal">Co możemy poprawić?</p>
        <p className="mt-2.5 h-[104px] rounded-lg border border-ash px-3 py-2.5 text-body text-steel">
          <span className={LATE} style={after(250)}>
            Więcej zadań z{"\u00a0"}geometrii
          </span>
        </p>
        <DrawnButton className="mt-3">Wyślij opinię</DrawnButton>
      </Panel>
    </Stage>
  );
}

function Years() {
  return (
    <Stage className={cn(STAGE, "gap-4")}>
      <CkeIcon className="h-9 w-auto" />
      <YearsPicture />
    </Stage>
  );
}
