import type { Metadata } from "next";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { CtaBand } from "@/components/sections/CtaBand";
import { Faq } from "@/components/sections/Faq";
import { JsonLd } from "@/components/layout/JsonLd";
import { AskSection } from "@/components/tutors/AskSection";
import { BoardSection } from "@/components/tutors/BoardSection";
import { ErrandSection } from "@/components/tutors/ErrandSection";
import { HomeworkSection } from "@/components/tutors/HomeworkSection";
import { Possibilities } from "@/components/tutors/Possibilities";
import { PricingSection } from "@/components/tutors/PricingSection";
import { ProgressSection } from "@/components/tutors/ProgressSection";
import { SourceSection } from "@/components/tutors/SourceSection";
import { StudentSection } from "@/components/tutors/StudentSection";
import { TogetherSection } from "@/components/tutors/TogetherSection";
import { TutorsHero } from "@/components/tutors/TutorsHero";
import { WeekSection } from "@/components/tutors/WeekSection";
import { breadcrumbStructuredData, faqStructuredData, pageMetadata } from "@/lib/seo";
import { TUTORS_LOGIN } from "@/lib/tutorsUrl";

export const metadata: Metadata = pageMetadata({
  title: "Dla korepetytorów: platforma do prowadzenia lekcji",
  description: "Platforma dla korepetytorów w przygotowaniu: kalendarz lekcji, wspólna tablica, prace domowe i postępy uczniów. Wkrótce.",
  path: "/tutors",
});

const FAQS = [
  { question: "Czy to już działa?", answer: "Nie. Pracujemy nad Examax Korepetycje, a ta strona pokazuje, co przygotowujemy." },
  { question: "Czym to się różni od Korepetytora AI?", answer: "Korepetytor AI pomaga uczniowi w nauce. Examax Korepetycje to narzędzie dla osoby, która uczy." },
  { question: "Czy potrzebuję osobnej aplikacji do rozmów?", answer: "Tak. Do lekcji dodajesz link do spotkania z aplikacji, której używasz." },
  { question: "Czy uczeń musi mieć konto w Examax?", answer: "Tak, wystarczy darmowe. Otwiera Twój link, przyjmuje zaproszenie i od razu widzi swoje lekcje." },
  { question: "Czy uczniowie będą płacić przez Examax?", answer: "Nie. Rozliczasz się z nimi bezpośrednio, a Examax pokaże tylko szacunek zarobków." },
  { question: "Czy uczeń coś płaci?", answer: "Nie za korzystanie z przestrzeni korepetytora. Za lekcje rozliczacie się bezpośrednio." },
  { question: "Czy uczniowie zobaczą siebie nawzajem?", answer: "Nie. Każdy uczeń widzi tylko swoje lekcje, prace i postępy." },
  { question: "Ile to będzie kosztować?", answer: "Planowane ceny są wyżej. Mogą się jeszcze zmienić przed startem." },
  { question: "Gdzie znajdę te plany dla ucznia?", answer: "Plany dla uczniów są na stronie Cennik. To osobna oferta." },
];

/**
 * /tutors, "Dla korepetytorów": the page of Examax Korepetycje, a workspace for private tutors that isn't built yet.
 * Every picture shows what is planned, so the page says "Wkrótce" first and promises no date or result. The prices are drafts
 * (components/tutors/plans.ts) and say so.
 */
export default function TutorsPage() {
  return (
    <>
      <JsonLd data={breadcrumbStructuredData([{ name: "Dla korepetytorów", path: "/tutors" }])} />
      <JsonLd data={faqStructuredData(FAQS)} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-buttons focus:bg-midnight-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Przejdź do treści
      </a>
      <Navbar />
      <main id="main" className="flex-1 bg-white">
        <TutorsHero />
        <Possibilities />
        <BoardSection />
        <ProgressSection />
        <WeekSection />
        <HomeworkSection />
        <AskSection />
        <ErrandSection />
        <SourceSection />
        <StudentSection />
        <TogetherSection />
        <PricingSection />
        <Faq items={FAQS} heading="Pytania i odpowiedzi" className="col-rules-fade border-t-0" />
        <CtaBand
          wide
          title="Prowadzisz korepetycje?"
          sub="Napisz, jak dziś wyglądają Twoje lekcje. To pomoże nam przy pracy nad tym narzędziem."
          actions={[
            { label: "Napisz do nas", href: "/contact", primary: true },
            { label: "Zaloguj się", href: TUTORS_LOGIN },
          ]}
        />
      </main>
      <Footer />
    </>
  );
}
