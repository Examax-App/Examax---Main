import { ChartSpline, CircleHelp, Copy, Lightbulb, Timer } from "lucide-react";
import { Face } from "@/components/agents/Face";
import { Parabola, glue } from "@/components/agents/parts";
import { FADE_OUT, LATE, POP, after } from "@/components/enterprise/pieces";
import { Stage } from "@/components/enterprise/Stage";
import { FiveCells, GridSection, SectionHeader, type FeatureCellData } from "@/components/roadmap/sections";
import { cn } from "@/lib/cn";

const STAGE = "group/stage flex size-full select-none items-center justify-center";

const LARGE: FeatureCellData[] = [
  {
    title: "Cisza podczas symulacji",
    description: glue("Na czas arkusza Korepetytor AI się wyłącza, jak na prawdziwym egzaminie. Wraca, gdy oddasz pracę."),
    cta: { label: "Zobacz symulację", href: "/simulation" },
    visual: <Quiet />,
  },
  {
    title: "Kurs z jednego tematu",
    description: glue("Trudny temat dzieli na kroki. Każdy ma wyjaśnienie i zadania CKE, a ostatni sprawdza całość."),
    cta: { label: "Zobacz trening", href: "/training" },
    visual: <CourseSteps />,
  },
];

const SMALL: FeatureCellData[] = [
  {
    title: "Wykresy w rozmowie",
    description: glue("Rysuje funkcje, osie liczbowe i figury, gdy same słowa nie wystarczą."),
    cta: { label: "Zobacz matematykę", href: "/math" },
    visual: <Graph />,
  },
  {
    title: "Pytania obok zadania",
    description: glue("Poproś o inne wyjaśnienie albo podobne zadanie, nie wychodząc z treningu."),
    cta: { label: "Zobacz trening", href: "/training" },
    visual: <Prompts />,
  },
  {
    title: "Pamięć w planie Max",
    description: glue("Zapamiętuje, jak się uczysz. Notatki możesz przejrzeć, usunąć albo wyłączyć."),
    cta: { label: "Porównaj plany", href: "/pricing" },
    visual: <Memory />,
  },
];

/** Two large cells and three small ones, as Dub's startups page sets them. */
export function GridOfFive() {
  return (
    <GridSection labelledBy="control-heading" className="border-t" innerClassName="pt-16 sm:pt-24">
      <SectionHeader id="control-heading" title={"Pomoc na\u00a0Twoich\u00a0zasadach"} sub={glue("Korepetytor AI proponuje, a decyzja zawsze należy do Ciebie.")} actions={[{ label: "Zacznij za darmo", href: "/signup", variant: "primary" }]} />
      <div className="mt-14">
        <FiveCells cells={[...LARGE, ...SMALL]} />
      </div>
    </GridSection>
  );
}

const DOTS = [true, true, true, false, false, false, false, false, false, false];

/** The app's own line over the message field while a paper is being sat (SITTING_LINE, lib/dashboard/engine.ts). */
function Quiet() {
  return (
    <Stage className={cn(STAGE, "flex-col gap-3")}>
      <div className="w-full max-w-[380px] rounded-xl border border-ash bg-white p-4">
        <p className="flex items-center gap-2 text-body font-medium text-charcoal">
          <Timer className="size-4 text-fog" strokeWidth={2} />
          Matura z matematyki
          <span className="ml-auto tabular-nums">2:41:08</span>
        </p>
        <div className="mt-3 grid grid-cols-10 gap-1.5">
          {DOTS.map((done, index) => (
            <span key={index} className={cn("grid h-7 place-items-center rounded-md text-xs tabular-nums", index === 3 ? "border border-charcoal text-charcoal" : done ? "bg-ash text-slate" : "border border-ash text-fog")}>
              {index + 1}
            </span>
          ))}
        </div>
      </div>
      <div className={cn("w-full max-w-[380px] rounded-xl border border-ash bg-white p-4 shadow-md", LATE)} style={after(200)}>
        <p className="flex items-center gap-3 text-body font-medium leading-5 text-charcoal">
          <span className="opacity-50 grayscale">
            <Face size={32} still seed={0} />
          </span>
          {glue("Trwa symulacja. Korepetytor wróci, gdy oddasz arkusz.")}
        </p>
        <p className="mt-3 flex h-10 items-center rounded-lg bg-paper-mist px-3 text-[13px] text-steel">Zapytaj o cokolwiek</p>
      </div>
    </Stage>
  );
}

