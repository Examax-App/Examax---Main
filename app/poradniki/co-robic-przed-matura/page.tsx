import type { Metadata } from "next";
import { GuidePage, Sources } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import type { LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { day, MATURA } from "@/lib/exams2027";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.beforeMatura;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "trzy-miesiace",
    title: "Trzy miesiące przed",
    body: (
      <>
        <ul>
        <li><strong>Rób:</strong> jeden temat na raz, z&nbsp;zadaniami z&nbsp;arkuszy. Prowadź listę błędów.</li>
        <li><strong>Odpuść:</strong> przepisywanie notatek. Zajmuje czas, a&nbsp;niczego nie sprawdza.</li>
        <li><strong>Sprawdź:</strong> czy złożona jest deklaracja maturalna. Termin to {day(MATURA.declaration)}.</li>
        </ul>
      </>
    ),
  },
  {
    id: "miesiac",
    title: "Miesiąc przed",
    body: (
      <>
        <ul>
        <li><strong>Rób:</strong> jeden arkusz w&nbsp;tygodniu, o&nbsp;9:00 i&nbsp;bez przerw. Potem sprawdź go z&nbsp;zasadami oceniania i&nbsp;wróć do dwóch najsłabszych tematów.</li>
        <li><strong>Odpuść:</strong> tematy, których nie znasz wcale, a&nbsp;dają mało punktów. Pewne punkty z&nbsp;łatwiejszych zadań są ważniejsze.</li>
        </ul>
      </>
    ),
  },
  {
    id: "tydzien",
    title: "Tydzień przed",
    body: (
      <>
        <ul>
        <li><strong>Rób:</strong> krótkie powtórki: wzory, lektury, zwroty do e‑maila. Przejrzyj swoją listę błędów.</li>
        <li><strong>Odpuść:</strong> nowe tematy i&nbsp;całe arkusze w&nbsp;ostatnich dwóch dniach.</li>
        <li><strong>Przygotuj:</strong> długopisy z&nbsp;czarnym tuszem, linijkę, cyrkiel i&nbsp;kalkulator prosty. Zapytaj w&nbsp;szkole, co zapewnia i&nbsp;w&nbsp;której sali piszesz.</li>
        </ul>
      </>
    ),
  },
  {
    id: "dzien",
    title: "Dzień przed",
    body: (
      <>
        <p>Spakuj dokument tożsamości i&nbsp;przybory. Przeczytaj notatki raz i&nbsp;odłóż. Połóż się o&nbsp;zwykłej porze.</p>
      </>
    ),
  },
  {
    id: "w-dniu-egzaminu",
    title: "W dniu egzaminu",
    body: (
      <>
        <ul>
        <li>Bądź w&nbsp;szkole przed czasem. Egzamin zaczyna się o&nbsp;9:00.</li>
        <li>Najpierw przejrzyj cały arkusz, a&nbsp;potem zacznij od zadań, które umiesz.</li>
        <li>Zostaw kilka minut na przeniesienie odpowiedzi i&nbsp;sprawdzenie, czy nic nie zostało puste.</li>
        <li>Telefon zostaje poza salą.</li>
        </ul>
      </>
    ),
  },
];

/** /poradniki/co-robic-przed-matura: what to do and what to let go at each stage before the matura. */
export default function BeforeMaturaPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Im bliżej egzaminu, tym mniej nowego materiału, a&nbsp;więcej powtórek i&nbsp;całych arkuszy.</>}
        sections={SECTIONS}
        numbered={false}
        after={
          <>
            <p>
              W&nbsp;Examax <Link href="/simulation">Symulacja</Link> to pełny arkusz CKE z&nbsp;limitem czasu. W&nbsp;planie Free masz jedną próbną. Dalej: <Link href={GUIDES.learnWithExamax.path}>{GUIDES.learnWithExamax.heading}</Link>, <Link href={GUIDES.improveMatura.path}>{GUIDES.improveMatura.heading}</Link>, <Link href="/matura">Matura {MATURA.year}</Link>.
            </p>
            <Sources of={["timetable", "maturaInfo", "aids"]} />
          </>
        }
      >
        <CtaBand title="Sprawdź się przed egzaminem" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
