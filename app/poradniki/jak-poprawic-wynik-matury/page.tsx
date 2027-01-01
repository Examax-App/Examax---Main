import type { Metadata } from "next";
import { GuidePage, Sources } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import type { LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { CKE, day, MATURA } from "@/lib/exams2027";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.improveMatura;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "gdzie-uciekaja-punkty",
    title: "Policz, gdzie uciekają punkty",
    body: (
      <>
        <p>Po każdym arkuszu wpisz przy zadaniu jeden z&nbsp;trzech powodów:</p>
        <ul>
        <li><strong>Nie wiem:</strong> brakuje tematu, wracasz do teorii.</li>
        <li><strong>Pomyłka:</strong> umiesz, ale zgubił się znak albo słowo w&nbsp;poleceniu.</li>
        <li><strong>Czas:</strong> nie było kiedy.</li>
        </ul>
        <p>Po trzech arkuszach widać, który powód się powtarza. Każdy wymaga czegoś innego.</p>
      </>
    ),
  },
  {
    id: "zasady-oceniania",
    title: "Czytaj zasady oceniania",
    body: (
      <>
        <p>
          CKE publikuje je przy każdym arkuszu. Pokazują, za co są punkty. W&nbsp;zadaniu 10 z&nbsp;<a href={CKE.marking2026} target="_blank" rel="noopener noreferrer">matury podstawowej z&nbsp;matematyki 2026</a> za samo obliczenie pierwiastków był jeden punkt z&nbsp;dwóch, nawet bez końcowej odpowiedzi.
        </p>
        <p>Dlatego zapisuj początek rozwiązania, także wtedy, gdy nie znasz końca.</p>
      </>
    ),
  },
  {
    id: "powrot-do-bledow",
    title: "Wracaj do błędów",
    body: (
      <>
        <p>Rozwiąż to samo zadanie jeszcze raz po dwóch dniach, bez patrzenia w&nbsp;rozwiązanie. Jeśli wyjdzie, wróć do niego za tydzień. Jeśli nie, zrób trzy podobne.</p>
      </>
    ),
  },
  {
    id: "cwicz-z-zegarkiem",
    title: "Ćwicz z zegarkiem",
    body: (
      <>
        <p>
          Podziel czas na części przed startem. Na matematyce podstawowej masz {MATURA.written[1].minutes}&nbsp;minut: zostaw ostatnie 20 na sprawdzenie i&nbsp;kartę odpowiedzi. Jeśli zadanie stoi w&nbsp;miejscu dłużej niż kilka minut, zaznacz je i&nbsp;idź dalej.
        </p>
      </>
    ),
  },
  {
    id: "proste-rzeczy",
    title: "Sprawdź proste rzeczy",
    body: (
      <>
        <p>Jednostki, znak przed liczbą, liczba punktów w&nbsp;poleceniu, słowo „nie”. W&nbsp;języku polskim i&nbsp;angielskim: czy tekst odpowiada na każdy punkt polecenia.</p>
      </>
    ),
  },
  {
    id: "poprawka",
    title: "Popraw wynik, jeśli matura już była",
    body: (
      <>
        <p>
          Kto przystąpił do wszystkich wymaganych egzaminów i&nbsp;nie zdał tylko jednego obowiązkowego, może go poprawić {day(MATURA.resit.written)} (część pisemna) albo {day(MATURA.resit.oral)} (ustna).
        </p>
        <p>W&nbsp;kolejnych latach można też podwyższyć wynik albo dobrać nowy przedmiot. Po podwyższeniu dostaje się aneks do świadectwa.</p>
      </>
    ),
  },
];

/** /poradniki/jak-poprawic-wynik-matury: where the points go, and what to do about each reason. */
export default function ImproveMaturaPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Najwięcej daje poprawianie tego, co już prawie umiesz. Potrzebny jest arkusz, zasady oceniania i&nbsp;lista błędów.</>}
        sections={SECTIONS}
        after={
          <>
            <p>
              W&nbsp;Examax tematy, w&nbsp;których zdarzają się błędy, wracają w&nbsp;„Do powtórki”. <Link href="/training">Zobacz trening</Link>. Dalej: <Link href={GUIDES.buildTraining.path}>{GUIDES.buildTraining.heading}</Link>, <Link href={GUIDES.beforeMatura.path}>{GUIDES.beforeMatura.heading}</Link>, <Link href="/matura">Matura {MATURA.year}</Link>.
            </p>
            <Sources of={["marking2026", "maturaInfo", "timetable"]} />
          </>
        }
      >
        <CtaBand title="Znajdź swoje słabe tematy" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