const STEPS = [
  { name: "Procent z liczby", tasks: "4 zadania" },
  { name: "Podwyżki i obniżki", tasks: "4 zadania" },
  { name: "Punkty procentowe", tasks: "3 zadania" },
  { name: "Zadania z całego tematu", tasks: "5 zadań" },
];

function CourseSteps() {
  return (
    <Stage className={cn(STAGE, "flex-col")}>
      <div className={cn("flex w-full flex-col items-center", FADE_OUT)}>
        <p className="flex items-center gap-2.5 rounded-xl border border-ash bg-white p-3 text-body font-medium text-charcoal ring-4 ring-canvas-muted">
          <Face size={24} still seed={0} />
          Kurs: Procenty
        </p>
        <span className="h-3 w-px bg-smoke" />
        <p className={cn("rounded-lg bg-charcoal px-3 py-1.5 text-xs font-medium text-white", POP)} style={after(200)}>
          4 kroki
        </p>
        <span className="h-3 w-px bg-smoke" />
        <ol className="w-full max-w-[380px] space-y-1.5">
          {STEPS.map((step, index) => (
            <li key={step.name} className={cn("flex h-[38px] items-center gap-3 rounded-lg border border-ash bg-white px-3 text-[13px] text-charcoal", LATE)} style={after(350 + index * 120)}>
              <span className="tabular-nums text-fog">{index + 1}</span>
              <span className="min-w-0 truncate font-medium">{step.name}</span>
              <span className="ml-auto shrink-0 text-steel">{step.tasks}</span>
            </li>
          ))}
        </ol>
      </div>
    </Stage>
  );
}

function Graph() {
  return (
    <Stage className={STAGE}>
      <div className="w-full max-w-[300px] rounded-xl border border-ash bg-white p-3">
        <p className="mb-2 flex items-center gap-2 px-1 text-xs font-medium text-charcoal">
          <ChartSpline className="size-3.5 text-fog" strokeWidth={2} />
          y = x² − 4x + 3
        </p>
        <Parabola />
      </div>
    </Stage>
  );
}

const PROMPTS = [
  { icon: Lightbulb, label: "Wyjaśnij inaczej" },
  { icon: CircleHelp, label: "Dlaczego tak?" },
  { icon: Copy, label: "Podobne zadanie" },
];

function Prompts() {
  return (
    <Stage className={STAGE}>
      <div className="w-full max-w-[280px] rounded-xl border border-ash bg-canvas-muted">
        <p className="-m-px flex items-center gap-2.5 rounded-xl border border-ash bg-white p-3 text-body text-charcoal shadow-subtle">
          <Face size={24} still seed={0} />
          Ile procent ceny zostało?
        </p>
        <div className="space-y-1.5 p-2 pt-2.5">
          {PROMPTS.map((prompt, index) => (
            <p key={prompt.label} className={cn("flex h-10 items-center gap-2.5 rounded-lg border border-ash bg-white px-3 text-[13px] font-medium text-charcoal", LATE)} style={after(150 + index * 160)}>
              <prompt.icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} />
              {prompt.label}
            </p>
          ))}
        </div>
      </div>
    </Stage>
  );
}

const NOTES = [
  { text: "Najpierw przykład, potem wzór", place: "left-0 top-6" },
  { text: "Matura w maju", place: "right-0 top-[72px]" },
  { text: "Myli obwód z polem", place: "left-0 bottom-[46px]" },
  { text: "Uczy się wieczorami", place: "right-0 bottom-1" },
];

function Memory() {
  return (
    <Stage className={STAGE}>
      <div className="relative h-[250px] w-full max-w-[290px]">
        <span className="absolute left-1/2 top-1/2 -ml-9 -mt-9 grid size-[72px] place-items-center rounded-full border border-ash bg-white shadow-sm">
          <Face size={42} still seed={0} />
        </span>
        {NOTES.map((note, index) => (
          <span key={note.text} className={cn("absolute whitespace-nowrap rounded-lg border border-ash bg-white px-2.5 py-1.5 text-xs text-charcoal shadow-subtle", note.place, POP)} style={after(200 + index * 140)}>
            {note.text}
          </span>
        ))}
      </div>
    </Stage>
  );
}
