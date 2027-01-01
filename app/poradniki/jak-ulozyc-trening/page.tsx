import type { Metadata } from "next";
import { GuidePage, Screen } from "@/components/guides/GuidePage";
import { GUIDES, GUIDES_PATH } from "@/components/guides/guides";
import { JsonLd } from "@/components/layout/JsonLd";
import type { LegalSection } from "@/components/legal/LegalDocument";
import { CtaBand } from "@/components/sections/CtaBand";
import Link from "@/components/ui/Link";
import { articleStructuredData, breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

const GUIDE = GUIDES.buildTraining;

export const metadata: Metadata = pageMetadata({ title: GUIDE.title, description: GUIDE.description, path: GUIDE.path });

const SECTIONS: LegalSection[] = [
  {
    id: "nowy-trening",
    title: "Otwórz „Nowy trening”",
    body: (
      <>
        <p>Wybierz przedmiot, a&nbsp;na maturze także poziom egzaminu.</p>
        <Screen name="nowy-trening" />
      </>
    ),
  },
  {
    id: "tematy",
    title: "Wybierz jeden lub dwa tematy",
    body: (
      <>
        <p>Bez wyboru trening miesza wszystkie tematy przedmiotu. To dobre na powtórkę, ale nie na naukę nowego tematu.</p>
      </>
    ),
  },
  {
    id: "poziom",
    title: "Ustaw poziom",
    body: (
      <>
        <p>Nowy temat zacznij od łatwego. Przed egzaminem wybierz mieszany, bo w&nbsp;arkuszu zadania mają różny poziom.</p>
      </>
    ),
  },
  {
    id: "liczba-zadan",
    title: "Zacznij od 10 zadań",
    body: (
      <>
        <p>Obok liczby zobaczysz, ile to mniej więcej potrwa.</p>
      </>
    ),
  },
  {
    id: "tryb",
    title: "Wybierz tryb",
    body: (
      <>
        <ul>
          <li><strong>Nauka:</strong> wyjaśnienie po każdej odpowiedzi.</li>
          <li><strong>Test:</strong> bez pomocy, wynik na końcu.</li>
        </ul>
      </>
    ),
  },
  {
    id: "wroc-do-bledow",
    title: "Wróć do błędów",
    body: (
      <>
        <p>Po treningu otwórz „Do powtórki” i&nbsp;zrób te zadania jeszcze raz następnego dnia.</p>
      </>
    ),
  },
];

/** /poradniki/jak-ulozyc-trening: the training form, setting by setting. */
export default function BuildTrainingPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Poradniki", path: GUIDES_PATH }, { name: GUIDE.heading, path: GUIDE.path }])} />
      <JsonLd data={articleStructuredData(GUIDE)} />
      <GuidePage
        back={{ label: "Poradniki", href: GUIDES_PATH }}
        heading={GUIDE.heading}
        sub={<>Dobry trening jest krótki i&nbsp;dotyczy jednej rzeczy, której jeszcze nie umiesz.</>}
        sections={SECTIONS}
        after={
          <p>
            Nie wiesz, od czego zacząć? Gdy masz już kilka odpowiedzi, „Polecany trening” ustawi wszystko na podstawie roadmapy i&nbsp;wyników. <Link href="/training">Zobacz trening</Link>. Dalej: <Link href={GUIDES.learnWithExamax.path}>{GUIDES.learnWithExamax.heading}</Link>.
          </p>
        }
      >
        <CtaBand title="Ułóż swój pierwszy trening" sub="Krótki test na start pokaże, od którego działu zacząć." />
      </GuidePage>
    </>
  );
}
