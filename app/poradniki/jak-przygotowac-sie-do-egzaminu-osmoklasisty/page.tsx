import type { Metadata } from "next";
import { GuidePage, Sources } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import type { LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { CKE, day, dayNumber, E8 } from "@/lib/exams2027";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.prepareE8;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "co-juz-umiesz",
    title: "Sprawdź, co już umiesz",
    body: (
      <>
        <p>
          Rozwiąż jeden <a href={CKE.e8Papers} target="_blank" rel="noopener noreferrer">arkusz CKE</a> z&nbsp;każdego przedmiotu. Możesz podzielić go na dwa dni. Zapisz tematy, w&nbsp;których były błędy.
        </p>
      </>
    ),
  },
  {
    id: "plan-od-stycznia",
    title: "Rozłóż naukę od stycznia do maja",
    body: (
      <>
        <ul>
        <li><strong>Styczeń i&nbsp;luty:</strong> z&nbsp;matematyki ułamki, procenty, wyrażenia algebraiczne i&nbsp;równania. Z&nbsp;polskiego lektury, które już były na lekcjach.</li>
        <li><strong>Marzec:</strong> z&nbsp;matematyki twierdzenie Pitagorasa, pola figur i&nbsp;bryły. Z&nbsp;polskiego rozprawka i&nbsp;opowiadanie, po jednym na dwa tygodnie.</li>
        <li><strong>Kwiecień:</strong> jeden arkusz w&nbsp;tygodniu, za każdym razem z&nbsp;innego przedmiotu, w&nbsp;pełnym czasie.</li>
        <li><strong>Początek maja:</strong> tylko powtórki i&nbsp;lista błędów.</li>
        </ul>
        <p>Angielski rób cały czas po trochu: kilka minut słuchania i&nbsp;pięć nowych słów dziennie.</p>
      </>
    ),
  },
  {
    id: "zadania-otwarte",
    title: "Ćwicz zadania otwarte",
    body: (
      <>
        <ul>
        <li><strong><Link href="/math">Matematyka</Link>:</strong> zapisuj wszystkie obliczenia, bo kalkulatora nie ma.</li>
        <li><strong><Link href="/polish">Język polski</Link>:</strong> zacznij od planu: teza, dwa argumenty, przykłady z&nbsp;lektury, zakończenie.</li>
        <li><strong><Link href="/english">Język angielski</Link>:</strong> sprawdź, czy e‑mail odpowiada na każdy punkt polecenia.</li>
        </ul>
      </>
    ),
  },
  {
    id: "ostatni-tydzien",
    title: "Zostaw ostatni tydzień na powtórki",
    body: (
      <>
        <p>Nie zaczynaj nowych tematów. Przygotuj dwa długopisy z&nbsp;czarnym tuszem i&nbsp;linijkę. Przećwicz przenoszenie odpowiedzi na kartę, bo czas na to jest wliczony w&nbsp;egzamin.</p>
      </>
    ),
  },
];

/** /poradniki/jak-przygotowac-sie-do-egzaminu-osmoklasisty: a study plan for the eighth grade. */
export default function PrepareE8Page() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Egzamin jest od {dayNumber(E8.first)} do {day(E8.last)} {E8.year} roku. Wystarczy 30&nbsp;minut dziennie, cztery albo pięć razy w&nbsp;tygodniu.</>}
        sections={SECTIONS}
        after={
          <>
            <p><strong>Dla rodziców:</strong> tego egzaminu nie można nie zdać. Pomaga stała pora nauki i&nbsp;pytanie „co dziś było trudne?”, a&nbsp;nie „ile punktów?”.</p>
            <p>
              W&nbsp;Examax <Link href="/training">Trening</Link> to zadania z&nbsp;arkuszy CKE według tematów. Terminy i&nbsp;zasady są na stronie <Link href="/egzamin-osmoklasisty">Egzamin ósmoklasisty {E8.year}</Link>. Dalej: <Link href={GUIDES.learnWithExamax.path}>{GUIDES.learnWithExamax.heading}</Link>.
            </p>
            <Sources of={["timetable", "e8About", "aids", "e8Papers"]} />
          </>
        }
      >
        <CtaBand title="Zacznij od pierwszego tematu" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
