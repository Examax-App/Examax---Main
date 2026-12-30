"use client";

import { useRef, useState } from "react";
import NumberFlow from "@number-flow/react";
import { Check, Copy } from "lucide-react";
import { Panel } from "@/components/enterprise/pieces";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { AppPanel } from "@/components/tutors/AppWindow";
import { LessonBlock, OnlyThisWeek, place, Trace, WeekGrid } from "@/components/tutors/Calendar";
import { EVERYONE, HELD, MATERIALS, MONTH_SUM, OTHERS_ROW, PROFILES, PUPILS, type StudentKey, STUDENTS, TO_CHECK, WEEK, zl } from "@/components/tutors/data";
import { Glass } from "@/components/tutors/Frost";
import { Globe } from "@/components/tutors/Globe";
import { Face, Marta, useStill } from "@/components/tutors/kit";
import { State, SubjectLine, TopicTag } from "@/components/tutors/marks";
import { MaterialRow } from "@/components/tutors/pictures";
import { cn } from "@/lib/cn";
import type { CellKey } from "@/components/tutors/Possibilities";

/* What works inside each opened cell. The data is made up and stays in the page. */

/** One of a few, as the app's own switch: a row of buttons on grey. */
function Choice<T extends string>({ label, options, value, onChange, className }: { label: string; options: { value: T; name: string; short?: string }[]; value: T; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("flex w-fit gap-1", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          aria-label={option.short ? option.name : undefined}
          onClick={() => onChange(option.value)}
          className={cn("focus-ring h-10 min-w-10 cursor-pointer whitespace-nowrap rounded-buttons px-3 text-body-sm font-medium transition-colors duration-150", value === option.value ? "bg-paper-mist text-charcoal" : "text-steel hover:text-charcoal")}
        >
          {option.short ?? option.name}
        </button>
      ))}
    </div>
  );
}

