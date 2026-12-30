import type { Metadata } from "next";
import { BookOpen, Languages, Sigma } from "lucide-react";
import { GuidePage, Sources, SubjectsBand } from "@/components/guides/GuidePage";
import { GUIDES } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import { LegalTable, type LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import { Faq } from "@/components/sections/Faq";
import Link from "@/components/ui/Link";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { CKE, day, dayNumber, dayYear, MATURA, plain, weekday } from "@/lib/exams2027";
import { breadcrumbStructuredData, faqStructuredData, pageMetadata } from "@/lib/seo";

const NAME = `Matura ${MATURA.year}`;

export const metadata: Metadata = pageMetadata({
  title: `${NAME}: terminy, przedmioty i zasady`,
  description: `${NAME} zaczyna się ${plain(day(MATURA.first))}. Terminy egzaminów, przedmioty obowiązkowe i rozszerzone, próg zdania, przybory i plan przygotowań. Dane z CKE.`,
  path: "/matura",
});

const SECTIONS: LegalSection[] = [
  {
    id: "terminy",
    title: `Kiedy jest matura ${MATURA.year}`,
    body: (
      <>
        <p>
          Matura pisemna trwa od {dayNumber(MATURA.first)} do {day(MATURA.writtenLast)} {MATURA.year} roku, a&nbsp;ustna do {day(MATURA.oralLast)}. Trzy egzaminy obowiązkowe są pierwszego, drugiego i&nbsp;trzeciego dnia, zawsze o&nbsp;9:00.
        </p>
        <LegalTable compact head={["Egzamin", "Termin", "Czas"]} rows={MATURA.written.map(({ name, date, minutes }) => [name, weekday(date), `${minutes}\u00a0min`])} />
        <p>
          Godzinę matury ustnej ustala szkoła. Terminy pozostałych przedmiotów są w&nbsp;<a href={CKE.timetable} target="_blank" rel="noopener noreferrer">harmonogramie CKE</a>.
        </p>
        <p>
          <strong>Wyniki</strong> poznasz {day(MATURA.results)}. <strong>Poprawka</strong> jest {day(MATURA.resit.written)} (pisemna) i&nbsp;{day(MATURA.resit.oral)} (ustna), a&nbsp;jej wyniki {day(MATURA.resit.results)}.
        </p>
      </>
    ),
  },
  {
    id: "matura-podstawowa",
    title: "Co trzeba zdawać",
    body: (
      <>
        <ul>
          <li><strong>Pisemnie, poziom podstawowy:</strong> język polski, matematyka i&nbsp;język obcy.</li>
          <li><strong>Ustnie:</strong> język polski i&nbsp;język obcy, ten sam co w&nbsp;części pisemnej.</li>
          <li><strong>Jeden przedmiot dodatkowy, poziom rozszerzony.</strong> Możesz dobrać jeszcze najwyżej pięć.</li>
        </ul>
        <p>Zamiast języka obcego można wybrać łacinę. Wtedy nie ma egzaminu ustnego z&nbsp;języka.</p>
        <p>
          Deklarację składa się w&nbsp;szkole do {day(MATURA.declaration)}. W&nbsp;{MATURA.year} roku to niedziela, więc CKE dopuszcza też {day(MATURA.declarationLast)}.
        </p>
      </>
    ),
  },
  {
    id: "zasady-zdania",
    title: "Kiedy matura jest zdana",
    body: (
      <>
        <p>
          Trzeba mieć co najmniej 30% punktów z&nbsp;każdego egzaminu obowiązkowego, pisemnego i&nbsp;ustnego. W&nbsp;2027 roku do przedmiotu dodatkowego wystarczy przystąpić: nie ma w&nbsp;nim progu, ale jego wynik często liczy się na studiach.
        </p>
        <p><strong>Od 2028 roku</strong> 30% trzeba będzie mieć także z&nbsp;co najmniej jednego przedmiotu dodatkowego.</p>
        <p>Kto przystąpił do wszystkich wymaganych egzaminów i&nbsp;nie zdał tylko jednego obowiązkowego, może go poprawić w&nbsp;sierpniu.</p>
      </>
    ),
  },
  {
    id: "matura-rozszerzona",
    title: "Poziom rozszerzony",
    body: (
      <>
        <p>Arkusz rozszerzony obejmuje materiał podstawowy i&nbsp;rozszerzony. Z&nbsp;matematyki dochodzą między innymi: pochodna funkcji, optymalizacja, granice ciągów oraz twierdzenia sinusów i&nbsp;cosinusów.</p>
        <p>Przy wyborze przedmiotu sprawdź, czego wymaga kierunek studiów. Zasady rekrutacji ogłasza każda uczelnia.</p>
      </>
    ),
  },
  {
    id: "przybory",
    title: "Co zabrać",
    body: (
      <>
        <p>Długopis z&nbsp;czarnym tuszem, nieścieralny. Rysunki też robi się długopisem.</p>
        <p>Na matematyce potrzebne są linijka, cyrkiel i&nbsp;kalkulator prosty; szkoła powie, co zapewnia. Wybrane wzory matematyczne dostaniesz na sali. Telefonu nie wolno wnosić.</p>
      </>
    ),
  },
];

/** Topics the subject pages (components/subjects/data) hold for the matura. */
const SUBJECTS = [
  { icon: Sigma, title: "Matematyka", description: <>Funkcja kwadratowa, ciągi, trygonometria i&nbsp;procenty. <Link href="/math">Wszystkie działy</Link></> },
  { icon: BookOpen, title: "Język polski", description: <>Lektury, epoki i&nbsp;wypracowanie. <Link href="/polish">Wszystkie działy</Link></> },
  { icon: Languages, title: "Język angielski", description: <>Rozumienie ze słuchu, środki językowe i&nbsp;e‑mail. <Link href="/english">Wszystkie działy</Link></> },
];

const FAQS = [
  { question: "Czy matura z\u00a0matematyki jest obowiązkowa?", answer: "Tak, na poziomie podstawowym." },
  { question: "Ile trzeba mieć procent, żeby zdać?", answer: "Co najmniej 30% z\u00a0każdego przedmiotu obowiązkowego, osobno w\u00a0części pisemnej i\u00a0ustnej." },
  { question: "Czy rozszerzenie można oblać?", answer: "W\u00a02027 roku nie ma w\u00a0nim progu, wystarczy przystąpić do jednego przedmiotu dodatkowego. Od 2028 roku trzeba będzie mieć z\u00a0niego co najmniej 30%." },
  { question: `Kiedy są wyniki matury ${MATURA.year}?`, answer: `${dayYear(MATURA.results)} roku.` },
  {
    question: "Co, jeśli zachoruję w\u00a0dniu egzaminu?",
    answer: `Jest termin dodatkowy, od ${dayNumber(MATURA.additional.first)} do ${day(MATURA.additional.last)}. Zgodę wydaje dyrektor okręgowej komisji egzaminacyjnej, więc od razu skontaktuj się ze szkołą.`,
  },
];

/** /matura: the 2027 session's dates and rules, from CKE's documents. */
export default function MaturaPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Matura", path: "/matura" }])} />
      <JsonLd data={faqStructuredData(FAQS)} />
      <GuidePage
        mark={
          <p className="flex items-center gap-2 text-body font-medium text-steel">
            <MaturaIcon className="h-5 w-[27px]" />
            Egzamin maturalny
          </p>
        }
        heading={NAME}
        sub="Terminy, przedmioty i&nbsp;zasady według CKE oraz tematy, od których warto zacząć."
        sections={SECTIONS}
        numbered={false}
        after={<Sources of={["timetable", "maturaInfo", "maturaAbout", "aids"]} />}
      >
        <SubjectsBand heading="Od czego zacząć naukę" items={SUBJECTS} cta={{ label: GUIDES.prepareMatura.heading, href: GUIDES.prepareMatura.path }} />
        <Faq items={FAQS} heading="Pytania o&nbsp;maturę" className="col-rules-fade border-t-0" />
        <CtaBand title="Zacznij przygotowania do matury" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
