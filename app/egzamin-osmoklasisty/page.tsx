import type { Metadata } from "next";
import { BookOpen, Languages, Sigma } from "lucide-react";
import { GuidePage, Sources, SubjectsBand } from "@/components/guides/GuidePage";
import { GUIDES } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import { LegalTable, type LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import { Faq } from "@/components/sections/Faq";
import { E8Icon } from "@/components/ui/E8Icon";
import Link from "@/components/ui/Link";
import { day, dayNumber, dayYear, E8, plain, weekday } from "@/lib/exams2027";
import { breadcrumbStructuredData, faqStructuredData, pageMetadata } from "@/lib/seo";

const NAME = `Egzamin ósmoklasisty ${E8.year}`;

export const metadata: Metadata = pageMetadata({
  title: `${NAME}: terminy i zasady`,
  description: `${NAME} trwa od ${dayNumber(E8.first)} do ${plain(day(E8.last))}. Terminy, czas, przybory, wyniki i tematy z polskiego, matematyki i angielskiego. Dane z CKE.`,
  path: "/egzamin-osmoklasisty",
});

const SECTIONS: LegalSection[] = [
  {
    id: "terminy",
    title: "Kiedy jest egzamin",
    body: (
      <>
        <p>
          Egzamin trwa trzy dni, od {dayNumber(E8.first)} do {day(E8.last)} {E8.year} roku. Każdego dnia jest jeden przedmiot, zawsze o&nbsp;9:00.
        </p>
        <LegalTable compact head={["Egzamin", "Termin", "Czas"]} rows={E8.written.map(({ name, date, minutes }) => [name, weekday(date), `${minutes}\u00a0min`])} />
        <p>
          Kto z&nbsp;powodu choroby lub zdarzenia losowego nie przyjdzie w&nbsp;maju, pisze {dayNumber(E8.additional[0])}, {dayNumber(E8.additional[1])} i&nbsp;{day(E8.additional[2])}. <strong>Wyniki</strong> są {day(E8.results)}.
        </p>
      </>
    ),
  },
  {
    id: "arkusz",
    title: "Jak wygląda arkusz",
    body: (
      <>
        <p>W&nbsp;każdym arkuszu są zadania zamknięte, w&nbsp;których wybierasz odpowiedź, i&nbsp;otwarte, w&nbsp;których piszesz ją samodzielnie.</p>
        <p>Odpowiedzi do zadań zamkniętych przenosi się na kartę odpowiedzi. Czas na to jest wliczony w&nbsp;czas egzaminu.</p>
      </>
    ),
  },
  {
    id: "wynik",
    title: "Czy można nie zdać",
    body: (
      <>
        <p>Nie. Egzamin jest obowiązkowy, ale nie ma progu. Wynik nie wpływa na ukończenie szkoły, trzeba tylko przystąpić do egzaminu.</p>
        <p>Na zaświadczeniu są dwie liczby z&nbsp;każdego przedmiotu:</p>
        <ul>
          <li><strong>Wynik procentowy:</strong> jaką część punktów masz.</li>
          <li><strong>Wynik centylowy:</strong> ilu ósmoklasistów w&nbsp;Polsce ma wynik taki sam lub niższy. 70 centyli znaczy, że 70% uczniów ma wynik nie wyższy niż Twój.</li>
        </ul>
      </>
    ),
  },
  {
    id: "przybory",
    title: "Co zabrać",
    body: <p>Długopis lub pióro z&nbsp;czarnym tuszem, a&nbsp;na matematykę także linijkę. Nie można mieć kalkulatora, słownika ani telefonu.</p>,
  },
];

/** Topics the subject pages (components/subjects/data) hold for this exam. */
const SUBJECTS = [
  { icon: Sigma, title: "Matematyka", description: <>Ułamki, procenty, równania, twierdzenie Pitagorasa, pola figur i&nbsp;bryły. <Link href="/math">Wszystkie działy</Link></> },
  { icon: BookOpen, title: "Język polski", description: <>Lektury, części mowy, składnia, interpunkcja, rozprawka i&nbsp;opowiadanie. <Link href="/polish">Wszystkie działy</Link></> },
  { icon: Languages, title: "Język angielski", description: <>Czasy, słownictwo, funkcje językowe, rozumienie ze słuchu i&nbsp;e‑mail. <Link href="/english">Wszystkie działy</Link></> },
];

const FAQS = [
  { question: "Ile trwa egzamin ósmoklasisty?", answer: `Język polski ${E8.written[0].minutes}\u00a0minut, matematyka ${E8.written[1].minutes}, język obcy ${E8.written[2].minutes}. Każdy przedmiot jest innego dnia.` },
  { question: "Czy można korzystać z\u00a0kalkulatora?", answer: "Nie, chyba że uczeń ma przyznane takie dostosowanie." },
  { question: "Jaki język obcy się zdaje?", answer: "Ten, którego uczysz się w\u00a0szkole jako przedmiotu obowiązkowego." },
  { question: "Kiedy są wyniki?", answer: `${dayYear(E8.results)} roku.` },
];

/** /egzamin-osmoklasisty: the 2027 exam's dates and rules, from CKE's documents. */
export default function E8Page() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Egzamin ósmoklasisty", path: "/egzamin-osmoklasisty" }])} />
      <JsonLd data={faqStructuredData(FAQS)} />
      <GuidePage
        mark={
          <p className="flex items-center gap-2 text-body font-medium text-steel">
            <E8Icon className="h-5 w-[27px]" />
            Ósma klasa
          </p>
        }
        heading={NAME}
        sub="Terminy i&nbsp;zasady według CKE oraz tematy, które warto powtórzyć."
        sections={SECTIONS}
        numbered={false}
        after={<Sources of={["timetable", "e8About", "aids"]} />}
      >
        <SubjectsBand heading="Tematy do powtórki" items={SUBJECTS} cta={{ label: "Jak przygotować się do egzaminu", href: GUIDES.prepareE8.path }} />
        <Faq items={FAQS} heading="Pytania o&nbsp;egzamin" className="col-rules-fade border-t-0" />
        <CtaBand title="Zacznij przygotowania do egzaminu" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
