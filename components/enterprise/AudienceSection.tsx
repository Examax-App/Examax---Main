import { Backpack, GraduationCap, Presentation, School, UsersRound } from "lucide-react";
import { Band, glue } from "@/components/enterprise/pieces";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { SECTION_H2 } from "@/lib/type";

const AUDIENCES = [
  { icon: Backpack, tint: "text-[#16a34a]", title: "Szkoły podstawowe", text: "Przygotowanie do egzaminu ósmoklasisty z matematyki, języka polskiego i angielskiego." },
  { icon: GraduationCap, tint: "text-lavender", title: "Licea i technika", text: "Przygotowanie do matury na zadaniach z arkuszy CKE." },
  { icon: UsersRound, tint: "text-[#ea580c]", title: "Małe i duże grupy", text: "Możesz zacząć od jednej klasy, a kolejne dołączyć później." },
  { icon: Presentation, tint: "text-electric-blue", title: "Nauczyciele i korepetytorzy", text: "Uczniowie ćwiczą samodzielnie między zajęciami, każdy na swoim poziomie." },
  { icon: School, tint: "text-[#0d9488]", title: "Szkoły rozpoczynające pracę z\u00a0Examax", text: "Niczego nie trzeba instalować, a na początku pomożemy." },
];

/** The heading stays beside the list while it scrolls past, so the left side is never empty. */
export function AudienceSection() {
  return (
    <Band labelledBy="audience-heading" className="grid md:grid-cols-2">
      <div className="px-5 pb-8 pt-12 sm:px-10 md:border-r md:border-ash md:pb-16 md:pt-0">
        <div className="md:sticky md:top-14 md:pt-16">
          <h2 id="audience-heading" className={cn("text-charcoal", SECTION_H2)}>
            Dla kogo <br />
            jest Examax
          </h2>
          <p className="mt-4 max-w-[430px] text-pretty text-body-lg text-fog sm:text-body-xl">{glue("Dla szkół i placówek, które przygotowują uczniów do egzaminu ósmoklasisty lub matury.")}</p>
          <Button href="#kontakt" className="mt-8 md:mt-10">
            Napisz do nas
          </Button>
        </div>
      </div>
      <ul className="divide-y divide-ash border-t border-ash md:border-t-0">
        {AUDIENCES.map((audience) => (
          <li key={audience.title} className="grid grid-cols-[28px_1fr] gap-x-4 px-5 py-6 sm:px-10 md:block md:min-h-[249px] md:pb-8 md:pt-[52px]">
            <audience.icon className={cn("size-7 md:size-8", audience.tint)} strokeWidth={1.75} aria-hidden />
            <h3 className="text-body-xl font-semibold text-charcoal md:mt-9">{audience.title}</h3>
            <p className="col-start-2 mt-1.5 max-w-[440px] text-pretty text-body-lg text-steel">{glue(audience.text)}</p>
          </li>
        ))}
      </ul>
    </Band>
  );
}
