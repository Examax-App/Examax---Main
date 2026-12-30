"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Pencil } from "lucide-react";
import { Band, Cells, DrawnButton, glue, LATE, after, Tag } from "@/components/enterprise/pieces";
import { Stage } from "@/components/enterprise/Stage";
import { ExamaxSheet, ListSheet, QuizSheet, ReadingSheet, TestSheet, WorkbookSheet } from "@/components/tutors/sheets";
import { type StudentKey, STUDENTS } from "@/components/tutors/data";
import { Frost, type FrostSide, Glass } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face } from "@/components/tutors/kit";
import { State } from "@/components/tutors/marks";
import { cn } from "@/lib/cn";

/** Each card in its subject's own hue. */
const HUE = { math: "#2563eb", polish: "#22c55e", english: "#8b5cf6" };
type Progress = "Zadane" | "Oddane" | "Sprawdzone" | "termin minął wczoraj";
const MARK = { Zadane: "ring", Oddane: "dot", Sprawdzone: "check", "termin minął wczoraj": "ring" } as const;
const CARDS: { name: string; line: string; who: StudentKey; states: [Progress, Progress]; Sheet: () => React.ReactNode }[] = [
  { name: "Quiz", line: "Kilka pytań na szybkie sprawdzenie.", who: "zuzanna", states: ["Oddane", "Sprawdzone"], Sheet: QuizSheet },
  { name: "Zadania z Examax", line: "Dobrane do tematu ucznia.", who: "kacper", states: ["Zadane", "Oddane"], Sheet: ExamaxSheet },
  { name: "Lista zadań", line: "Co zrobić do następnej lekcji.", who: "szymon", states: ["termin minął wczoraj", "termin minął wczoraj"], Sheet: ListSheet },
  { name: "Czytanie", line: "Tekst i pytania do niego.", who: "maja", states: ["Oddane", "Sprawdzone"], Sheet: ReadingSheet },
  { name: "Zeszyt ćwiczeń", line: "Miejsce na obliczenia i szkice.", who: "kacper", states: ["Zadane", "Oddane"], Sheet: WorkbookSheet },
  { name: "Sprawdzian", line: "Jeden temat, punkty i czas.", who: "maja", states: ["Oddane", "Sprawdzone"], Sheet: TestSheet },
];

