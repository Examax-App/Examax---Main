import { BookMarked, Globe, Languages, Plus, Sigma } from "lucide-react";
import { Learner } from "@/components/enterprise/Learner";
import { Band, BandHeading, DrawnButton, FADE_OUT, LATE, POP, Panel, SampleNote, Tag, after, glue } from "@/components/enterprise/pieces";
import { Stage } from "@/components/enterprise/Stage";
import { FiveCells, type FeatureCellData } from "@/components/roadmap/sections";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { E8Icon } from "@/components/ui/E8Icon";
import { AccentTile } from "@/components/ui/FeaturePill";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { cn } from "@/lib/cn";

const AUDIENCES: FeatureCellData[] = [
  { title: "Szkoły podstawowe", description: glue("Przygotowanie do egzaminu ósmoklasisty z matematyki, języka polskiego i angielskiego."), visual: <Subjects /> },
  { title: "Licea i technika", description: glue("Przygotowanie do matury na zadaniach z arkuszy CKE."), visual: <Papers /> },
  { title: "Małe i duże grupy", description: glue("Możesz zacząć od jednej klasy, a kolejne dołączyć później."), visual: <Groups /> },
  { title: "Nauczyciele i korepetytorzy", description: glue("Uczniowie ćwiczą samodzielnie między zajęciami, każdy na swoim poziomie."), visual: <Levels /> },
  { title: "Szkoły rozpoczynające pracę z\u00a0Examax", description: glue("Niczego nie trzeba instalować, a na początku pomożemy."), visual: <Browser /> },
];

/** Who Examax is for: a picture over each text, two large and three small. */
export function AudienceSection() {
  return (
    <Band labelledBy="audience-heading">
      <BandHeading id="audience-heading" lines={["Dla kogo", "jest Examax"]} action={<Button href="#kontakt">Napisz do nas</Button>}>
        Dla szkół i placówek, które przygotowują uczniów do egzaminu ósmoklasisty lub matury.
      </BandHeading>
      <FiveCells cells={AUDIENCES} />
    </Band>
  );
}

const STAGE = "group/stage flex size-full select-none flex-col items-center justify-center";

const SUBJECTS = [
  { icon: Sigma, accent: "blue", name: "Matematyka" },
  { icon: BookMarked, accent: "green", name: "Język polski" },
  { icon: Languages, accent: "lavender", name: "Język angielski" },
] as const;

function Subjects() {
  return (
    <Stage className={STAGE}>
      <p className="flex h-14 items-center gap-3 rounded-xl border border-ash bg-white px-4 text-body-lg font-medium text-charcoal shadow-md">
        <E8Icon className="h-6 w-9" />
        Egzamin ósmoklasisty
      </p>
      <span className="h-5 w-px bg-smoke" />
      <div className="w-full max-w-[320px] space-y-2">
        {SUBJECTS.map((subject, index) => (
          <p key={subject.name} className={cn("flex h-12 items-center gap-3 rounded-xl border border-ash bg-canvas-muted px-3 text-body font-medium text-charcoal", LATE)} style={after(150 + index * 140)}>
            <AccentTile icon={subject.icon} accent={subject.accent} size="lg" />
            {subject.name}
          </p>
        ))}
      </div>
    </Stage>
  );
}

/** Papers the bank has: Matura (basic) 2023–2026. */
const PAPERS = [
  { year: 2026, subject: SUBJECTS[0], left: "0%" },
  { year: 2025, subject: SUBJECTS[1], left: "6%" },
  { year: 2024, subject: SUBJECTS[2], left: "12%" },
];