function Home() {
  const [day, setDay] = useState("wt");
  const { lessons, name } = WEEK.find((entry) => entry.short === day) ?? WEEK[1];
  return (
    <AppPanel title="Dziś" right={<span className="text-body-sm text-steel">wtorek, 29 grudnia</span>}>
      <div className="grid divide-y divide-ash md:grid-cols-[1.5fr_1fr] md:divide-x md:divide-y-0">
        <div className="p-4 sm:p-5">
          <Choice label="Dzień tygodnia" options={WEEK.map((entry) => ({ value: entry.short, name: entry.name, short: entry.short }))} value={day} onChange={setDay} />
          <ul aria-live="polite" className="mt-3 min-h-[288px] divide-y divide-ash">
            {lessons.map(({ time, who, topic, cancelled }) => (
              <li key={`${name}-${time}`} className="flex h-[72px] items-center gap-3">
                <span className="w-11 shrink-0 tabular-nums text-xs text-steel">{time}</span>
                <Face who={who} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium text-charcoal">{PUPILS[who].name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-body-sm text-steel">
                    <SubjectMark subject={PUPILS[who].subject} />
                    {topic}
                  </span>
                </span>
                {cancelled ? <State mark="ring">Odwołana</State> : null}
              </li>
            ))}
            {lessons.length ? null : <li className="flex h-[72px] items-center text-body text-steel">Nowy Rok, bez lekcji</li>}
          </ul>
        </div>
        <div className="p-4 sm:p-5">
          <p className="flex h-10 items-center text-body font-medium text-charcoal">Do sprawdzenia</p>
          <ul className="mt-3 divide-y divide-ash">
            {TO_CHECK.map(({ who, work, when }) => (
              <li key={who} className="flex h-[72px] items-center gap-3">
                <Face who={who} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-body font-medium text-charcoal">
                    {STUDENTS[who].name}
                    <span className="text-xs font-normal text-fog">{when}</span>
                  </span>
                  <span className="mt-0.5 block text-body-sm text-steel">{work}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </AppPanel>
  );
}

/* Maja's lesson can go to any day but New Year's. On a phone the week starts on its Tuesday. */
const START = 1;
const LAST = 3;
const HOUR = 66;

function Calendar() {
  const [column, setColumn] = useState(START);
  const [shift, setShift] = useState<number | null>(null);
  const start = useRef({ x: 0, step: 1 });
  const [first] = useState(() => (typeof window !== "undefined" && window.innerWidth < 640 ? 1 : 0));
  const clamp = (value: number) => Math.max(first, Math.min(LAST, value));
  const drop = () => {
    if (shift === null) return;
    setColumn(clamp(column + Math.round(shift / start.current.step)));
    setShift(null);
  };
  return (
    <AppPanel title="Kalendarz" right={<span className="text-body-sm text-steel">28 grudnia – 1 stycznia</span>}>
      <WeekGrid hour={HOUR} days={first ? [29, 30, 31] : [28, 29, 30, 31, 32]} roomy={!first}>
        {(lesson) => {
          const { top, height } = place(lesson, HOUR);
          const moved = column !== START;
          return (
            <>
              <span className={cn("absolute inset-x-[3px] transition-opacity duration-150", moved || shift ? "opacity-100" : "opacity-0")} style={{ top, height }}>
                <Trace />
              </span>
              <button
                type="button"
                role="slider"
                aria-label="Lekcja Mai w tym tygodniu"
                aria-valuemin={first + 1}
                aria-valuemax={LAST + 1}
                aria-valuenow={column + 1}
                aria-valuetext={`${WEEK[column].name}, 16:30`}
                onKeyDown={(event) => {
                  const by = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
                  if (!by) return;
                  event.preventDefault();
                  setColumn((value) => clamp(value + by));
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  start.current = { x: event.clientX, step: (event.currentTarget.parentElement?.parentElement?.clientWidth ?? 120) + 1 };
                  setShift(0);
                }}
                onPointerMove={(event) => {
                  if (shift === null) return;
                  const { x, step } = start.current;
                  setShift(Math.max((first - column) * step, Math.min((LAST - column) * step, event.clientX - x)));
                }}
                onPointerUp={drop}
                onPointerCancel={drop}
                className={cn("focus-ring absolute inset-x-[3px] z-[2] cursor-grab touch-none rounded-md text-left active:cursor-grabbing", shift === null && "transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none")}
                style={{ top, height, transform: `translateX(calc((100% + 7px) * ${column - START} + ${shift ?? 0}px))` }}
              >
                <LessonBlock lesson={lesson} roomy={!first} lifted={moved || shift !== null} />
                <OnlyThisWeek className={cn("pointer-events-none absolute right-0 bottom-[calc(100%+3px)] transition-opacity duration-150", moved && shift === null ? "opacity-100" : "opacity-0")} />
              </button>
            </>
          );
        }}
      </WeekGrid>
    </AppPanel>
  );
}

function Student() {
  const [who, setWho] = useState<StudentKey>("kacper");
  const { next, topics, history, note } = PROFILES[who];
  return (
    <AppPanel title="Uczniowie">
      <div role="group" aria-label="Uczeń" className="flex gap-1 overflow-x-auto border-b border-ash p-2 sm:px-3">
        {EVERYONE.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={who === key}
            onClick={() => setWho(key)}
            className={cn("focus-ring flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-buttons pl-2 pr-3 text-body-sm font-medium transition-colors duration-150", who === key ? "bg-paper-mist text-charcoal" : "text-steel hover:text-charcoal")}
          >
            <Face who={key} size={24} />
            {STUDENTS[key].name}
          </button>
        ))}
      </div>
      <div className="grid divide-y divide-ash md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="flex items-center gap-3">
            <Face who={who} size={48} />
            <span>
              <span className="block text-body-lg font-medium text-charcoal">{STUDENTS[who].name}</span>
              <SubjectLine who={who} className="mt-0.5" />
            </span>
          </p>
          <p className="mt-4 flex justify-between border-t border-ash py-3 text-body text-steel">
            Najbliższa lekcja <span className="font-medium text-charcoal">{next}</span>
          </p>
          <ul className="divide-y divide-ash border-t border-ash">
            {topics.map(([topic, state]) => (
              <li key={topic} className="flex h-12 items-center justify-between gap-2 text-body text-charcoal">
                {topic}
                <TopicTag state={state} />
              </li>
            ))}
          </ul>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-body font-medium text-charcoal">Ostatnie lekcje</p>
          <ul className="mt-2">
            {history.map(([day, topic]) => (
              <li key={day} className="flex gap-4 py-1.5 text-body-sm">
                <span className="w-[84px] shrink-0 text-steel">{day}</span>
                <span className="text-charcoal">{topic}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-body font-medium text-charcoal">Notatka przed lekcją</p>
          <p className="mt-2 min-h-[60px] text-pretty rounded-buttons bg-canvas-muted p-3 text-body-sm text-steel">{note}</p>
        </div>
      </div>
    </AppPanel>
  );
}

const PLN = { style: "currency", currency: "PLN", maximumFractionDigits: 0, useGrouping: "always" } as const;

function Earnings() {
  const [price, setPrice] = useState<number>(STUDENTS.kacper.price);
  const sumOf = (who: StudentKey) => (who === "kacper" ? PROFILES.kacper.lessons * price : PROFILES[who].sum);
  const kacpers = PROFILES.kacper.lessons * (price - STUDENTS.kacper.price);
  return (
    <AppPanel title="Zarobki" right={<span className="text-body-sm text-steel">Grudzień</span>}>
      <div className="grid divide-y divide-ash md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="p-5 sm:p-6">
          <p className="text-body text-steel">{HELD.length} lekcji, jedna odwołana</p>
          <p className="mt-1 text-[40px] font-medium leading-[48px] tabular-nums text-charcoal">
            <NumberFlow value={MONTH_SUM + kacpers} locales="pl-PL" format={PLN} />
          </p>
          <label htmlFor="lesson-price" className="mt-6 flex justify-between text-body text-charcoal">
            Cena lekcji Kacpra
            <span className="tabular-nums text-body-sm">{price} zł</span>
          </label>
          <input id="lesson-price" type="range" min={40} max={200} step={5} value={price} onChange={(event) => setPrice(Number(event.target.value))} className="focus-ring mt-1 h-10 w-full cursor-pointer accent-electric-blue" />
        </div>
        <ul className="divide-y divide-ash px-5 sm:px-6">
          {EVERYONE.map((who) => (
            <li key={who} className="flex h-14 items-center gap-3 text-body text-charcoal">
              <Face who={who} size={28} />
              <span className="flex-1">{STUDENTS[who].name}</span>
              <span className="text-body-sm text-steel">{PROFILES[who].lessons} lekcji</span>
              <span className="w-[72px] text-right tabular-nums text-body-sm">
                <NumberFlow value={sumOf(who)} locales="pl-PL" format={PLN} />
              </span>
            </li>
          ))}
          <li className="flex h-14 items-center gap-3 text-body text-charcoal">
            <span className="flex-1">{OTHERS_ROW.name}</span>
            <span className="text-body-sm text-steel">{OTHERS_ROW.lessons} lekcji</span>
            <span className="w-[72px] text-right text-body-sm tabular-nums">{zl(OTHERS_ROW.sum)}</span>
          </li>
        </ul>
      </div>
    </AppPanel>
  );
}

/** The link on Marta's side and what it opens on the student's, one student after another. A picture: no link, form or account behind it. */
function Invite() {
  const [joined, setJoined] = useState(1);
  /** The student's three steps; the third is being there. */
  const [step, setStep] = useState(1);
  const card = useRef<HTMLDivElement>(null);
  const still = useStill();
  const all = joined === EVERYONE.length;
  const waiting = step < 3;
  const who = EVERYONE[step === 3 ? joined - 1 : Math.min(joined, EVERYONE.length - 1)];
  const go = (to: number) => {
    setStep(to);
    if (to === 3) setJoined(joined + 1);
    requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
  };
  const invite = () => {
    if (all) setJoined(1);
    setStep(1);
  };
  const button = "focus-ring mt-auto h-10 w-full cursor-pointer rounded-buttons border border-midnight-ink bg-primary-action-fill text-body font-medium text-white transition-shadow duration-150 hover:ring-4 hover:ring-ash";
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel className="flex flex-col p-5">
        <p className="flex h-11 items-center justify-between rounded-buttons border border-ash bg-canvas-muted px-3 text-body-sm text-charcoal">
          examax.app/z/marta-lis
          <Copy className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
        </p>
        <ul aria-live="polite" className="mt-2 min-h-[208px] divide-y divide-ash">
          {EVERYONE.slice(0, joined + (waiting ? 1 : 0)).map((student, index) => (
            <li key={student} className="animate-view-swap flex h-[52px] items-center gap-3 text-body font-medium text-charcoal">
              <Face who={student} size={30} />
              <span className="flex-1">{STUDENTS[student].name}</span>
              <State mark={index < joined ? "check" : "ring"}>{index < joined ? "Dołączono" : "Zaproszono"}</State>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={invite}
          disabled={waiting}
          className={cn("focus-ring mt-auto h-10 rounded-buttons border text-body font-medium transition-shadow duration-150 enabled:cursor-pointer enabled:hover:ring-4 enabled:hover:ring-ash", waiting ? "border-ash bg-canvas-muted text-steel" : all ? "border-ash bg-white text-charcoal" : "border-midnight-ink bg-primary-action-fill text-white")}
        >
          {all ? "Od początku" : "Zaproś"}
        </button>
      </Panel>
      <Panel className="relative h-[480px] overflow-hidden">
        <div className="absolute -top-16 left-1/2 w-[480px] -translate-x-1/2 [mask-image:linear-gradient(to_bottom,#000_60%,transparent_94%)]">
          <Globe running={!still} joined={joined} />
        </div>
        <Glass blur className="absolute inset-x-4 bottom-4 h-[248px] !bg-white/80 p-5">
          <div ref={card} tabIndex={-1} data-join={step} className="flex h-full flex-col outline-none">
            <p className="flex items-center gap-2 text-body-sm text-steel">
              <Face who={who} size={24} />
              {STUDENTS[who].name}
            </p>
            <div key={`${who}-${step}`} className="animate-view-swap flex flex-1 flex-col">
              {step === 1 ? (
                <>
                  <p className="mt-6 flex items-center gap-3 text-pretty text-body-lg font-medium text-charcoal">
                    <Marta size={40} />
                    Marta Lis zaprasza Cię na{"\u00a0"}lekcje
                  </p>
                  <button type="button" onClick={() => go(2)} className={button}>
                    Przyjmij
                  </button>
                </>
              ) : null}
              {step === 2 ? (
                <>
                  <p className="mt-3 text-pretty text-body-lg font-medium text-charcoal">Marta zobaczy Twoje postępy w{"\u00a0"}Examax</p>
                  <ul className="mt-1 divide-y divide-deep-sapphire/10 text-body text-charcoal">
                    {["Opanowane tematy", "Wyniki treningów"].map((shared) => (
                      <li key={shared} className="flex h-8 items-center gap-2.5">
                        <Check className="size-4 text-electric-blue" strokeWidth={2.25} aria-hidden />
                        {shared}
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => go(3)} className={button}>
                    Dalej
                  </button>
                </>
              ) : null}
              {step === 3 ? (
                <>
                  <p className="mt-6 text-heading-sm font-medium text-charcoal">Gotowe</p>
                  <p className="mt-auto flex items-center gap-3 rounded-buttons border border-ash bg-white px-3.5 py-3">
                    <SubjectMark subject={STUDENTS[who].subject} className="size-7" />
                    <span>
                      <span className="block text-body-sm text-steel">Najbliższa lekcja</span>
                      <span className="block text-body font-medium text-charcoal">{PROFILES[who].next}</span>
                    </span>
                  </p>
                </>
              ) : null}
            </div>
          </div>
        </Glass>
      </Panel>
    </div>
  );
}

function Materials() {
  const [source, setSource] = useState<"all" | "own" | "examax">("all");
  const shown = MATERIALS.filter(({ own }) => source === "all" || own === (source === "own"));
  return (
    <AppPanel title="Materiały">
      <div className="border-b border-ash p-2 sm:px-3">
        <Choice
          label="Źródło materiałów"
          options={[
            { value: "all", name: "Wszystkie" },
            { value: "own", name: "Własne" },
            { value: "examax", name: "Z Examax" },
          ]}
          value={source}
          onChange={setSource}
        />
      </div>
      <ul aria-live="polite" className="min-h-[352px] divide-y divide-ash">
        {shown.map((material) => (
          <MaterialRow key={material.name} {...material} />
        ))}
      </ul>
    </AppPanel>
  );
}

export const INSIDE: Record<CellKey, { sentence: string; points: string[]; Picture: () => React.ReactNode }> = {
  home: {
    sentence: "Najbliższe lekcje, oddane prace i to, co wymaga uwagi.",
    points: ["Lekcje na dziś i ten tydzień", "Prace do sprawdzenia", "Dołączanie jednym kliknięciem"],
    Picture: Home,
  },
  calendar: {
    sentence: "Ustaw lekcję raz, a zmieniaj tylko wybrane daty.",
    points: ["Lekcje powtarzane co tydzień", "Inny dzień tylko raz", "Własny link do spotkania"],
    Picture: Calendar,
  },
  student: {
    sentence: "Lekcje, prace domowe, tablice i postępy jednego ucznia.",
    points: ["Historia wszystkich lekcji", "Mocne i słabe tematy", "Notatki przed lekcją"],
    Picture: Student,
  },
  earnings: {
    sentence: "Szacunek liczony z ceny i odbytych lekcji. Pieniądze nie przechodzą przez Examax.",
    points: ["Suma w miesiącu", "Podział na uczniów", "Rozliczasz się bezpośrednio"],
    Picture: Earnings,
  },
  invite: {
    sentence: "Wysyłasz link, a uczeń od razu widzi to, co dla niego przygotujesz.",
    points: ["Jeden link do Twojej przestrzeni", "Uczeń dołącza swoim kontem Examax", "Widzisz postępy, które już ma"],
    Picture: Invite,
  },
  materials: {
    sentence: "Własne pliki i pytania obok zadań z Examax.",
    points: ["Foldery dla uczniów", "Zadania z arkuszy CKE", "Te same materiały dla kilku osób"],
    Picture: Materials,
  },
};
