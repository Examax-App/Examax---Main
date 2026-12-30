"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, Check, ClipboardList, PenLine, TrendingUp } from "lucide-react";
import { Band, DrawnButton, Tag } from "@/components/enterprise/pieces";
import { AppWindow } from "@/components/tutors/AppWindow";
import { Frost, Glass } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face, Marta, PauseButton, Steps, useStill, useTurn } from "@/components/tutors/kit";
import { INKED, Pen, Under } from "@/components/tutors/lessons";
import { SubjectLine } from "@/components/tutors/marks";
import { line } from "@/components/tutors/PlanProgress";
import { PLANS, PROGRESS } from "@/components/tutors/student-plans";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";
import styles from "@/components/tutors/tutors.module.css";

const STEPS = ["Marta planuje lekcję", "Marta zadaje pracę", "Marta zapisuje tablicę", "Marta sprawdza pracę"];
const PLACES = ["sm:col-span-3", "sm:col-span-2", "sm:col-span-2", "sm:col-span-3"];
const BLOCKS = [
  { icon: CalendarDays, title: "Najbliższa lekcja", empty: "Brak zaplanowanych lekcji", Content: NextLesson },
  { icon: ClipboardList, title: "Praca domowa", empty: "Brak nowych prac", Content: Homework },
  { icon: PenLine, title: "Tablica z lekcji", empty: "Brak zapisanych tablic", Content: SavedBoard },
  { icon: TrendingUp, title: "Postępy", empty: "Brak nowych wyników", Content: Mastered },
];
/** The line takes this long to reach its block, which then fills. */
const ARRIVES = 700;

/** Section 7: the student's window, filled in by what Marta does. What is filled stays until the loop starts over. */
export function StudentSection() {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const blocks = useRef<(HTMLDivElement | null)[]>([]);
  const turn = useTurn(box);
  const still = useStill();
  const [picked, setPicked] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [link, setLink] = useState("");
  const step = picked ?? (still ? STEPS.length - 1 : 0);

  const join = useCallback(() => {
    const home = stage.current?.getBoundingClientRect();
    const start = card.current?.getBoundingClientRect();
    const end = blocks.current[step]?.getBoundingClientRect();
    if (!home || !start || !end) return;
    /* Straight up into a block over the card, or along the foot and up into one beside it. It only ever crosses empty blocks. */
    const foot = end.bottom - home.top;
    const beside = end.left > start.right - 40;
    if (!beside) {
      const x = Math.min(start.right, end.right) - 28 - home.left;
      setLink(`M${x} ${start.top - home.top}V${foot}`);
      return;
    }
    /* The first block is reached between the two under it, so the line never crosses their titles. */
    const under = blocks.current[2]?.getBoundingClientRect();
    const x = (step === 0 && under ? under.right + 8 : end.left + Math.min(80, end.width / 2)) - home.left;
    const y = start.top + start.height / 2 - home.top;
    setLink(`M${start.right - home.left} ${y}H${x - 12}Q${x} ${y} ${x} ${y - 12}V${foot}`);
  }, [step]);
  useLayoutEffect(() => {
    join();
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(join);
    observer.observe(node);
    return () => observer.disconnect();
  }, [join]);

  return (
    <Band id="widok-ucznia" labelledBy="student-heading">
      <Heading id="student-heading" lines={["Widok ucznia"]}>
        Widzi najbliższą lekcję, pracę domową i własne postępy. Innych uczniów nie widzi.
      </Heading>
      <div ref={box}>
        <div ref={stage} className="relative overflow-hidden border-t border-ash px-5 pb-7 pt-9 sm:h-[700px] sm:px-8 sm:pt-14">
          <Frost />
          <AppWindow
            menu="student"
            active="Lekcje"
            person={<Face who="maja" size={28} />}
            title={
              <>
                <Face who="maja" size={24} className="lg:hidden" />
                Lekcje
              </>
            }
            right={<SubjectLine who="maja" />}
            className="relative mx-auto max-w-[320px] sm:max-w-[680px] lg:max-w-[900px]"
          >
            <Frost from="corners" />
            <div className="relative grid gap-3 p-3 sm:grid-cols-5 sm:gap-4 sm:p-5">
              {BLOCKS.map(({ Content, ...block }, index) => (
                <div
                  key={block.title}
                  ref={(node) => {
                    blocks.current[index] = node;
                  }}
                  data-filled={index <= step}
                  className={cn(index > 1 ? "h-[196px]" : "h-[140px]", "sm:h-[204px]", PLACES[index])}
                >
                  <Block {...block} filled={index <= step} late={index === step && !still}>
                    <Content step={step} />
                  </Block>
                </div>
              ))}
            </div>
          </AppWindow>
          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full" fill="none">
            <path
              key={`${step}-${link}`}
              d={link}
              pathLength={1}
              strokeDasharray="1"
              stroke="#93c5fd"
              strokeWidth="1"
              className={still ? undefined : styles.line}
            />
          </svg>
          <div ref={card} className="relative mt-7 flex w-full max-w-[280px] items-center gap-3 rounded-cards border border-ash bg-white p-3.5 shadow-md max-sm:mx-auto sm:absolute sm:bottom-8 sm:left-8 sm:mt-0">
            <Marta size={34} />
            <span key={step} aria-live={paused ? "polite" : "off"} className="animate-view-swap text-body font-medium text-charcoal">
              {STEPS[step]}
            </span>
          </div>
          <PauseButton paused={paused} onToggle={() => setPaused((value) => !value)} className="absolute right-2 top-2" />
        </div>
        <Steps label="Co robi Marta" steps={STEPS} current={step} running={turn && !paused} seconds={5} onStep={setPicked} last />
      </div>
    </Band>
  );
}

