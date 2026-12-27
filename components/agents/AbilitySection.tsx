"use client";

import { useId, useRef, useState } from "react";
import { Brain, ChartSpline, Copy, EyeOff, GraduationCap, History, ListOrdered, MessageCircleQuestion, PencilLine, Route, ScanSearch, ShieldCheck, Timer, UserRoundPlus, Volume2 } from "lucide-react";
import { accentStyles, type Accent } from "@/components/ui/FeaturePill";
import { PlanChip, glue } from "@/components/agents/parts";
import { GridSection } from "@/components/roadmap/sections";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

const TABS = ["Wszystko", "Nauka", "Zadania", "Plan", "Prywatność"] as const;
type Kind = Exclude<(typeof TABS)[number], "Wszystko">;

/** Each one is proven in docs/private/ai-page-2026-12-27/facts.md and wears its area's accent, as the menus do; the tutor itself is yellow. */
const ABILITIES: Array<{ name: string; line: string; kind: Kind; icon: IconComponent; accent: Accent; plan?: string }> = [
  { name: "Wyjaśnienia krok po kroku", line: "Jedna podpowiedź na raz, zakończona pytaniem.", kind: "Nauka", icon: ListOrdered, accent: "yellow" },
  { name: "Kurs z jednego tematu", line: "Kroki po kolei, każdy z zadaniami CKE.", kind: "Nauka", icon: GraduationCap, accent: "green" },
  { name: "Wykresy i rysunki", line: "Funkcje, osie liczbowe i figury w rozmowie.", kind: "Nauka", icon: ChartSpline, accent: "yellow" },
  { name: "Pomoc w zadaniu", line: "Pytasz obok zadania, bez przełączania okien.", kind: "Zadania", icon: MessageCircleQuestion, accent: "green" },
  { name: "Sprawdzanie rozwiązań", line: "Pokazuje, w którym miejscu jest błąd.", kind: "Zadania", icon: ScanSearch, accent: "tangerine" },
  { name: "Treningi z zadań CKE", line: "Temat, poziom i liczba zadań z jednej wiadomości.", kind: "Zadania", icon: PencilLine, accent: "green", plan: "Pro" },
  { name: "Pełna symulacja", line: "Wybiera cały arkusz CKE, a Ty go zaczynasz.", kind: "Zadania", icon: Timer, accent: "lavender" },
  { name: "Podobne zadanie", line: "Kolejne zadanie z tego samego tematu.", kind: "Zadania", icon: Copy, accent: "green" },
  { name: "Zmiany w roadmapie", line: "Dodaje, usuwa i przesuwa tematy za Twoją zgodą.", kind: "Plan", icon: Route, accent: "blue" },
  { name: "Historia nauki", line: "Zna Twoje słabsze tematy, jeśli mu pozwolisz.", kind: "Plan", icon: History, accent: "tangerine" },
  { name: "Trzy głosy", line: "Ciepły, rzeczowy albo motywujący.", kind: "Nauka", icon: Volume2, accent: "yellow" },
  { name: "Własny korepetytor", line: "Z imieniem, twarzą i jednym zadaniem.", kind: "Nauka", icon: UserRoundPlus, accent: "yellow" },
  { name: "Zgoda przed działaniem", line: "Każda propozycja czeka na Twoje „Zezwól”.", kind: "Prywatność", icon: ShieldCheck, accent: "yellow" },
  { name: "Pamięć", line: "Krótkie notatki, które przejrzysz i usuniesz.", kind: "Prywatność", icon: Brain, accent: "yellow", plan: "Max" },
  { name: "Bez danych osobowych", line: "Nie dołączamy imienia, nazwiska, e-maila ani zdjęcia.", kind: "Prywatność", icon: EyeOff, accent: "yellow" },
];

/** Dub's integrations list: a row of tabs over a ruled grid, filtered as one is picked. */
export function AbilitySection() {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const shown = ABILITIES.filter((item) => active === 0 || item.kind === TABS[active]);

  const onKey = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + TABS.length) % TABS.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <GridSection labelledBy={`${id}-heading`} innerClassName="pt-16 sm:pt-24">
      <h2 id={`${id}-heading`} className="px-4 text-center font-satoshi text-3xl font-medium text-charcoal">
        Wszystko, co potrafi
      </h2>
      <div role="tablist" aria-label="Rodzaj pomocy" onKeyDown={onKey} className="mt-10 flex justify-center gap-0.5 px-1 pb-12 sm:gap-1">
        {TABS.map((tab, index) => (
          <button
            key={tab}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === active}
            aria-controls={`${id}-panel`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            className={cn("focus-ring h-9 cursor-pointer rounded-lg px-2 text-xs font-medium transition-colors min-[390px]:text-[13px] sm:h-8 sm:px-4 sm:text-body", index === active ? "bg-black text-white" : "text-charcoal hover:bg-paper-mist")}
          >
            {tab}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`}>
        <ul className="grid grid-cols-1 gap-px border-t border-ash bg-ash sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((item) => (
            <li key={`${active}${item.name}`} className="relative bg-white p-6">
              <div className="motion-safe:animate-rise [--offset:4px] [animation-duration:300ms]">
                <span aria-hidden className={cn("grid size-8 place-items-center rounded-md", accentStyles[item.accent].chip)}>
                  <item.icon className="size-[18px]" strokeWidth={2} />
                </span>
                <h3 className="mt-4 text-body font-semibold text-charcoal">{item.name}</h3>
                <p className="mt-1 text-pretty text-body text-steel">{glue(item.line)}</p>
              </div>
              {item.plan ? (
                <span className="absolute right-4 top-4 flex">
                  <PlanChip>{item.plan}</PlanChip>
                </span>
              ) : null}
            </li>
          ))}
          {/* White to the row's end, so a short list never ends in a grey block. */}
          {shown.length % 2 ? <li aria-hidden className="hidden bg-white sm:block lg:hidden" /> : null}
          {Array.from({ length: (3 - (shown.length % 3)) % 3 }, (_, index) => (
            <li key={index} aria-hidden className="hidden bg-white lg:block" />
          ))}
        </ul>
      </div>
    </GridSection>
  );
}
