import type { Metadata } from "next";
import { GuidePage, Screen } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import type { LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.learnWithExamax;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "zaloz-konto",
    title: "Załóż konto",
    body: (
      <>
        <p>Wybierz egzamin, a&nbsp;na maturze także poziom. Plan Free nie wymaga karty. <Link href="/signup">Załóż konto</Link>.</p>
      </>
    ),
  },
  {
    id: "rozwiaz-arkusz",
    title: "Rozwiąż jeden arkusz",
    body: (
      <>
        <p>Symulacja to cały arkusz CKE w&nbsp;oficjalnym czasie, bez podpowiedzi. W&nbsp;planie Free jest jedna próbna, więc zarezerwuj na nią spokojny dzień.</p>
        <Screen name="symulacje" />
      </>
    ),
  },
  {
    id: "co-juz-umiesz",
    title: "Sprawdź, co już umiesz",
    body: (
      <>
        <p>Po oddaniu zobaczysz punkty, czas i&nbsp;tematy, w&nbsp;których ich zabrakło. Odpowiedzi otwarte oceniasz według zasad CKE.</p>
      </>
    ),
  },
  {
    id: "cwicz-bledy",
    title: "Ćwicz to, co poszło źle",
    body: (
      <>
        <p>Raport w&nbsp;„Następnym kroku” pokazuje do trzech tematów. Kliknij „Ćwicz teraz” albo „Dodaj do roadmapy”. Trening ma zadania CKE z&nbsp;tych tematów.</p>
      </>
    ),
  },
  {
    id: "omow-wynik",
    title: "Omów wynik z Korepetytorem AI",
    body: (
      <>
        <p>Kliknij „Omów z&nbsp;Korepetytorem AI”: wyjaśni błędy, a&nbsp;w&nbsp;planie Pro i&nbsp;Max ułoży też trening. Później zapytaj go: „Zobacz moje wyniki i&nbsp;powiedz, co idzie mi najgorzej”. Odpowie w&nbsp;każdym planie, gdy zgodzisz się pokazać mu historię nauki.</p>
        <Screen name="korepetytor-ai" />
      </>
    ),
  },
  {
    id: "powtarzaj",
    title: "Powtarzaj co tydzień",
    body: (
      <>
        <p>Kilka krótkich treningów, potem „Do powtórki”. W&nbsp;planie Pro i&nbsp;Max po miesiącu rozwiąż kolejny arkusz i&nbsp;porównaj wyniki. Zobacz też: <Link href={GUIDES.buildTraining.path}>{GUIDES.buildTraining.heading}</Link>.</p>
        <Screen name="postepy" />
      </>
    ),
  },
];

/** /poradniki/jak-uczyc-sie-z-examax: one exam paper first, then trainings from what went wrong in it. */
export default function LearnWithExamaxPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Najpierw sprawdź, co już umiesz. Potem ćwicz tylko to, czego brakuje.</>}
        sections={SECTIONS}
        after={
          <p>
            Nie masz czasu na cały arkusz? Zacznij od quizu diagnostycznego. Zobacz <Link href="/simulation">symulację</Link> i&nbsp;<Link href="/agents">Korepetytora AI</Link>.
          </p>
        }
      >
        <CtaBand title="Zacznij od jednego arkusza" sub="W planie Free masz jedną próbną symulację." />
      </GuidePage>
    </>
  );
}