/** A block's title, and either what Marta put there or that there is nothing yet. */
function Block({ icon: Icon, title, empty, filled, late, children }: { icon: IconComponent; title: string; empty: string; filled: boolean; /** The line is still on its way. */ late: boolean; children: React.ReactNode }) {
  const fade = "transition-opacity duration-[420ms] ease-out motion-reduce:transition-none";
  const wait = { transitionDelay: late ? `${ARRIVES}ms` : "0ms" };
  return (
    <Glass className="relative flex h-full flex-col p-4 sm:p-5">
      <p className="flex items-center gap-1.5 text-body-sm font-medium text-steel">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        {title}
      </p>
      <p aria-hidden={filled} className={cn("absolute left-4 top-11 text-body text-steel sm:left-5 sm:top-[52px]", fade, filled && "opacity-0")} style={wait}>
        {empty}
      </p>
      <div aria-hidden={!filled} className={cn("flex min-h-0 flex-1 flex-col", fade, !filled && "opacity-0")} style={wait}>
        {children}
      </div>
    </Glass>
  );
}

function NextLesson() {
  return (
    <div className="mt-auto flex items-center gap-3">
      <Marta size={40} />
      <p className="min-w-0 flex-1">
        <span className="block text-body-lg font-medium text-charcoal sm:text-heading-sm">dziś 16:30</span>
        <span className="block truncate text-body-sm text-steel sm:text-body">z Martą Lis</span>
      </p>
      <DrawnButton>Dołącz</DrawnButton>
    </div>
  );
}
/** Set, then half done, then all of it checked. */
function Homework({ step }: { step: number }) {
  const made = [0, 0, 3, 6][step];
  return (
    <div className="mt-auto">
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-body-lg font-medium text-charcoal sm:text-heading-sm">6 pytań</span>
        <span className="text-body-sm text-steel">na 5 stycznia</span>
      </p>
      <p aria-hidden className="mt-3 grid grid-cols-6 gap-1.5">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className={cn("h-1.5 rounded-full transition-colors duration-500 motion-reduce:transition-none", index < made ? "bg-electric-blue" : "bg-deep-sapphire/12")} />
        ))}
      </p>
      <p className="mt-2 text-xs text-steel">{made === 6 ? "Sprawdzone" : `Zrobione ${made} z 6`}</p>
    </div>
  );
}
/** What was left on the board after Maja's lesson (PolishLesson in lessons.tsx). */
function SavedBoard() {
  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col justify-center rounded-buttons border border-ash bg-white px-4 [background-image:radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:16px_16px]">
      <div className={cn(INKED, "whitespace-nowrap text-[15px] leading-8 text-charcoal")}>
        <p>
          <Under
            ink={
              <svg viewBox="0 0 200 24" preserveAspectRatio="none" className="absolute -left-1.5 inset-y-[12%] h-[76%] w-[calc(100%+8px)]">
                <Pen who="marta" d="M7 13Q60 10 100 12.5T193 11.5" from={0} to={0} width={19} faint />
              </svg>
            }
          >
            Litwo! Ojczyzno moja!
          </Under>
        </p>
        <p>
          ty jesteś{" "}
          <Under
            ink={
              <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-2 w-full">
                <Pen who="student" d="M1 4.5Q26 2 50 4.5T99 3.5" from={0} to={0} width={2.4} />
              </svg>
            }
          >
            jak zdrowie;
          </Under>
        </p>
      </div>
      <p className="mt-2 flex gap-2 text-xs font-medium">
        <span className="rounded-[4px] bg-[#dbeaff] px-2 py-1 text-deep-sapphire">apostrofa</span>
        <span className="rounded-[4px] bg-[#ede9fe] px-2 py-1 text-[#5b21b6]">porównanie</span>
      </p>
    </div>
  );
}
/** Maja's progress as her tutor sees it (PlanProgress), small. */
const PLANNED = PLANS.maja.flatMap(({ lessons }) => lessons);
const HELD_NOW = PLANNED.filter(Boolean).length;
const GROWTH = line([...PROGRESS.maja.held, HELD_NOW].map((held) => held / PLANNED.length));
function Mastered() {
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-heading-sm font-medium tabular-nums text-charcoal sm:text-heading">{Math.round((HELD_NOW / PLANNED.length) * 100)}%</span>
        <span className="flex items-center gap-2 text-body-sm text-charcoal">
          Interpunkcja
          <Tag tone="green" icon={Check}>
            Opanowany
          </Tag>
        </span>
      </div>
      <div aria-hidden className="relative -mx-4 -mb-4 mt-2 min-h-0 flex-1 overflow-hidden rounded-b-cards sm:-mx-5 sm:-mb-5">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs>
            <linearGradient id="student-progress" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2563eb" stopOpacity="0.28" />
              <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Half the plan is the box's height here: there is no scale to read. */}
          <g transform="translate(0 -92) scale(1 1.9)">
            <path d={`${GROWTH}L100 100L0 100Z`} fill="url(#student-progress)" />
            <path d={GROWTH} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      </div>
    </>
  );
}
