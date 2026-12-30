"use client";

import { useState } from "react";
import { BookOpen, CalendarDays, Check, ClipboardList, NotebookPen, PenLine, Plus } from "lucide-react";
import { Band, DrawnButton, glue, SampleNote, Tag } from "@/components/enterprise/pieces";
import { MONTH_SUM, OTHERS_ROW, PROFILES, type StudentKey, STUDENTS, zl } from "@/components/tutors/data";
import { Frost, Glass } from "@/components/tutors/Frost";
import { Face } from "@/components/tutors/kit";
import { EmailSheet, INKED } from "@/components/tutors/lessons";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";
import { SECTION_H2 } from "@/lib/type";

const ROWS: { title: string; icon: IconComponent; facts: string[]; Picture: () => React.ReactNode }[] = [
  { title: "Przed lekcją", icon: NotebookPen, facts: ["Notatki do lekcji", "Ostatnie błędy", "Materiały pod ręką"], Picture: Before },
  { title: "W trakcie", icon: PenLine, facts: ["Wspólna tablica", "Quiz na żywo", "Własny link do rozmowy"], Picture: During },
  { title: "Po lekcji", icon: ClipboardList, facts: ["Zapisana tablica", "Praca domowa", "Zaktualizowane postępy"], Picture: After },
  { title: "Koniec miesiąca", icon: CalendarDays, facts: ["Odbyte lekcje", "Szacowane zarobki", "Postępy uczniów"], Picture: Month },
];

/** "Notatki do lekcji, ostatnie błędy, materiały pod ręką" */
const inLine = (facts: string[]) => facts.map((fact, index) => (index ? fact[0].toLowerCase() + fact.slice(1) : fact)).join(", ");

/**
 * Section 5: one student's work from the first note to the month's end. From lg the four steps stand on the left and the
 * open one's picture fills the right side, one fading into the next; below lg each picture unfolds under its own row.
 */
