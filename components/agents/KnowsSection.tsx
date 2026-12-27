"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { BadgePercent, BookOpen, CircleSlash, Flag, GraduationCap, Lock, Route, ScanFace } from "lucide-react";
import { glue } from "@/components/agents/parts";
import { GridSection, SectionHeader } from "@/components/roadmap/sections";
import { AccentTile, type Accent } from "@/components/ui/FeaturePill";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";
import photo from "@/public/mockups/learner.jpg";

/*
 * The person with facts at both sides of dub.co/analytics. Left: what the tutor is given with every message
 * (lib/ai/context.server.ts, studentBlock); right: the learning history, read only once the student allows it (historyBlock).
 */

const CARD = "rounded-xl border border-ash bg-white p-4 text-body leading-5 shadow-subtle";
type Card = { title: string; icon: IconComponent; accent: Accent; rows: string[][] };
const FACTS: Card[] = [
  { title: "Matura", icon: GraduationCap, accent: "green", rows: [["Poziom", "podstawowy"], ["Termin", "maj 2027"]] },
  { title: "Przedmioty", icon: BookOpen, accent: "green", rows: [["Wybrane", "matematyka, polski"]] },
  { title: "Nauka", icon: Route, accent: "blue", rows: [["Plan", "Pro"], ["Roadmapa", "73 tematy"]] },
];
const HISTORY: Card[] = [
  { title: "Najsłabsze tematy", icon: Flag, accent: "tangerine", rows: [["Logarytmy", "38%"], ["Kąty w okręgu", "45%"]] },
  { title: "Błędy do powtórki", icon: CircleSlash, accent: "tangerine", rows: [["Zadania", "12"]] },
  { title: "Ostatnie wyniki", icon: BadgePercent, accent: "tangerine", rows: [["Procenty", "7/8"], ["Funkcja liniowa", "5/6"]] },
];

export function KnowsSection() {
  const id = useId();
  const [allowed, setAllowed] = useState(false);
  return (
    <GridSection labelledBy="knows-heading" innerClassName="pt-16 sm:pt-24">
      <SectionHeader id="knows-heading" icon={ScanFace} eyebrow="Twoje dane" title={glue("Wie tyle, na ile pozwolisz")} sub={glue("Zna Twój egzamin i plan. Historię nauki zobaczy za Twoją zgodą.")} />
      <div className="mx-auto mt-10 grid max-w-[832px] gap-4 px-4 pb-16 sm:mt-14 sm:pb-24 md:grid-cols-3">
        <div className="flex flex-col gap-4 max-md:order-2">
          {FACTS.map((card) => (
            <div key={card.title} className={cn(CARD, "flex-auto")}>
              <h3 className="flex items-center gap-2 font-medium text-charcoal">
                <AccentTile icon={card.icon} accent={card.accent} />
                {card.title}
              </h3>
              <Rows rows={card.rows} />
            </div>
          ))}
        </div>

        <div className="flex flex-col rounded-2xl border border-ash bg-white p-2 shadow-md max-md:order-1">
          <Image src={photo} alt="" sizes="(min-width: 768px) 250px, 90vw" placeholder="blur" className="h-[248px] w-full rounded-xl object-cover md:h-[260px]" />
          <p className="mt-3 text-center font-medium text-charcoal">Zuzanna Nowak</p>
          <p className="mb-3 text-center text-xs leading-5 text-fog">Przykładowe dane</p>
          <div className="mt-auto flex items-center justify-between gap-3 rounded-xl bg-paper-mist px-3 py-2.5">
            <span id={`${id}-label`} className="text-[13px] font-medium leading-5 text-charcoal">
              Historia nauki
            </span>
            <button type="button" role="switch" aria-checked={allowed} aria-labelledby={`${id}-label`} aria-controls={`${id}-history`} onClick={() => setAllowed(!allowed)} className={cn("focus-ring relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors duration-200 before:absolute before:-inset-2", allowed ? "bg-electric-blue" : "bg-[#8f8f8f]")}>
              <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform duration-200", allowed ? "translate-x-4" : null)} />
            </button>
          </div>
        </div>

        <div id={`${id}-history`} role="group" aria-label="Historia nauki" className="flex flex-col gap-4 max-md:order-3">
          {HISTORY.map((card, index) => (
            <div key={card.title} className={cn(CARD, "flex-auto transition-[background-color,border-color,box-shadow] duration-300", allowed ? null : "border-dashed border-smoke bg-canvas-muted shadow-none")}>
              <h3 className={cn("flex items-center gap-2 font-medium transition-colors duration-300", allowed ? "text-charcoal" : "text-steel")}>
                <AccentTile icon={card.icon} accent={card.accent} className={cn("transition-[filter,opacity] duration-300", allowed ? null : "opacity-50 grayscale")} />
                {card.title}
                {allowed ? null : <Lock className="ml-auto size-3.5 text-fog" strokeWidth={2} role="img" aria-label="Niedostępne bez zgody" />}
              </h3>
              <div className={cn("transition-[opacity,transform,visibility] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", allowed ? null : "invisible translate-y-1.5 opacity-0")} style={{ transitionDelay: allowed ? `${index * 90}ms` : "0ms" }}>
                <Rows rows={card.rows} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </GridSection>
  );
}

function Rows({ rows }: { rows: string[][] }) {
  return (
    <dl className="mt-2.5 space-y-2">
      {rows.map(([name, value]) => (
        <div key={name} className="flex items-center justify-between gap-3">
          <dt className="text-steel">{name}</dt>
          <dd className="flex items-center gap-2 text-right tabular-nums text-charcoal">
            {value.endsWith("%") ? (
              <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-paper-mist">
                <span className="block h-full rounded-full bg-[#fb923c]" style={{ width: value }} />
              </span>
            ) : null}
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