/** Section 6: the kinds of homework, in a row that slides, and who decides about the AI's draft. */
export function HomeworkSection() {
  const row = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState<"start" | "end" | null>("start");
  const measure = () => {
    const node = row.current;
    if (node) setEdge(node.scrollLeft < 8 ? "start" : node.scrollLeft > node.scrollWidth - node.clientWidth - 8 ? "end" : null);
  };
  const slide = (by: 1 | -1) => {
    const node = row.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node?.scrollBy({ left: by * (node.firstElementChild?.clientWidth ?? 300), behavior: calm ? "auto" : "smooth" });
  };
  const arrow = "focus-ring grid size-10 place-items-center rounded-full border border-ash bg-white text-charcoal transition-colors duration-150 enabled:cursor-pointer enabled:hover:bg-paper-mist disabled:text-silver";
  return (
    <Band id="zadania" labelledBy="homework-heading">
      <Heading id="homework-heading" lines={["Prace", "domowe"]}>
        Widzisz, które prace są zadane, oddane i sprawdzone.
      </Heading>
      {/* In the heading's own foot, so the space under it stays the page's. A phone swipes. */}
      <div className="relative hidden sm:block">
        <div className="absolute bottom-3 right-8 flex gap-2">
          <button type="button" aria-label="Poprzednie prace" disabled={edge === "start"} onClick={() => slide(-1)} className={arrow}>
            <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
          <button type="button" aria-label="Następne prace" disabled={edge === "end"} onClick={() => slide(1)} className={arrow}>
            <ArrowRight className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </div>
      <ul
        ref={row}
        tabIndex={0}
        aria-label="Rodzaje prac domowych"
        onScroll={measure}
        className="focus-ring flex snap-x snap-mandatory overflow-x-auto border-t border-ash [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {CARDS.map((card) => (
          <Kind key={card.name} {...card} />
        ))}
      </ul>
      <Cells columns={2}>
        <Wide from="corners" title="AI przygotuje szkic" text="Na podstawie prac ucznia zaproponuje kolejne zadania.">
          <Glass className="w-full max-w-[380px] p-5">
            <p className="flex items-center justify-between text-body font-medium text-charcoal">
              <span className="flex items-center gap-2">
                <Face who="kacper" size={24} />
                Kolejne zadania
              </span>
              <Tag tone="blue" icon={Pencil}>
                Szkic
              </Tag>
            </p>
            <ul className="mt-3 divide-y divide-deep-sapphire/10 border-t border-deep-sapphire/10 text-body-sm text-charcoal">
              {["Przekątna prostokąta", "Drabina oparta o ścianę", "Wysokość trójkąta"].map((task, index) => (
                <li key={task} className={cn("flex h-11 items-center gap-3", LATE)} style={after(200 + index * 140)}>
                  <span className="tabular-nums text-xs text-steel">{index + 1}</span>
                  {task}
                </li>
              ))}
            </ul>
          </Glass>
        </Wide>
        <Wide from="right" title="Zatwierdzasz przed wysłaniem" text="Uczeń dostaje tylko to, co zatwierdzisz.">
          <Glass className="w-full max-w-[380px] p-5">
            <ul className="divide-y divide-deep-sapphire/10 text-body-sm text-charcoal">
              {["Przekątna prostokąta", "Drabina oparta o ścianę"].map((task) => (
                <li key={task} className="flex h-11 items-center gap-3">
                  <Check className="size-4 text-electric-blue" strokeWidth={2.25} />
                  {task}
                </li>
              ))}
              <li className="flex h-11 items-center gap-3 text-steel line-through">
                <span className="w-4" />
                Wysokość trójkąta
              </li>
            </ul>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <DrawnButton secondary>Zmień</DrawnButton>
              <span className="transition-[transform,box-shadow] delay-300 duration-[420ms] [box-shadow:0_0_0_4px_#dbeaff] scale-[0.97] rounded-buttons group-data-[stage=wait]/stage:scale-100 group-data-[stage=wait]/stage:[box-shadow:0_0_0_0_#dbeaff]">
                <DrawnButton>Zatwierdź</DrawnButton>
              </span>
            </div>
          </Glass>
        </Wide>
      </Cells>
    </Band>
  );
}

function Wide({ title, text, from, children }: { title: string; text: string; from: FrostSide; children: React.ReactNode }) {
  return (
    <div className="relative flex min-w-0 flex-col p-5 sm:p-8">
      <Frost from={from} className="bottom-[104px] border-b border-ash" />
      <Stage className="group/stage relative flex min-h-[250px] select-none items-center justify-center sm:h-[280px]">{children}</Stage>
      <h3 className="relative mt-6 text-body-lg font-medium text-charcoal">{title}</h3>
      <p className="relative mt-2 text-pretty text-body text-steel">{glue(text)}</p>
    </div>
  );
}

function Kind({ name, line, who, states, Sheet }: (typeof CARDS)[number]) {
  const card = useRef<HTMLLIElement>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const node = card.current;
    if (!node) return;
    let wait = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(wait);
        if (!entries[entries.length - 1].isIntersecting) return;
        wait = window.setTimeout(() => {
          setChanged(true);
          observer.disconnect();
        }, 700);
      },
      { threshold: 0.6 },
    );
    observer.observe(node);
    return () => {
      window.clearTimeout(wait);
      observer.disconnect();
    };
  }, []);
  const state = states[changed ? 1 : 0];
  return (
    <li ref={card} className="w-[calc(100%/1.35)] shrink-0 snap-start border-r border-ash last:border-r-0 sm:w-[calc(100%/2.4)] md:w-[calc(100%/2.5)] lg:w-[calc(100%/3.5)]">
      <div aria-hidden className="relative grid h-[440px] select-none place-items-center border-b border-ash pt-9">
        <Frost tint={HUE[STUDENTS[who].subject]} from="below" />
        <div className="relative">
          <Sheet />
        </div>
        <Face who={who} size={26} className="absolute left-4 top-[15px] ring-2 ring-white" />
        <span key={state} className="animate-view-swap absolute right-4 top-4">
          <State mark={MARK[state]} className="bg-white shadow-subtle">
            {state}
          </State>
        </span>
      </div>
      <h3 className="px-5 pt-5 text-body-lg font-medium text-charcoal">{name}</h3>
      <p className="mt-1 px-5 pb-6 text-body text-steel">{glue(line)}</p>
    </li>
  );
}
