import type { Metadata } from "next";
import { ArrowRight, CalendarDays, ClipboardList, GraduationCap, PencilLine, Target } from "lucide-react";
import { GuideFrame } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import { GridSection } from "@/components/roadmap/sections";
import { CtaBand } from "@/components/sections/CtaBand";
import { E8Icon } from "@/components/ui/E8Icon";
import Link from "@/components/ui/Link";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { day, dayNumber, E8, MATURA } from "@/lib/exams2027";
import { breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Poradniki do matury i egzaminu ósmoklasisty",
  description: `Jak zaplanować naukę, co robić na ostatniej prostej i jak poprawić wynik. Krótkie poradniki do matury i egzaminu ósmoklasisty ${MATURA.year}.`,
  path: GUIDES_PATH,
});

const ICON = "size-4 text-electric-blue";
const LIST = [
  { ...GUIDES.learnWithExamax, mark: <GraduationCap className={ICON} strokeWidth={2} aria-hidden /> },
  { ...GUIDES.buildTraining, mark: <PencilLine className={ICON} strokeWidth={2} aria-hidden /> },
  { ...GUIDES.prepareMatura, mark: <CalendarDays className={ICON} strokeWidth={2} aria-hidden /> },
  { ...GUIDES.beforeMatura, mark: <ClipboardList className={ICON} strokeWidth={2} aria-hidden /> },
  { ...GUIDES.improveMatura, mark: <Target className={ICON} strokeWidth={2} aria-hidden /> },
  { ...GUIDES.prepareE8, mark: <CalendarDays className={ICON} strokeWidth={2} aria-hidden /> },
  { path: "/matura", heading: `Matura ${MATURA.year}`, line: `Terminy, przedmioty i\u00a0zasady. Pierwszy egzamin ${day(MATURA.first)}.`, mark: <MaturaIcon className="h-4 w-[22px]" /> },
  { path: "/egzamin-osmoklasisty", heading: `Egzamin ósmoklasisty ${E8.year}`, line: `Terminy i\u00a0zasady. Egzamin od ${dayNumber(E8.first)} do ${day(E8.last)}.`, mark: <E8Icon className="h-4 w-[22px]" /> },
];

/** /poradniki: the guides, then the two exam pages. */
export default function GuidesPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }])} />
      <GuideFrame heading="Poradniki" sub="Jak się uczyć do matury i&nbsp;egzaminu ósmoklasisty.">
        <GridSection>
          <ul className="grid grid-cols-1 gap-px bg-ash sm:grid-cols-2">
            {LIST.map(({ path, heading, line, mark }) => (
              <li key={path} className="bg-white">
                <Link href={path} className="focus-ring group flex h-full flex-col items-start gap-2 p-8 transition-colors hover:bg-canvas-muted sm:px-12 sm:py-10">
                  <span className="flex h-4 items-center">{mark}</span>
                  <h2 className="mt-2 text-pretty font-satoshi text-xl font-medium text-graphite">
                    {heading}
                    {"\u00a0"}
                    <ArrowRight className="mb-0.5 ml-1 inline size-4 text-fog transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden />
                  </h2>
                  <p className="text-pretty text-body text-fog">{line}</p>
                </Link>
              </li>
            ))}
          </ul>
        </GridSection>
        {/* The reference's empty ruled strip before the CTA notch */}
        <GridSection innerClassName="h-12" />
        <CtaBand title="Zacznij od pierwszego tematu" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuideFrame>
    </>
  );
}
