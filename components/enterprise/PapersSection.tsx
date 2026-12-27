import { BookMarked, ChartNoAxesColumn, GraduationCap, Languages, PencilLine, RefreshCcw, Route, ScrollText, Sigma } from "lucide-react";
import { Learner } from "@/components/enterprise/Learner";
import { Marquee } from "@/components/enterprise/Marquee";
import { glue, SampleNote } from "@/components/enterprise/pieces";
import { Sparkline } from "@/components/hero-film/kit";
import { Button } from "@/components/ui/Button";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";
import { SECTION_H2 } from "@/lib/type";

const COVERS = {
  blue: "from-[#bfdbfe] to-[#60a5fa]",
  pink: "from-[#fbcfe8] to-[#c084fc]",
  green: "from-[#bbf7d0] to-[#4ade80]",
  yellow: "from-[#fde68a] to-[#fbbf24]",
  violet: "from-[#ddd6fe] to-[#a78bfa]",
};

type Paper = { exam: "E8" | "Matura"; year: number; subject: IconComponent; cover: keyof typeof COVERS };
const paper = (exam: Paper["exam"], year: number, subject: IconComponent, cover: Paper["cover"]): Paper => ({ exam, year, subject, cover });

/** Only papers the bank has: E8 2019–2026 and Matura (basic) 2023–2026, each in the three subjects. */
const ROWS: { seconds: number; papers: Paper[] }[] = [
  {
    seconds: 95,
    papers: [paper("E8", 2026, BookMarked, "blue"), paper("Matura", 2025, Languages, "pink"), paper("E8", 2024, Sigma, "green"), paper("Matura", 2023, BookMarked, "yellow"), paper("E8", 2022, Languages, "violet"), paper("Matura", 2026, Sigma, "blue"), paper("E8", 2020, Sigma, "yellow"), paper("Matura", 2025, BookMarked, "violet")],
  },
  {
    seconds: 115,
    papers: [paper("E8", 2025, Sigma, "yellow"), paper("Matura", 2024, BookMarked, "violet"), paper("E8", 2023, Languages, "blue"), paper("Matura", 2026, Languages, "green"), paper("E8", 2021, BookMarked, "pink"), paper("Matura", 2023, Sigma, "violet"), paper("E8", 2019, Languages, "green"), paper("Matura", 2024, Sigma, "blue")],
  },
];

export function PapersSection() {
  return (
    <section aria-labelledby="papers-heading" className="relative overflow-clip border-b border-ash bg-white px-4">
      <div className="relative mx-auto max-w-[var(--page-max-width)] border-x border-ash">
        <div
          aria-hidden
          className="absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent_18%,#000_55%,#000_70%,transparent_96%)]"
          style={{ backgroundImage: "radial-gradient(60% 55% at 0% 62%, rgb(251 146 60 / 0.24), transparent), radial-gradient(60% 55% at 100% 62%, rgb(56 189 248 / 0.26), transparent)" }}
        />
        <Reveal className="relative flex flex-col items-center px-5 pb-12 pt-14 text-center sm:pb-20 sm:pt-16">
          <p className="flex items-center gap-2 rounded-full border border-ash bg-white px-3 py-1 text-xs font-medium text-slate">
            <ScrollText className="size-3.5" strokeWidth={1.75} aria-hidden />
            Arkusze CKE
          </p>
          <h2 id="papers-heading" className={cn("mt-5 text-charcoal", SECTION_H2)}>
            Oficjalne arkusze CKE, <br className="hidden sm:block" />
            indywidualna roadmapa nauki
          </h2>
          <p className="mt-4 max-w-[430px] text-balance text-body-lg text-steel sm:text-subheading">{glue("Uczeń rozwiązuje zadania z poprzednich lat, a roadmapa podpowiada, co powtórzyć.")}</p>
          <Button href="/simulation" className="mt-8">
            Zobacz arkusze
          </Button>
        </Reveal>
        <div aria-hidden className="relative select-none overflow-hidden border-t border-black/5 md:h-[512px]">
          <Arcs />
          <div className="relative flex flex-col gap-5 py-6 md:py-[66px]">
            {ROWS.map((row, index) => (
              <Marquee key={row.seconds} seconds={row.seconds} back={index === 1}>
                {row.papers.map((item, slot) => (
                  <PaperCard key={slot} {...item} tilt={slot % 2 ? -5 : 7} />
                ))}
              </Marquee>
            ))}
          </div>
          <div className="relative mx-auto w-[calc(100%-32px)] max-w-[348px] pb-6 md:absolute md:left-1/2 md:top-4 md:w-[348px] md:-translate-x-1/2 md:pb-0">
            <StudentCard />
          </div>
          <div className="absolute inset-x-0 bottom-0 hidden h-24 bg-gradient-to-t from-white to-transparent md:block" />
        </div>
      </div>
    </section>
  );
}

