import { BadgePercent, FileText, PencilLine, RefreshCcw, Target } from "lucide-react";
import { Band, BandHeading, Cell, Cells, FADE_IN, LATE, Pick, SampleNote, after } from "@/components/enterprise/pieces";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

export function ResultSection() {
  return (
    <Band labelledBy="result-heading">
      <BandHeading id="result-heading" lines={["Wynik, z którego", "coś wynika"]} action={<Button href="#kontakt">Napisz do nas</Button>}>
        Po arkuszu wiadomo, gdzie zabrakło punktów i co ćwiczyć dalej.
      </BandHeading>
      <Cells columns={2}>
        <Cell wide title="Od razu wiadomo, co dalej" picture={<NextPicture />} link={{ href: "/roadmap", label: "Poznaj roadmapę" }}>
          Examax wskazuje tematy, od których warto zacząć. Uczeń może dodać je do roadmapy albo od razu przećwiczyć.
        </Cell>
        <Cell wide title="Wynik podzielony na działy" picture={<ScorePicture />} link={{ href: "/simulation", label: "Zobacz symulację" }}>
          Raport pokazuje punkty w każdym dziale, więc łatwo zobaczyć, nad czym popracować.
        </Cell>
      </Cells>
    </Band>
  );
}

const WAITING = [
  { icon: PencilLine, topic: "Twierdzenie Pitagorasa", section: "Geometria płaska", place: "top-0" },
  { icon: RefreshCcw, topic: "Kąty w okręgu", section: "Geometria płaska", place: "top-[178px]" },
];

/** The weakest section's topic lies sharp in front; the ones that follow wait above and below it, fading outwards. */
function NextPicture() {
  return (
    <div className="relative h-[270px] w-full max-w-[386px]">
      <div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,rgb(0_0_0/0.35),rgb(0_0_0/0.75)_32%,rgb(0_0_0/0.75)_72%,transparent)]">
        {WAITING.map((card) => (
          <div key={card.topic} className={cn("absolute inset-x-6 h-[92px] rounded-xl border border-ash bg-white px-3 pt-2.5", card.place)}>
            <div className="flex items-center justify-between">
              <span className="grid size-6 place-items-center rounded-full border border-ash text-charcoal">
                <card.icon className="size-3" strokeWidth={1.75} />
              </span>
              <span className="rounded-md bg-soft-blue/60 px-2 py-0.5 text-xs font-medium text-[#1d4ed8]">{card.section}</span>
            </div>
            <p className="mt-2 text-xs text-charcoal">
              Przećwicz: <span className="font-medium">{card.topic}</span>
            </p>
          </div>
        ))}
      </div>
      <div className={cn("absolute inset-x-0 top-[80px]", LATE)} style={after(300)}>
        <div className="rounded-xl border border-ash bg-white p-3.5 shadow-md">
          <div className="flex items-center justify-between">
            <span className="grid size-7 place-items-center rounded-full border border-ash text-charcoal">
              <Target className="size-3.5" strokeWidth={1.75} />
            </span>
            <span className="rounded-md bg-soft-amber px-2 py-0.5 text-xs font-medium text-[#92400e]">Stereometria 1 z 4</span>
          </div>
          <p className="mt-4 text-body-sm text-charcoal">
            Zacznij od tematu: <Pick>Bryły obrotowe</Pick>
          </p>
        </div>
      </div>
    </div>
  );
}

/** Adds up to 42 of 50, the weakest first, as in the app's report. */
const SECTIONS = [
  { name: "Stereometria", points: 1, max: 4 },
  { name: "Geometria płaska", points: 4, max: 6 },
  { name: "Liczby i działania", points: 9, max: 10 },
  { name: "Równania i nierówności", points: 12, max: 13 },
  { name: "Funkcje", points: 16, max: 17 },
];

function ScorePicture() {
  return (
    <div className="flex h-[284px] w-full max-w-[386px] flex-col items-center overflow-hidden [mask-image:linear-gradient(to_bottom,#000_82%,transparent)]">
      <div className="rounded-xl border border-ash bg-white p-1.5">
        <div className="flex divide-x divide-ash rounded-md border border-ash bg-canvas-muted">
          {[
            { icon: BadgePercent, label: "Wynik", value: "84%" },
            { icon: FileText, label: "Punkty", value: "42 z 50" },
          ].map((fact) => (
            <p key={fact.label} className="flex items-center gap-2.5 p-2.5 pr-4 text-xs font-medium leading-4 text-charcoal">
              <span className="grid size-8 place-items-center rounded-md border border-ash bg-white">
                <fact.icon className="size-4" strokeWidth={1.75} />
              </span>
              <span className="whitespace-nowrap">
                <span className="block font-normal text-fog">{fact.label}</span>
                {fact.value}
              </span>
            </p>
          ))}
        </div>
      </div>
      <span className="h-4 w-px shrink-0 bg-ash" />
      <p className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg bg-charcoal pl-1.5 pr-3 text-xs font-medium text-white shadow-md", FADE_IN)} style={after(250)}>
        <span className="grid size-5 place-items-center rounded bg-white">
          <BrandMark className="size-3 text-charcoal" />
        </span>
        Raport
      </p>
      <span className="h-4 w-px shrink-0 bg-ash" />
      <div className="w-full shrink-0 divide-y divide-ash rounded-xl border border-ash bg-white">
        {SECTIONS.map((section, index) => (
          <p key={section.name} className={cn("flex h-9 items-center gap-2.5 px-3 text-xs text-charcoal", LATE)} style={after(500 + index * 130)}>
            <span className={cn("size-2 rounded-full", index === 0 ? "bg-[#f59e0b]" : "bg-[#60a5fa]")} />
            <span className={index === 0 ? "font-medium" : undefined}>{section.name}</span>
            {index === 0 ? <SampleNote className="ml-auto text-[11px]" /> : null}
            <span className={cn("tabular-nums", index === 0 ? "rounded bg-soft-amber px-1.5 font-medium leading-5 text-[#92400e]" : "ml-auto text-steel")}>
              {section.points} z {section.max}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}
