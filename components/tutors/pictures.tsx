"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Folder, FolderOpen } from "lucide-react";
import { Tag } from "@/components/enterprise/pieces";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { BLOCK_GAP, LessonBlock, OnlyThisWeek, place, Trace, WeekGrid } from "@/components/tutors/Calendar";
import { EARNING_DAYS, HELD, KIND_ICON, MATERIALS, MONTH_SUM, STUDENTS, TO_CHECK, TODAY, zl } from "@/components/tutors/data";
import { GLASS } from "@/components/tutors/Frost";
import { Face } from "@/components/tutors/kit";
import { State, SubjectLine, TopicTag } from "@/components/tutors/marks";
import { cn } from "@/lib/cn";

/*
 * The six cells' pictures. Each has one small movement, played while the
 * pointer or the focus is on its cell (`on`), and goes back after it. They run
 * off their cell's lower edge.
 */

const MOVE = "transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";

/** A: the tutor's home, 14:20, forty minutes before Kacper's lesson. */
export function HomePicture({ on }: { on: boolean }) {
  return (
    <div className={cn(GLASS, "grid h-full grid-cols-1 rounded-t-cards border-b-0 backdrop-blur-md md:grid-cols-[1.35fr_1fr] md:divide-x md:divide-deep-sapphire/10")}>
      <div className="p-4 md:p-5">
        <p className="text-body-sm font-medium text-charcoal">Dzisiaj</p>
        <div className="relative mt-3">
          <span className={cn("absolute inset-x-0 top-0 z-10 flex items-center", MOVE, on ? "translate-y-[26px]" : "translate-y-0")}>
            <span className="size-2 rounded-full bg-electric-blue" />
            <span className="h-px flex-1 bg-electric-blue" />
          </span>
          <ul className="flex flex-col gap-3 pt-[30px] md:gap-4">
            {TODAY.map(({ time, who, topic }, index) => (
              <li key={time} className="flex h-16 items-start gap-3 md:h-20">
                <span className="w-10 shrink-0 pt-2 tabular-nums text-xs text-steel">{time}</span>
                <span className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border border-ash bg-white pl-3 pr-2">
                  <Face who={who} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-sm font-medium text-charcoal">{STUDENTS[who].name}</span>
                    <span className="flex items-start gap-1.5 text-xs leading-4 text-steel">
                      <SubjectMark subject={STUDENTS[who].subject} className="mt-px" />
                      {topic}
                    </span>
                  </span>
                  {index === 0 ? (
                    <span className={cn("rounded-md bg-primary-action-fill px-2 py-1.5 text-xs font-medium text-white", MOVE, on ? "opacity-100" : "translate-x-2 opacity-0")}>Dołącz</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* Between a phone and a tablet only its heading would fit. */}
      <div className="border-t border-deep-sapphire/10 p-4 sm:max-md:hidden md:border-t-0 md:p-5">
        <p className="text-body-sm font-medium text-charcoal">Do sprawdzenia</p>
        <ul className="mt-3 flex flex-col divide-y divide-deep-sapphire/10">
          {TO_CHECK.map(({ who, work, when }) => (
            <li key={who} className="flex h-16 items-center gap-3 md:h-24">
              <Face who={who} size={28} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2 text-body-sm font-medium text-charcoal">
                  {STUDENTS[who].name}
                  <span className="whitespace-nowrap text-xs font-normal text-steel">{when}</span>
                </span>
                <span className="block truncate text-xs text-steel">{work}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** B: this week. Maja's lesson moves from Tuesday to Thursday, and only this once. */
export function CalendarPicture({ on }: { on: boolean }) {
  return (
    <>
      <Week on={on} days={[28, 29, 30, 31, 32]} className="hidden sm:block" />
      <Week on={on} days={[29, 30, 31]} className="sm:hidden" />
    </>
  );
}
const HOUR = 54;
function Week({ on, days, className }: { on: boolean; days: number[]; className: string }) {
  return (
    <WeekGrid hour={HOUR} days={days} glass className={cn(GLASS, "overflow-hidden rounded-t-[10px] border-b-0", className)}>
      {(lesson) => {
        const { top, height } = place(lesson, HOUR);
        return (
          <>
            <span className="absolute inset-x-[3px]" style={{ top, height }}>
              <Trace />
            </span>
            <span className={cn("absolute inset-x-[3px] z-[2]", MOVE)} style={{ top, height, transform: on ? `translateX(calc(200% + ${2 * BLOCK_GAP + 2}px))` : undefined }}>
              <LessonBlock lesson={lesson} lifted={on} />
              <OnlyThisWeek className={cn("absolute right-0 bottom-[calc(100%+3px)] transition-opacity duration-200", on ? "opacity-100 delay-300" : "opacity-0")} />
            </span>
          </>
        );
      }}
    </WeekGrid>
  );
}

/** C: Kacper's page; his topic is mastered. */
export function StudentPicture({ on }: { on: boolean }) {
  const row = "flex h-12 items-center justify-between gap-2 text-body-sm font-medium text-charcoal md:h-14";
  return (
    <div className={cn(GLASS, "h-full rounded-t-cards border-b-0 p-5")}>
      <div className="flex items-center gap-3">
        <Face who="kacper" size={48} />
        <div>
          <p className="text-body-lg font-medium text-charcoal">Kacper</p>
          <SubjectLine who="kacper" className="mt-0.5" />
        </div>
      </div>
      <p className="mt-5 flex items-center justify-between border-y border-deep-sapphire/10 py-3 text-body-sm">
        <span className="text-steel">Najbliższa lekcja</span>
        <span className="font-medium text-charcoal">
          dziś, <span className="tabular-nums text-body-sm">15:00</span>
        </span>
      </p>
      <ul className="mt-2">
        <li className={row}>
          Twierdzenie Pitagorasa
          <span className="grid justify-items-end [&>*]:col-start-1 [&>*]:row-start-1">
            <span className={cn(MOVE, on && "-translate-y-1 opacity-0")}>
              <State mark="dot">W nauce</State>
            </span>
            <span className={cn(MOVE, "self-center", !on && "translate-y-1 opacity-0")}>
              <Tag tone="green" icon={Check}>
                Opanowany
              </Tag>
            </span>
          </span>
        </li>
        <li className={row}>
          Procenty
          <TopicTag state="Opanowany" />
        </li>
        <li className={row}>
          Potęgi
          <TopicTag state="Do odkrycia" />
        </li>
      </ul>
    </div>
  );
}

const FULLEST = EARNING_DAYS.reduce((best, { sum }, index) => (sum > EARNING_DAYS[best].sum ? index : best), 0);
const TALLEST = EARNING_DAYS[FULLEST].sum;

/** D: December so far, a bar a lesson day. The bar under the pointer says its day; without a pointer, the fullest day does. */
export function EarningsPicture({ on }: { on: boolean }) {
  const bars = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(FULLEST);
  useEffect(() => {
    if (!on) return;
    const find = (event: PointerEvent) => {
      const box = bars.current?.getBoundingClientRect();
      if (!box) return;
      setAt(Math.max(0, Math.min(EARNING_DAYS.length - 1, Math.floor(((event.clientX - box.left) / box.width) * EARNING_DAYS.length))));
    };
    window.addEventListener("pointermove", find, { passive: true });
    return () => window.removeEventListener("pointermove", find);
  }, [on]);
  const { day, sum } = EARNING_DAYS[at];
  const tall = (value: number) => `${(value / TALLEST) * 100}%`;
  return (
    <div className="flex h-full flex-col pb-5">
      <p className="text-heading font-medium tabular-nums text-charcoal">{zl(MONTH_SUM)}</p>
      <p className="mt-1 text-body-sm text-steel">Szacunek za {HELD.length} lekcji w grudniu</p>
      <div ref={bars} className="relative mt-10 flex min-h-0 flex-1 items-end border-b border-deep-sapphire/20">
        {EARNING_DAYS.map((entry, index) => (
          <span key={entry.day} className="flex h-full flex-1 items-end justify-center">
            <span
              className={cn("w-2 rounded-t-[3px] transition-colors duration-150", (on && index === at) || index === EARNING_DAYS.length - 1 ? "bg-deep-sapphire" : "bg-[#93c5fd]")}
              style={{ height: tall(entry.sum) }}
            />
          </span>
        ))}
        <span
          className={cn("absolute whitespace-nowrap rounded-md bg-charcoal px-2 py-1 text-xs text-white transition-opacity duration-150", on ? "opacity-100" : "opacity-0")}
          style={{ left: `${((at + 0.5) / EARNING_DAYS.length) * 100}%`, bottom: `calc(${tall(sum)} + 6px)`, transform: `translateX(-${((at + 0.5) / EARNING_DAYS.length) * 100}%)` }}
        >
          {day} grudnia, <span className="tabular-nums">{zl(sum)}</span>
        </span>
      </div>
      <p className="mt-2 flex justify-between text-xs text-steel">
        <span>{EARNING_DAYS[0].day} gru</span>
        <span>{EARNING_DAYS[EARNING_DAYS.length - 1].day} gru</span>
      </p>
    </div>
  );
}

/** F: folders on the left, everything there is on the right; one row goes into Kacper's folder. */
export function MaterialsPicture({ on }: { on: boolean }) {
  return (
    <div className="grid h-full grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-[208px_minmax(0,1fr)]">
      <ul className="text-body-sm text-charcoal">
        <Branch open name="Kacper" active={on} />
        <Branch open name="Geometria" depth={1} />
        <li className={cn("grid", "transition-[grid-template-rows,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", on ? "grid-rows-[1fr] opacity-100 delay-150" : "grid-rows-[0fr] opacity-0")}>
          <span className="flex min-h-0 items-center gap-2 overflow-hidden pl-[60px] leading-8 text-[#1d4ed8]">Trójkąty prostokątne</span>
        </li>
        <Branch name="Procenty" depth={1} />
        <Branch name="Maja" />
        <Branch name="Szymon" />
        <Branch name="Zuzanna" />
      </ul>
      <div className="relative">
        <div className={cn(GLASS, "h-full overflow-hidden rounded-t-cards border-b-0 backdrop-blur-md")}>
          <ul className="divide-y divide-deep-sapphire/10">
            {MATERIALS.map((material, index) => (
              <MaterialRow key={material.name} {...material} narrow className={index === 1 && on ? "opacity-40" : ""} />
            ))}
          </ul>
        </div>
        <div
          className={cn("absolute inset-x-0 top-11 hidden rounded-[10px] border border-[#93c5fd] bg-white shadow-md md:block", "origin-left transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", on ? "-translate-x-[230px] translate-y-[18px] scale-[0.3] opacity-0 [transition-delay:0ms,180ms]" : "opacity-0 duration-0")}
        >
          <MaterialRow {...MATERIALS[1]} narrow as="div" />
        </div>
      </div>
    </div>
  );
}

function Branch({ name, depth = 0, open = false, active = false }: { name: string; depth?: number; open?: boolean; active?: boolean }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  const Icon = open ? FolderOpen : Folder;
  return (
    <li className={cn("flex h-9 items-center gap-2 rounded-buttons px-2 transition-colors duration-150", active && "bg-soft-blue/60")} style={{ paddingLeft: 8 + depth * 22 }}>
      <Chevron className="size-3.5 text-silver" strokeWidth={2} />
      <Icon className="size-4 text-electric-blue" strokeWidth={1.75} />
      {name}
    </li>
  );
}

export function MaterialRow({ name, kind, subject, own, narrow = false, className, as: As = "li" }: (typeof MATERIALS)[number] & { /** In the cell: a small laptop has no room for the kind. */ narrow?: boolean; className?: string; as?: "li" | "div" }) {
  const Icon = KIND_ICON[kind];
  return (
    <As className={cn("flex h-11 items-center gap-2 px-3 text-body-sm sm:gap-3 sm:px-4 transition-opacity duration-150", className)}>
      <Icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate font-medium text-charcoal">{name}</span>
      <SubjectMark subject={subject} />
      <span className={cn("hidden w-14 shrink-0 text-steel sm:block", narrow && "lg:max-xl:hidden")}>{kind}</span>
      <span className="flex w-[70px] shrink-0 justify-end">
        <Tag tone={own ? "neutral" : "blue"}>{own ? "Własne" : "Z Examax"}</Tag>
      </span>
    </As>
  );
}