/** Thin arcs that spread from behind the student card. */
function Arcs() {
  return (
    <svg viewBox="0 0 1080 512" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 size-full" fill="none" stroke="rgb(0 0 0 / 0.07)">
      {[230, 300, 370, 440, 510, 580].map((radius) => (
        <ellipse key={radius} cx="540" cy="250" rx={radius} ry={radius * 0.72} />
      ))}
    </svg>
  );
}

function PaperCard({ exam, year, subject: Subject, cover, tilt }: Paper & { tilt: number }) {
  const Mark = exam === "E8" ? E8Icon : MaturaIcon;
  return (
    <div className="h-[180px] w-[126px] shrink-0 rounded-[14px] border border-black/5 bg-white p-1 shadow-sm">
      <div className={cn("relative h-[133px] overflow-hidden rounded-[10px] bg-gradient-to-br", COVERS[cover])}>
        <div className="absolute left-[24px] top-[24px] h-[130px] w-[80px] rounded-md bg-white p-2.5 shadow-md" style={{ transform: `rotate(${tilt}deg)` }}>
          <Mark className="h-6 w-8" />
          <p className="mt-1.5 text-body-sm font-medium leading-none tabular-nums text-charcoal">{year}</p>
          <span className="mt-2.5 block h-1 rounded-full bg-ash" />
          <span className="mt-1.5 block h-1 w-2/3 rounded-full bg-ash" />
          <span className="mt-3 block h-14 border border-ash bg-[linear-gradient(var(--color-ash)_1px,transparent_1px),linear-gradient(90deg,var(--color-ash)_1px,transparent_1px)] bg-[size:8px_8px]" />
        </div>
        <span className="absolute left-0 top-0 grid size-7 place-items-center rounded-br-[10px] bg-white text-charcoal">
          <Subject className="size-3.5" strokeWidth={1.75} />
        </span>
      </div>
      <p className="grid grid-cols-2 pt-1.5 text-center text-xs font-medium leading-[14px] text-charcoal">
        <span>
          <span className="block text-[10px] font-normal text-fog">Egzamin</span>
          {exam}
        </span>
        <span className="tabular-nums">
          <span className="block text-[10px] font-normal text-fog">Rok</span>
          {year}
        </span>
      </p>
    </div>
  );
}

const FACTS = [
  { icon: PencilLine, label: "Rozwiązane zadania", value: "214", curve: [0.3, 0.42, 0.36, 0.55, 0.48, 0.66, 0.6, 0.82] },
  { icon: ChartNoAxesColumn, label: "Poprawność", value: "74%", curve: [0.35, 0.5, 0.44, 0.72, 0.5, 0.42, 0.62, 0.78] },
  { icon: RefreshCcw, label: "Tematy do powtórki", value: "3", curve: [0.8, 0.66, 0.7, 0.52, 0.58, 0.4, 0.44, 0.3] },
];

function StudentCard() {
  return (
    <div className="rounded-[22px] border border-ash bg-white p-2 shadow-lg md:h-[540px]">
      <div className="h-[120px] rounded-[14px]" style={{ backgroundImage: "radial-gradient(70% 120% at 12% 100%, #fb923c, transparent 70%), radial-gradient(60% 130% at 48% 0%, #a78bfa, transparent 72%), radial-gradient(70% 130% at 92% 90%, #38bdf8, transparent 72%), linear-gradient(#312e81, #1e1b4b)" }} />
      <div className="px-3.5">
        <div className="-mt-9 flex items-end justify-between">
          <Learner who="maja" size={72} className="rounded-full ring-4 ring-white" />
          <span className="flex gap-1.5">
            {[Route, PencilLine].map((Icon, index) => (
              <span key={index} className="grid size-9 place-items-center rounded-[10px] bg-paper-mist text-slate">
                <Icon className="size-4" strokeWidth={1.75} />
              </span>
            ))}
          </span>
        </div>
        <div className="mt-2 flex items-end justify-between">
          <p className="text-subheading font-medium leading-tight text-charcoal">
            Maja
            <span className="mt-0.5 flex items-center gap-1.5 text-body font-normal text-fog">
              <GraduationCap className="size-4" strokeWidth={1.75} />
              Matura 2027
            </span>
          </p>
          <SampleNote />
        </div>
        <div className="mt-4 divide-y divide-ash rounded-[14px] border border-ash px-3">
          {FACTS.map((fact, index) => (
            <div key={fact.label} className="flex items-center gap-3 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-mist text-charcoal">
                <fact.icon className="size-4" strokeWidth={1.75} />
              </span>
              <p className="flex-1 text-body-sm leading-tight text-steel">
                {fact.label}
                <span className="mt-0.5 block text-body-lg font-medium tabular-nums text-charcoal">{fact.value}</span>
              </p>
              <Sparkline id={`schools-fact-${index}`} values={fact.curve} width={76} height={26} draw={1} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
