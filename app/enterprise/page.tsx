import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Faq } from "@/components/sections/Faq";
import { StartBand } from "@/components/enterprise/StartBand";
import { SchoolsHero } from "@/components/enterprise/SchoolsHero";
import { ExamsBand } from "@/components/enterprise/ExamsBand";
import { MaterialSection } from "@/components/enterprise/MaterialSection";
import { PracticeSection } from "@/components/enterprise/PracticeSection";
import { PolandSection } from "@/components/enterprise/PolandSection";
import { PapersSection } from "@/components/enterprise/PapersSection";
import { ResultSection } from "@/components/enterprise/ResultSection";
import { SchoolSection } from "@/components/enterprise/SchoolSection";
import { SchoolOffer } from "@/components/enterprise/SchoolOffer";
import { AudienceSection } from "@/components/enterprise/AudienceSection";
import { ContactBand } from "@/components/enterprise/ContactBand";
import { JsonLd } from "@/components/layout/JsonLd";
import { breadcrumbStructuredData, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Dla szkół i placówek",
  description:
    "Zadania z arkuszy CKE, pełne arkusze na czas, roadmapa i Korepetytor AI dla uczniów. Indywidualna oferta dla szkoły.",
  path: "/enterprise",
  social: {
    title: "Examax dla szkół",
    description: "Przygotuj całą szkołę do egzaminu ósmoklasisty i matury.",
  },
});

/** Every answer is about what exists today or what we offer by hand. Teacher accounts, class reports and school sign-in don't exist, so nothing here may promise them; the header shows them as a sample and says that a school's version is prepared after a talk. */
const FAQS = [
  {
    question: "Czy możemy zacząć od razu?",
    answer: "Tak. Examax działa w przeglądarce, więc niczego nie trzeba instalować. Napisz, ilu uczniów przygotowujecie, a pomożemy zacząć.",
  },
  {
    question: "Kto może skorzystać z Examax dla szkół?",
    answer: "Szkoły podstawowe, licea, technika i inne placówki, które przygotowują uczniów do egzaminu ósmoklasisty lub matury.",
  },
  {
    question: "Jak otrzymać ofertę?",
    answer: "Napisz do nas przez formularz na tej stronie. Podaj liczbę uczniów i egzamin, a odpowiemy z indywidualną ofertą.",
  },
  {
    question: "Od czego zależy cena?",
    answer: "Od liczby uczniów i klas oraz zakresu wdrożenia. Ofertę przygotowujemy indywidualnie, na cały okres przygotowań do egzaminu.",
  },
  {
    question: "Jak chronicie dane uczniów?",
    answer: "Baza danych znajduje się w Irlandii, a każdy uczeń widzi tylko swoje dane. Od dostawców AI wymagamy, by nie używali ich do trenowania modeli. Szczegóły opisuje polityka prywatności.",
  },
  {
    question: "Czy uczniowie potrzebują osobnych kont?",
    answer: "Tak. Dzięki temu każdy ma własny plan nauki, wyniki i historię treningów.",
  },
  {
    question: "Czy nauczyciel widzi rozmowy ucznia z Korepetytorem AI?",
    answer: "Nie. Nauczyciel nie ma dostępu do rozmów ucznia z Korepetytorem AI.",
  },
  {
    question: "Co dzieje się po zakończeniu roku szkolnego?",
    answer: "Szkoła może przedłużyć dostęp na kolejny rok. Konto i historia nauki pozostają, dopóki uczeń ich nie usunie.",
  },
];

/**
 * /enterprise, "Dla szkół" in the navbar: what students get, the offer and the sales form at the end.
 */
export default function EnterprisePage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Dla szkół", path: "/enterprise" }])} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-buttons focus:bg-midnight-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Przejdź do treści
      </a>
      <Navbar />
      <main id="main" className="flex-1 bg-white">
        <SchoolsHero />
        <ExamsBand />
        <MaterialSection />
        <PolandSection />
        <PracticeSection />
        <PapersSection />
        <ResultSection />
        <SchoolSection />
        <SchoolOffer />
        <AudienceSection />
        <StartBand />
        <Faq items={FAQS} className="col-rules-fade" />
        <ContactBand />
      </main>
      <Footer />
    </>
  );
}
