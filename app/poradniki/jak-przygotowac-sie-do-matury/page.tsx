import type { Metadata } from "next";
import { GuidePage, Sources } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import { LegalTable, type LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { CKE, day, MATURA } from "@/lib/exams2027";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.prepareMatura;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "arkusz-na-start",
    title: "Zacznij od jednego arkusza",
    body: (
      <p>
        Rozwiąż <a href={CKE.maturaPapers} target="_blank" rel="noopener noreferrer">arkusz z&nbsp;poprzedniego roku</a> z&nbsp;każdego przedmiotu, w&nbsp;pełnym czasie. Sprawdź go z&nbsp;zasadami oceniania CKE. Nie chodzi o&nbsp;wynik, tylko o&nbsp;listę tematów, w&nbsp;których zabrakło punktów.
      </p>
    ),
  },
  {
    id: "lista-tematow",
    title: "Ułóż listę tematów",
    body: <p>Podziel tematy na trzy grupy: umiem, mylę się, nie umiem. Zacznij od środkowej. Tam najszybciej widać postęp, bo podstawy już są.</p>,
  },
  {
    id: "plan-na-miesiace",
    title: "Rozłóż naukę na miesiące",
    body: (
      <ul>
        <li><strong>Styczeń:</strong> arkusze na start i&nbsp;lista tematów. Do {day(MATURA.declaration)} deklaracja maturalna.</li>
        <li><strong>Luty i&nbsp;marzec:</strong> jeden temat na raz. Krótka teoria, kilka zadań z&nbsp;arkuszy, następnego dnia dwa zadania na powtórkę.</li>
        <li><strong>Kwiecień:</strong> co tydzień jeden cały arkusz na czas, a&nbsp;między arkuszami słabe tematy.</li>
        <li><strong>Maj:</strong> tylko powtórki. Pierwszy egzamin jest {day(MATURA.first)}.</li>
      </ul>
    ),
  },
  {
    id: "plan-tygodnia",
    title: "Ułóż tydzień, który da się utrzymać",
    body: (
      <>
        <p>Lepiej uczyć się pięć razy po 45&nbsp;minut niż raz przez cztery godziny. Jeden dzień zostaw wolny.</p>
        <LegalTable
          compact
          head={["Dzień", "Nauka"]}
          rows={[
            ["Poniedziałek i\u00a0czwartek", "Matematyka"],
            ["Wtorek", "Język polski"],
            ["Środa", "Język angielski"],
            ["Sobota", "Powtórka błędów z\u00a0tygodnia"],
          ]}
        />
      </>
    ),
  },
  {
    id: "od-czego-zaczac",
    title: "Wybierz pierwsze tematy",
    body: (
      <ul>
        <li><strong><Link href="/math">Matematyka</Link>:</strong> procenty, równania, funkcja liniowa i&nbsp;kwadratowa, potem ciągi, trygonometria i&nbsp;geometria. Rozwiązuj z&nbsp;kartą wzorów, tak jak na egzaminie.</li>
        <li><strong><Link href="/polish">Język polski</Link>:</strong> lektury obowiązkowe. Do każdej zapisz problem, dwóch bohaterów i&nbsp;kontekst. Raz w&nbsp;tygodniu napisz plan wypracowania, nie całe wypracowanie.</li>
        <li><strong><Link href="/english">Język angielski</Link>:</strong> codziennie 10&nbsp;minut słuchania, dwa razy w&nbsp;tygodniu zadania na środki językowe, raz w&nbsp;tygodniu e‑mail.</li>
      </ul>
    ),
  },
  {
    id: "rozszerzenie",
    title: "Nie odkładaj rozszerzenia",
    body: <p>Połącz tematy, które się powtarzają. Funkcja kwadratowa jest na obu poziomach, więc od razu rób też zadania rozszerzone.</p>,
  },
];

/** /poradniki/jak-przygotowac-sie-do-matury: a study plan from January to the first exam. */
export default function PrepareMaturaPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Matura {MATURA.year} zaczyna się {day(MATURA.first)}. Ucz się regularnie i&nbsp;zacznij od tego, czego nie umiesz.</>}
        sections={SECTIONS}
        after={
          <>
            <p>
              W&nbsp;Examax <Link href="/roadmap">Roadmapa</Link> układa tematy po kolei i&nbsp;podpowiada następny. Terminy i&nbsp;zasady egzaminu są na stronie <Link href="/matura">Matura {MATURA.year}</Link>. Dalej: <Link href={GUIDES.learnWithExamax.path}>{GUIDES.learnWithExamax.heading}</Link>, <Link href={GUIDES.beforeMatura.path}>Co robić przed maturą</Link>.
            </p>
            <Sources of={["timetable", "maturaInfo", "maturaPapers"]} />
          </>
        }
      >
        <CtaBand title="Zacznij od pierwszego tematu" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