function Papers() {
  return (
    <Stage className={cn(STAGE, "items-stretch gap-3 [mask-image:linear-gradient(to_right,#000_70%,transparent)]")}>
      {PAPERS.map((paper, index) => (
        <p key={paper.year} className={cn("flex h-[72px] shrink-0 items-center gap-3 rounded-xl border border-ash bg-white px-4 text-body font-medium text-charcoal", LATE)} style={{ marginLeft: paper.left, ...after(index * 140) }}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-ash bg-gradient-to-b from-[#ede9fe] to-white">
            <MaturaIcon className="h-5 w-7" />
          </span>
          <span className="whitespace-nowrap">Matura {paper.year}</span>
          <span className="flex h-7 items-center gap-2 whitespace-nowrap rounded-md border border-ash bg-canvas-muted px-2 text-[13px] text-steel">
            <paper.subject.icon className="size-3.5" strokeWidth={1.75} />
            {paper.subject.name}
          </span>
        </p>
      ))}
    </Stage>
  );
}

function Seats({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => <span key={index} className="size-9 rounded-full border border-ash bg-canvas-muted" />);
}

function Groups() {
  return (
    <Stage className={cn(STAGE, "gap-2.5")}>
      <Panel className="max-w-[290px] p-4">
        <p className="text-xs font-medium text-charcoal">Jedna klasa</p>
        <p className="mt-3 flex gap-1.5">
          {(["maja", "kacper", "zuzanna", "szymon"] as const).map((who) => (
            <Learner key={who} who={who} size={36} className="rounded-full" />
          ))}
          <Seats count={2} />
        </p>
      </Panel>
      {["Kolejna klasa", "Kolejna klasa"].map((name, index) => (
        <p key={index} className={cn("flex h-12 w-full max-w-[290px] items-center gap-2.5 rounded-cards border border-dashed border-smoke px-4 text-xs font-medium text-steel", LATE, index > 0 && "opacity-60")} style={after(300 + index * 200)}>
          <Plus className="size-4" strokeWidth={1.75} />
          {name}
        </p>
      ))}
    </Stage>
  );
}

const LEVELS = [
  { who: "maja", name: "Maja", topic: "Ułamki", level: "Łatwy", tone: "green" },
  { who: "kacper", name: "Kacper", topic: "Procenty", level: "Średni", tone: "amber" },
  { who: "szymon", name: "Szymon", topic: "Równania", level: "Trudny", tone: "blue" },
] as const;

function Levels() {
  return (
    <Stage className={cn(STAGE, "gap-2.5")}>
      {LEVELS.map((row, index) => (
        <p key={row.name} className={cn("flex h-[58px] w-full max-w-[290px] items-center gap-3 rounded-xl border border-ash bg-white px-2.5 text-xs font-medium text-charcoal", LATE)} style={after(index * 160)}>
          <Learner who={row.who} size={36} className="rounded-lg" />
          <span>
            {row.name}
            <span className="mt-0.5 block font-normal text-steel">{row.topic}</span>
          </span>
          <span className="ml-auto flex">
            <Tag tone={row.tone}>{row.level}</Tag>
          </span>
        </p>
      ))}
      <SampleNote className="mt-1" />
    </Stage>
  );
}

function Browser() {
  return (
    <Stage className={STAGE}>
      <div className={cn("w-full max-w-[290px]", FADE_OUT)}>
        <div className="h-[250px] overflow-hidden rounded-xl border border-ash bg-white">
          <p className="flex h-11 items-center gap-1.5 border-b border-ash bg-canvas-muted px-3">
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="size-2 rounded-full bg-smoke" />
            ))}
            <span className="ml-2 flex h-7 flex-1 items-center gap-2 rounded-md border border-ash bg-white px-2.5 text-xs text-steel">
              <Globe className="size-3.5" strokeWidth={1.75} />
              examax.app
            </span>
          </p>
          <div className="flex flex-col items-center px-6 pt-8 text-center">
            <span className={cn("grid size-12 place-items-center rounded-xl bg-gradient-to-b from-[#404040] to-black shadow-lg", POP)} style={after(200)}>
              <BrandMark className="size-6 text-white" />
            </span>
            <p className="mt-4 text-body font-medium text-charcoal">Witaj w{"\u00a0"}Examax</p>
            <DrawnButton className="mt-4 w-full">Zacznij naukę</DrawnButton>
          </div>
        </div>
      </div>
    </Stage>
  );
}
