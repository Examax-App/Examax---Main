import { CalendarRange, Download, Flame, LineChart, Zap } from "lucide-react";
import { FeatureCell, GridSection, MiniFeatures, SectionHeader } from "@/components/roadmap/sections";
import { ProgressChart } from "@/components/progress/ProgressChart";
import { SubjectStack } from "@/components/progress/GlanceVisuals";

/**
 * dub.co/analytics' "Success at a glance" band — header with two actions,
 * the tabbed chart, a pair of pictures and a four-up row of small features.
 */
export function GlanceSection() {
  return (
    <GridSection id="glance" labelledBy="glance-heading" innerClassName="pb-10 pt-20">
      <SectionHeader
        id="glance-heading"
        icon={LineChart}
        eyebrow="Postępy na bieżąco"
        title="Wszystko w jednym miejscu"
        sub="Rozwiązane zadania, poprawne odpowiedzi i czas nauki zapisują się automatycznie. Możesz sprawdzić, jak zmieniają się Twoje wyniki i które obszary wymagają dalszej pracy."
        actions={[
          { label: "Zacznij za darmo", href: "/signup", variant: "primary" },
          { label: "Zobacz cennik", href: "/pricing", variant: "outline" },
        ]}
      />
      <div className="-mx-px mt-12">
        <ProgressChart />
      </div>
      <div className="mt-8">
        {/* Sharing results by link (ShareProgress) comes back beside this cell once the app has it */}
        <div className="border-t border-ash">
          <div className="mx-auto max-w-[540px]">
            <FeatureCell
              cell={{
                title: "Każdy przedmiot i każdy temat",
                description: "Widzisz, które przedmioty opanowałeś, gdzie potrzebujesz więcej pracy i na jakich typach zadań tracisz punkty.",
                cta: { label: "Zobacz trening", href: "/training" },
                visual: <SubjectStack />,
              }}
            />
          </div>
        </div>
      </div>
      <MiniFeatures
        iconClassName="text-tangerine"
        summary="Twoja aktywność w Examaxie zapisuje się automatycznie — bez ręcznego uzupełniania wyników."
        cta={{ label: "Zacznij za darmo", href: "/signup" }}
        items={[
          {
            icon: CalendarRange,
            title: "Dowolny okres",
            description: "Ten tydzień, ostatni miesiąc albo wszystko od pierwszego dnia — jednym kliknięciem.",
          },
          {
            icon: Download,
            title: "Podsumowanie tygodnia",
            description: "W planie Max w poniedziałek dostajesz e-mail z wynikiem tygodnia i tematem do powtórki.",
          },
          {
            icon: Flame,
            title: "Seria i cel tygodnia",
            description: "Codzienna seria i tygodniowy cel pomagają uczyć się regularnie.",
          },
          {
            icon: Zap,
            title: "Zapytaj Korepetytora AI",
            description: "„Nad czym powinienem teraz pracować?” — Korepetytor AI przeanalizuje Twoje wyniki i pomoże wybrać kolejny krok.",
          },
        ]}
      />
    </GridSection>
  );
}
