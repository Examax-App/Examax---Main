"use client";

import { useRef, useState } from "react";
import { CalendarDays, ClipboardCheck, ClipboardList, NotebookPen, PenLine } from "lucide-react";
import { Band, glue } from "@/components/enterprise/pieces";
import { SOURCES, SUMMARIES, WHO } from "@/components/tutors/assistant";
import { STUDENTS } from "@/components/tutors/data";
import { Frost, GLASS, Glass } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face } from "@/components/tutors/kit";
import { SubjectLine } from "@/components/tutors/marks";
import type { PlanKey } from "@/components/tutors/student-plans";
import { cn } from "@/lib/cn";

const ICONS = [CalendarDays, PenLine, ClipboardCheck, ClipboardList, NotebookPen];
const PROMISES = [
  { title: "Widzi tylko Twoich uczniów", text: "Korzysta z danych uczniów z Twojej listy." },
  { title: "Proponuje, Ty zatwierdzasz", text: "Bez Twojej zgody nic się nie zmienia." },
  { title: "Pokazuje źródła", text: "Widzisz, na czym opiera się podsumowanie." },
];

/** The third AI section: loose panes. A sentence of the summary lights what it was taken from. */
export function SourceSection() {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [who, setWho] = useState<PlanKey>("maja");
  const [picked, setPicked] = useState("0-0");
  const { when, groups, sources } = SUMMARIES[who];
  const [group, row] = picked.split("-").map(Number);
  const from = groups[group].rows[row].from;
  const choose = (student: PlanKey) => {
    setWho(student);
    setPicked("0-0");
  };
  return (
    <Band labelledBy="sources-heading">
      <Heading id="sources-heading" lines={["Podsumowanie", "przed lekcją"]}>
        Kliknij zdanie i zobacz, skąd to wiadomo.
      </Heading>
      <div data-sources className="relative border-t border-ash px-4 pb-8 pt-7 sm:px-8 sm:pb-14">
        <Frost from="right" />
        <div
          role="tablist"
          aria-label="Uczeń"
          onKeyDown={(event) => {
            const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const next = (WHO.indexOf(who) + step + WHO.length) % WHO.length;
            choose(WHO[next]);
            tabs.current[next]?.focus();
          }}
          className="relative mx-auto grid max-w-[420px] grid-cols-3 gap-1.5"
        >
          {WHO.map((student, index) => (
            <button
              key={student}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`source-tab-${student}`}
              aria-selected={who === student}
              aria-controls="source-panel"
              tabIndex={who === student ? 0 : -1}
              onClick={() => choose(student)}
              className={cn("focus-ring flex h-10 cursor-pointer items-center justify-center gap-2 rounded-buttons border border-ash text-body transition-colors duration-150", who === student ? "bg-white text-charcoal shadow-subtle" : "bg-paper-mist text-steel hover:text-charcoal")}
            >
              <Face who={student} size={22} />
              {STUDENTS[student].name}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="source-panel" aria-labelledby={`source-tab-${who}`} className="relative mt-7 grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-8">
          <Glass className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-body-lg font-medium text-charcoal">{when}</p>
              <SubjectLine who={who} className="max-sm:hidden" />
            </div>
            {groups.map(({ name, rows }, at) => (
              <div key={name} role="group" aria-label={name} className="mt-5">
                <p className="text-body-sm text-steel">{name}</p>
                <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-1">
                  {rows.map((entry, index) => {
                    const on = at === group && index === row;
                    return (
                      <button
                        key={entry.name}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicked(`${at}-${index}`)}
                        className={cn("focus-ring flex min-h-11 w-full cursor-pointer items-center rounded-buttons border px-3 py-1 text-left text-body leading-5 transition-[background-color,border-color] duration-200", on ? "border-[#93c5fd] bg-white font-medium text-charcoal" : "border-transparent text-charcoal hover:bg-white/70")}
                      >
                        {glue(entry.name)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Glass>

          <ul aria-label="Źródła" aria-live="polite" className="grid content-center gap-2.5 sm:gap-3">
            {SOURCES.map((name, index) => {
              const lit = from.includes(index);
              const Icon = ICONS[index];
              return (
                <li
                  key={name}
                  data-lit={lit}
                  className={cn("flex items-center gap-3.5 rounded-cards px-4 py-3 transition-[background-color,border-color,box-shadow,transform] duration-300 motion-reduce:transition-none min-h-[88px] sm:min-h-[76px] lg:odd:mr-10 lg:even:ml-10", GLASS, lit ? "!border-[#93c5fd] !bg-white" : "!bg-white/30 !shadow-none")}
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-buttons border transition-colors duration-300", lit ? "border-[#bfdbfe] bg-soft-blue/50 text-electric-blue" : "border-white bg-white/50 text-fog")}>
                    <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-body font-medium transition-colors duration-300", lit ? "text-charcoal" : "text-steel")}>
                      {name}
                      {lit ? <span className="sr-only">, źródło tego zdania</span> : null}
                    </span>
                    <span className="mt-0.5 block text-pretty text-body-sm text-steel">{glue(sources[index]).replace(/(\d) (?=grudnia)/g, "$1\u00a0")}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <ul className="grid border-t border-ash sm:grid-cols-3 sm:divide-x sm:divide-ash">
        {PROMISES.map(({ title, text }) => (
          <li key={title} className="border-ash px-5 py-5 max-sm:border-b max-sm:last:border-b-0 sm:px-8 sm:py-7">
            <h3 className="text-body-lg font-medium text-charcoal">{glue(title)}</h3>
            <p className="mt-1.5 text-pretty text-body text-steel">{glue(text)}</p>
          </li>
        ))}
      </ul>
    </Band>
  );
}
