"use client";

import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { glue } from "@/components/enterprise/pieces";
import { SUBJECTS } from "@/components/progress/events";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { AppWindow } from "@/components/tutors/AppWindow";
import { SCRIPTS } from "@/components/tutors/board-script";
import { STUDENTS } from "@/components/tutors/data";
import { Frost } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face, Marta, useNear, useOnScreen, useStill, useTurn } from "@/components/tutors/kit";
import { cn } from "@/lib/cn";

const Board = dynamic(() => import("@/components/tutors/Board").then((module) => module.Board), { ssr: false, loading: () => <EmptyBoard /> });
/** The board before its own part of the page has loaded: the same sheet, nothing on it yet. */
const EmptyBoard = () => <div className="h-full bg-canvas-muted [background-image:radial-gradient(#d4d4d4_1px,transparent_1px)] [background-size:20px_20px]" />;
const NOTES = [
  { title: "Notatki pod ręką", text: "Przygotowujesz je przed lekcją." },
  { title: "Quiz w trakcie", text: "Dodajesz pytanie na tablicę." },
  { title: "Własny link do rozmowy", text: "Rozmowa toczy się tam, gdzie zwykle." },
];

/** Section 3: the lesson itself, on a board two people share. The page's one band from edge to edge. */
export function BoardSection() {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<HTMLSpanElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  /* Early enough that Tab from the cells above finds its tools. */
  const near = useNear(box, "1400px");
  /* The pictures around it wait while it is in the middle; it goes on for as long as any of it can be seen. */
  useTurn(box);
  const seen = useOnScreen(box);
  const still = useStill();
  const [paused, setPaused] = useState(false);
  const [lesson, setLesson] = useState(0);
  const setClock = useCallback((text: string) => {
    if (timer.current && timer.current.textContent !== text) timer.current.textContent = text;
  }, []);
  const { who, topic } = SCRIPTS[lesson];
  return (
    <section id="tablica" aria-labelledby="board-heading" className="relative scroll-mt-14 overflow-clip border-b border-ash bg-white">
      <div className="relative px-4">
        <Frost />
        <Heading id="board-heading" left lines={["Tablica, na której", "piszecie razem"]} className="relative mx-auto max-w-[var(--page-max-width)]">
          Po lekcji zostaje zapisana, więc następną zaczynacie od tego samego miejsca.
        </Heading>
        <div ref={box} className="relative mx-auto max-w-[1200px] pb-8 lg:pb-16">
          <div
            role="tablist"
            aria-label="Lekcje na tablicy"
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              const next = (lesson + step + SCRIPTS.length) % SCRIPTS.length;
              setLesson(next);
              tabs.current[next]?.focus();
            }}
            className="mx-auto grid max-w-[760px] grid-cols-3 gap-1.5 sm:gap-2"
          >
            {SCRIPTS.map((script, index) => {
              const { name, subject } = STUDENTS[script.who];
              return (
                <button
                  key={script.who}
                  ref={(node) => {
                    tabs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`board-tab-${script.who}`}
                  aria-selected={lesson === index}
                  aria-controls="board-panel"
                  aria-label={`${SUBJECTS[subject].name}, ${name}`}
                  tabIndex={lesson === index ? 0 : -1}
                  onClick={() => setLesson(index)}
                  className={cn(
                    "focus-ring inline-flex h-10 min-w-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-buttons border border-ash px-2 text-body leading-none transition-colors duration-200 md:h-[34px]",
                    lesson === index ? "bg-white text-charcoal shadow-subtle" : "bg-paper-mist text-steel hover:text-charcoal",
                  )}
                >
                  <SubjectMark subject={subject} className="size-4 shrink-0" />
                  <span>
                    <span className="hidden sm:inline">{SUBJECTS[subject].name}, </span>
                    {name}
                  </span>
                </button>
              );
            })}
          </div>
          <div role="tabpanel" id="board-panel" aria-labelledby={`board-tab-${who}`} className="mt-4 md:mt-6">
            <AppWindow
              active="Tablice"
              person={<Marta size={28} />}
              title={
                <>
                  <SubjectMark subject={STUDENTS[who].subject} />
                  <span className="truncate">{topic}</span>
                </>
              }
              right={
                <div className="flex shrink-0 items-center gap-3 text-body-sm">
                  <span className="flex -space-x-1">
                    <Marta size={26} className="ring-2 ring-white" />
                    <Face who={who} size={26} className="ring-2 ring-white" />
                  </span>
                  <span className="hidden items-center gap-2 text-steel sm:flex">
                    <span className="size-1.5 rounded-full bg-electric-blue" />
                    Lekcja trwa
                  </span>
                  <span ref={timer} aria-hidden data-board-clock className="w-10 text-right tabular-nums text-xs text-steel">
                    23:41
                  </span>
                </div>
              }
              className="h-[580px] lg:h-[680px]"
            >
              {near ? (
                <Board
                  lesson={lesson}
                  running={seen && !paused && !still}
                  still={still}
                  onClock={setClock}
                  paused={paused}
                  onPause={() => setPaused((value) => !value)}
                  onEnd={() => setLesson((lesson + 1) % SCRIPTS.length)}
                />
              ) : (
                <EmptyBoard />
              )}
            </AppWindow>
          </div>
        </div>
      </div>
      <div className="relative border-t border-ash bg-white px-4">
        <div className="mx-auto grid max-w-[var(--page-max-width)] grid-cols-1 divide-y divide-ash border-x border-ash md:grid-cols-3 md:divide-x md:divide-y-0">
          {NOTES.map(({ title, text }) => (
            <div key={title} className="px-5 py-5 sm:p-8">
              <h3 className="text-body-lg font-medium text-charcoal">{title}</h3>
              <p className="mt-2 text-body text-steel">{glue(text)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