export function WeekSection() {
  const [open, setOpen] = useState(0);
  /** Below lg the open row can be folded too. */
  const [folded, setFolded] = useState(false);
  return (
    <Band labelledBy="week-heading">
      <Reveal className="grid gap-x-12 gap-y-3 px-5 pb-10 pt-12 sm:px-8 sm:pb-[62px] sm:pt-24 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-end">
        <h2 id="week-heading" className={cn("text-charcoal", SECTION_H2)}>
          Od{"\u00a0"}przygotowania <br />
          do{"\u00a0"}podsumowania
        </h2>
        <p className="text-pretty text-body-lg text-steel sm:text-body-xl">{glue("Tak wygląda praca z jednym uczniem, od pierwszej notatki do końca miesiąca.")}</p>
      </Reveal>
      <div className="relative lg:flex lg:h-[560px] lg:flex-col lg:border-t lg:border-ash">
        {ROWS.map(({ title, icon: Icon, facts, Picture }, index) => {
          const on = open === index;
          const unfolded = on && !folded;
          return (
            <div key={title} className="border-t border-ash lg:flex-1 lg:first:border-t-0">
              <h3 className="lg:h-full lg:w-[372px]">
                <button
                  type="button"
                  id={`week-row-${index}`}
                  aria-expanded={unfolded}
                  aria-controls={`week-panel-${index}`}
                  onClick={() => {
                    setFolded(unfolded && !window.matchMedia("(min-width: 64rem)").matches);
                    setOpen(index);
                  }}
                  className="focus-ring group relative flex h-[72px] w-full cursor-pointer items-center gap-4 px-5 text-left sm:h-20 sm:px-8 lg:h-full lg:items-start lg:pr-6 lg:pt-7"
                >
                  <span aria-hidden className={cn("absolute inset-y-0 left-0 hidden w-0.5 origin-top bg-electric-blue transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:block", on ? "scale-y-100" : "scale-y-0")} />
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-buttons border transition-colors duration-150", on ? "border-[#bfdbfe] bg-soft-blue/50 text-electric-blue" : "border-ash bg-white text-steel")}>
                    <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="flex-1">
                    <span className={cn("block text-subheading font-medium transition-colors duration-150 lg:leading-8", on ? "text-charcoal" : "text-charcoal lg:text-steel lg:group-hover:text-charcoal")}>{title}</span>
                    <span className="mt-1 hidden text-pretty text-body text-steel lg:block">{glue(inLine(facts))}</span>
                  </span>
                  <Plus className={cn("size-5 text-fog transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:text-charcoal motion-reduce:transition-none lg:hidden", unfolded && "rotate-45")} strokeWidth={1.5} aria-hidden />
                </button>
              </h3>
              <div
                id={`week-panel-${index}`}
                role="region"
                aria-labelledby={`week-row-${index}`}
                inert={!unfolded}
                className={cn(
                  "grid transition-[grid-template-rows,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:absolute lg:inset-y-0 lg:left-[372px] lg:right-0 lg:grid-rows-[1fr] lg:border-l lg:border-ash lg:bg-white",
                  unfolded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                  !on && "lg:opacity-0",
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="px-5 pb-6 sm:px-8 sm:pb-8 lg:h-full lg:p-0">
                    <div aria-hidden className="relative h-[440px] select-none overflow-hidden rounded-cards border border-ash sm:h-[460px] lg:h-full lg:rounded-none lg:border-0">
                      <Frost from={index % 2 ? "corners" : "below"} />
                      <Picture />
                    </div>
                    <ul className="mt-5 grid gap-x-8 gap-y-2 text-body text-steel sm:grid-cols-3 lg:hidden">
                      {facts.map((fact) => (
                        <li key={fact} className="border-t border-ash pt-3 max-sm:first:border-t-0 max-sm:first:pt-0 sm:border-t-0 sm:pt-0">
                          {glue(fact)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Band>
  );
}

function Before() {
  return (
    <div className="relative grid h-full gap-4 px-4 pt-5 sm:grid-cols-[1.3fr_1fr] sm:gap-6 sm:px-10 sm:pt-10">
      <div className="h-full rounded-t-cards border border-b-0 border-ash bg-white px-5 pt-4 shadow-md [background-image:linear-gradient(transparent_31px,#eef2fb_31px)] [background-position:0_52px] [background-size:100%_32px] sm:px-7 sm:pt-5">
        <p className="flex h-8 items-center gap-2 text-body-sm font-medium text-charcoal">
          <Face who="maja" size={24} />
          Maja, dziś <span className="tabular-nums text-xs">16:30</span>
        </p>
        <div className="mt-1 text-body leading-8 text-charcoal sm:mt-0">
          <p className="font-medium">Pan Tadeusz, inwokacja</p>
          <p>1. Do kogo mówi poeta?</p>
          <p>2. Zaznaczyć apostrofę i{"\u00a0"}porównanie.</p>
          <p>3. Po co są w{"\u00a0"}tekście?</p>
          <p className="text-electric-blue">Na koniec quiz.</p>
        </div>
      </div>
      <Glass className="hidden h-fit p-5 sm:block">
        <p className="text-body-sm font-medium text-charcoal">Ostatnio słabiej</p>
        <ul className="mt-2 divide-y divide-deep-sapphire/10 text-body-sm">
          {[
            ["Funkcja epitetu", "2 błędy"],
            ["Podmiot liryczny", "1 błąd"],
            ["Narrator a autor", "1 błąd"],
          ].map(([name, count]) => (
            <li key={name} className="flex h-11 items-center justify-between gap-3 text-charcoal">
              {name}
              <span className="text-steel">{count}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-body-sm font-medium text-charcoal">Pod ręką</p>
        <p className="mt-2 flex h-10 items-center gap-2 rounded-buttons border border-ash bg-white px-3 text-body-sm text-charcoal">
          <BookOpen className="size-4 text-electric-blue" strokeWidth={1.75} />
          Inwokacja, notatki
        </p>
      </Glass>
    </div>
  );
}

function During() {
  return (
    <div className="relative h-full">
      <EmailSheet size="tall" className={cn(INKED, "absolute inset-x-3 top-5 px-4 py-3.5 [&>div]:whitespace-normal sm:hidden")} />
      <EmailSheet size="mid" className={cn(INKED, "absolute left-10 top-10 hidden w-[430px] px-8 py-7 sm:block")} />
      <Glass blur className="absolute bottom-6 left-1/2 w-[calc(100%-32px)] max-w-[340px] -translate-x-1/2 p-5 sm:bottom-10 sm:left-auto sm:right-10 sm:translate-x-0">
        <p className="flex items-center justify-between text-xs font-medium text-steel">
          Quiz
          <Face who="zuzanna" size={24} />
        </p>
        <p className="mt-1.5 text-pretty text-body-lg font-medium text-charcoal">She ___ to school yesterday.</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {["go", "goes", "went"].map((answer) => (
            <span key={answer} className={cn("flex h-11 items-center justify-center gap-1.5 rounded-buttons border text-body", answer === "went" ? "border-[#86efac] bg-soft-mint text-[#15803d]" : "border-ash bg-white text-charcoal")}>
              {answer === "went" ? <Check className="size-4" strokeWidth={2.5} /> : null}
              {answer}
            </span>
          ))}
        </div>
      </Glass>
    </div>
  );
}

function After() {
  const field = "flex h-11 items-center justify-between rounded-buttons border border-ash bg-white px-3 text-body text-charcoal";
  return (
    <div className="relative flex h-full justify-center px-4 pt-6 sm:pt-10">
      <Glass className="h-full w-full max-w-[460px] rounded-b-none border-b-0 p-5 sm:p-7">
        <p className="flex items-center gap-2.5 text-body-lg font-medium text-charcoal">
          <Face who="kacper" size={28} />
          Praca domowa dla Kacpra
        </p>
        <p className="mt-5 text-body-sm text-steel">Temat</p>
        <p className={cn(field, "mt-1.5")}>
          Twierdzenie Pitagorasa
          <span className="hidden sm:block">
            <Tag tone="blue">Z Examax</Tag>
          </span>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <p className="text-body-sm text-steel">Liczba zadań</p>
            <p className={cn(field, "mt-1.5")}>8 zadań</p>
          </div>
          <div>
            <p className="text-body-sm text-steel">Termin</p>
            <p className={cn(field, "mt-1.5")}>
              na czwartek
              <CalendarDays className="hidden size-4 text-fog sm:block" strokeWidth={1.75} />
            </p>
          </div>
        </div>
        <DrawnButton className="mt-5 h-11 text-body">Zadaj</DrawnButton>
        <p className="mt-5 flex items-center gap-2 border-t border-deep-sapphire/10 pt-4 text-body-sm text-steel">
          <Check className="size-4 text-electric-blue" strokeWidth={2.25} />
          Tablica z lekcji zapisana
        </p>
      </Glass>
    </div>
  );
}

function Month() {
  return (
    <div className="relative px-4 pt-4 sm:px-10 sm:pt-6">
      <Glass className="px-5 pb-2 pt-5 sm:px-7 sm:pt-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-body-sm text-steel">Grudzień, szacunek</p>
            <p className="mt-1 text-heading font-medium tabular-nums text-charcoal">{zl(MONTH_SUM)}</p>
          </div>
          <SampleNote className="hidden pb-1.5 sm:block" />
        </div>
        <ul className="mt-4 divide-y divide-deep-sapphire/10 border-t border-deep-sapphire/10">
          {(Object.keys(PROFILES) as StudentKey[]).map((who) => {
            const { lessons } = PROFILES[who];
            return (
              <li key={who} className="flex h-14 items-center gap-2 sm:gap-3 text-body text-charcoal">
                <Face who={who} size={28} />
                <span className="shrink-0 sm:w-[72px]">{STUDENTS[who].name}</span>
                <span className="hidden flex-1 gap-1.5 sm:flex">
                  {Array.from({ length: lessons }, (_, index) => (
                    <span key={index} className="h-5 w-2 rounded-[3px] bg-[#93c5fd]" />
                  ))}
                  {/* Called off: seen, not counted. */}
                  {who === "szymon" ? (
                    <>
                      <span className="h-5 w-2 rounded-[3px] border border-dashed border-fog" />
                      <span className="ml-1.5 text-body-sm text-steel">odwołana</span>
                    </>
                  ) : null}
                </span>
                <span className="whitespace-nowrap text-body-sm text-steel max-sm:ml-auto">{lessons} lekcji</span>
                <span className="w-[68px] shrink-0 text-right tabular-nums text-body-sm">{zl(PROFILES[who].sum)}</span>
              </li>
            );
          })}
          <li className="flex h-14 items-center gap-3 text-body text-charcoal">
            <span className="whitespace-nowrap">{OTHERS_ROW.name}</span>
            <span className="ml-auto whitespace-nowrap text-body-sm text-steel max-sm:hidden">{OTHERS_ROW.lessons} lekcji</span>
            <span className="w-[68px] shrink-0 text-right text-body-sm tabular-nums max-sm:ml-auto">{zl(OTHERS_ROW.sum)}</span>
          </li>
        </ul>
      </Glass>
    </div>
  );
}
