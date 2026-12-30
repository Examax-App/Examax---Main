"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BellRing, CalendarClock, CalendarSearch, ChartColumn } from "lucide-react";
import { Face as Bot } from "@/components/agents/Face";
import { Bubble, Field, glue } from "@/components/agents/parts";
import { Band } from "@/components/enterprise/pieces";
import { ERRANDS, type ErrandKey, HANDED, REMINDER, WEEKS } from "@/components/tutors/assistant";
import { BLOCK_GAP, LessonBlock, place, Trace, WeekGrid } from "@/components/tutors/Calendar";
import { FIRM, QUIET, Settled } from "@/components/tutors/chat-parts";
import { HELD, type Lesson, MONTH_SUM, STUDENTS, zl } from "@/components/tutors/data";
import { Frost, Glass } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face, PauseButton, useOnScreen, useStill, useTurn } from "@/components/tutors/kit";
import { State } from "@/components/tutors/marks";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

const ICONS: Record<ErrandKey, IconComponent> = { move: CalendarClock, find: CalendarSearch, remind: BellRing, month: ChartColumn };
/** The sentence is typed, sent, thought about, answered; then it waits for the button. By itself it presses it, and goes on to the next tab. */
const [SENT, WORKING, REPLY, READY, PRESSED, DONE] = [1, 2, 3, 4, 5, 6];
const WAITS = [900, 450, 900, 500, 4_000, 280, 3_200];
const THURSDAY = 31;
const HOUR = 55;
const EASE = "duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
const ARRIVE = `transition-[opacity,transform] ${EASE}`;
const shown = (on: boolean) => cn(ARRIVE, on ? "opacity-100" : "invisible translate-y-1.5 opacity-0");

/** The second AI section: one sentence on the left, what it changes on the right, as "Wystarczy jedna wiadomość" on /agents. */
export function ErrandSection() {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const turn = useTurn(box);
  const seen = useOnScreen(box);
  const still = useStill();
  const [active, setActive] = useState(0);
  const [at, setAt] = useState(0);
  const [refused, setRefused] = useState(false);
  /** The reminder's own "Zatwierdź". */
  const [approved, setApproved] = useState(false);
  /** It plays by itself until the visitor takes over. */
  const [auto, setAuto] = useState(true);
  const [paused, setPaused] = useState(false);
  const errand = ERRANDS[active];
  const step = still ? Math.max(at, READY) : at;
  const done = step === DONE;

  const open = (index: number) => {
    setActive(index);
    setAt(0);
    setRefused(false);
    setApproved(false);
  };
  const running = auto ? turn && !paused : at < READY;
  useEffect(() => {
    if (still || !running) return;
    const wait = window.setTimeout(() => {
      if (at === DONE || (at === READY && !ERRANDS[active].accept)) {
        setActive((active + 1) % ERRANDS.length);
        setAt(0);
      } else setAt(at + 1);
    }, WAITS[at]);
    return () => window.clearTimeout(wait);
  }, [still, running, at, active]);

  const settle = (to: number, no = false) => {
    setAuto(false);
    setAt(to);
    setRefused(no);
    setApproved(false);
    requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
  };
  const onKey = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: ERRANDS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + ERRANDS.length) % ERRANDS.length;
    setAuto(false);
    open(next);
    tabs.current[next]?.focus();
  };

  return (
    <Band labelledBy="errands-heading">
      <Heading id="errands-heading" lines={["Pomoc AI", "w organizacji"]}>
        Opisujesz, co trzeba zrobić. AI przygotuje propozycję do zatwierdzenia.
      </Heading>
      <div ref={box} data-errands={errand.key} data-step={step} onPointerDown={() => setAuto(false)} className="relative border-t border-ash px-3 pb-5 pt-12 sm:px-8 sm:pb-14 sm:pt-10">
        <Frost from="corners" />
        <div role="tablist" aria-label="W czym pomaga AI" onKeyDown={onKey} className="relative mx-auto flex max-w-[520px] justify-between gap-1">
          {ERRANDS.map(({ key, tab }, index) => {
            const on = index === active;
            const Icon = ICONS[key];
            return (
              <button
                key={key}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${index}`}
                aria-selected={on}
                aria-controls={`${id}-panel`}
                tabIndex={on ? 0 : -1}
                onClick={() => {
                  setAuto(false);
                  open(index);
                }}
                className="focus-ring group flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-3 rounded-lg"
              >
                <span className={cn("grid size-[46px] place-items-center rounded-full border bg-white transition-[border-color,box-shadow,color] duration-150", on ? "border-charcoal text-charcoal ring-1 ring-charcoal" : "border-smoke text-fog group-hover:border-silver group-hover:text-charcoal")}>
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className={cn("max-w-[72px] text-balance text-center text-xs font-medium leading-4 transition-colors sm:max-w-none sm:text-body-sm", on ? "text-charcoal" : "text-steel group-hover:text-charcoal")}>{tab}</span>
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="relative mt-9 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_36px_64px_36px_minmax(0,1.12fr)]">
          <Pane title="Twoja wiadomość">
            <div className="flex h-[352px] flex-col p-4 lg:h-[386px]">
              <Bubble key={`q-${errand.key}`} className={shown(step >= SENT)}>
                {glue(errand.says)}
              </Bubble>
              <div key={`a-${errand.key}`} className={cn("mt-4", shown(step >= REPLY))}>
                <div className="rounded-cards border border-white bg-white/75 p-4 shadow-subtle">
                  <p className="text-pretty text-body leading-6 text-charcoal">{glue(errand.reply)}</p>
                  {errand.accept ? (
                    <div ref={card} tabIndex={-1} className="mt-3 outline-none">
                      {done || refused ? (
                        <Settled good={done} onUndo={() => settle(READY)}>
                          {done ? errand.accept[1] : "Nic się nie zmieniło"}
                        </Settled>
                      ) : (
                        <div inert={step < READY} className="flex justify-end gap-2">
                          <button type="button" onClick={() => settle(READY, true)} className={QUIET}>
                            Nie teraz
                          </button>
                          <button type="button" onClick={() => settle(DONE)} className={cn(FIRM, step === PRESSED && "scale-90")}>
                            {errand.accept[0]}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="mt-auto">
                <Field typing={step < SENT ? errand.says : undefined} />
              </div>
            </div>
          </Pane>

          <Wire flowing={step === SENT || step === WORKING} />
          <div className="mx-auto grid size-16 place-items-center self-center rounded-2xl border border-white bg-white/80 shadow-md">
            <Bot size={38} working={!still && (step === SENT || step === WORKING)} still={still || !seen} />
          </div>
          <Wire flowing={step === PRESSED} />

          <Pane title={errand.key === "remind" ? "Prace domowe" : errand.key === "month" ? "Grudzień" : "Kalendarz"}>
            <div className="h-[386px]">
              {errand.key === "move" ? <Moved done={done} /> : null}
              {errand.key === "find" ? <Found free={step >= REPLY} done={done} /> : null}
              {errand.key === "remind" ? <Handed done={done} approved={approved} onApprove={setApproved} /> : null}
              {errand.key === "month" ? <Month on={step >= REPLY} /> : null}
            </div>
          </Pane>
        </div>
        {auto ? <PauseButton paused={paused} onToggle={() => setPaused(!paused)} className="absolute right-1 top-1" /> : null}
      </div>
    </Band>
  );
}

function Pane({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Glass className="flex min-w-0 flex-col overflow-hidden">
      <p className="flex h-11 shrink-0 items-center border-b border-deep-sapphire/10 px-4 text-body font-medium text-charcoal">{title}</p>
      {children}
    </Glass>
  );
}

/** The dashed line between a window and the assistant, with a light on it while something is on its way. */
function Wire({ flowing }: { flowing: boolean }) {
  return (
    <span aria-hidden className="relative mx-auto block h-6 w-0 border-l border-dashed border-[#93c5fd] lg:h-0 lg:w-full lg:self-center lg:border-l-0 lg:border-t">
      {flowing ? <span className="ask-flow absolute -left-[3px] top-0 size-[5px] rounded-full bg-electric-blue lg:-top-[3px] lg:left-0" /> : null}
    </span>
  );
}

/* ── What changes ────────────────────────────────────────────────────────── */

/** This week; a phone has room for the three days that matter. */
function Week(props: Omit<React.ComponentProps<typeof WeekGrid>, "days" | "hour" | "glass" | "narrow">) {
  return (
    <div aria-hidden className="select-none">
      <WeekGrid {...props} glass narrow hour={HOUR} days={[28, 29, 30, THURSDAY, 32]} className="hidden sm:block" />
      <WeekGrid {...props} glass narrow hour={HOUR} days={[29, 30, THURSDAY]} className="sm:hidden" />
    </div>
  );
}

/** Kacper's lesson goes one column on and one hour down; where it was stays drawn. */
function Moved({ done }: { done: boolean }) {
  return (
    <>
      <p className="sr-only">{done ? "Lekcja Kacpra: czwartek, 16:00." : "Lekcja Kacpra: środa, 15:00."}</p>
      <Week moving="kacper">
        {(lesson) =>
          lesson.day === 30 ? (
            <>
              <span className={cn("absolute inset-x-[3px] transition-opacity", EASE, done ? "opacity-100" : "opacity-0")} style={place(lesson, HOUR)}>
                <Trace />
              </span>
              <span data-moved={done} className={cn("absolute inset-x-[3px] z-[2] transition-transform", EASE)} style={{ ...place(lesson, HOUR), transform: done ? `translate(calc(100% + ${BLOCK_GAP + 1}px), ${HOUR}px)` : undefined }}>
                <LessonBlock lesson={done ? { ...lesson, time: "16:00" } : lesson} narrow lifted={done} />
              </span>
            </>
          ) : (
            <span className="absolute inset-x-[3px]" style={place(lesson, HOUR)}>
              <LessonBlock lesson={lesson} narrow />
            </span>
          )
        }
      </Week>
    </>
  );
}

const SECOND: Lesson = { day: THURSDAY, who: "maja", time: "17:30", topic: "Pan Tadeusz" };
/** Thursday's free hours, and Maja's second lesson in the last of them. */
function Found({ free, done }: { free: boolean; done: boolean }) {
  return (
    <>
      <p className="sr-only">{done ? "Druga lekcja Mai: czwartek, 17:30, co tydzień." : "Wolne: czwartek, 17:30."}</p>
      <Week
        moving={null}
        extra={(day) =>
          day === THURSDAY ? (
            <>
              {["16:00", "17:30", "19:00"].map((time) => (
                <span key={time} className={cn("absolute inset-x-[3px] rounded-md bg-electric-blue/10 transition-opacity", EASE, free ? "opacity-100" : "opacity-0")} style={place({ ...SECOND, time }, HOUR)} />
              ))}
              <span data-found={done} className={cn("absolute inset-x-[3px] z-[2]", ARRIVE, done ? "opacity-100" : "-translate-y-3 opacity-0")} style={place(SECOND, HOUR)}>
                <LessonBlock lesson={SECOND} narrow lifted />
              </span>
            </>
          ) : null
        }
      />
    </>
  );
}

function Handed({ done, approved, onApprove }: { done: boolean; approved: boolean; onApprove: (to: boolean) => void }) {
  return (
    <div className="px-4">
      <ul className="divide-y divide-deep-sapphire/10">
        {HANDED.map(({ who, work, when }) => (
          <li key={who} className="flex h-[52px] items-center gap-3">
            <Face who={who} size={28} />
            <span className="min-w-0 flex-1 truncate text-body text-charcoal">
              {STUDENTS[who].name}
              <span className="ml-2 text-body-sm text-steel max-sm:hidden">{work}</span>
            </span>
            <State mark={when ? "check" : "ring"} className="bg-white">
              {when ? `Oddane ${when}` : "Po terminie"}
            </State>
          </li>
        ))}
      </ul>
      <div inert={!done} data-reminder={done} className={cn("mt-2 rounded-cards border border-white bg-white/75 p-3.5 shadow-subtle", shown(done))}>
        <p className="text-pretty text-body-sm leading-5 text-charcoal">{glue(REMINDER)}</p>
        <div className="mt-2">
          {approved ? (
            <Settled onUndo={() => onApprove(false)}>Gotowe do wysłania</Settled>
          ) : (
            <div className="flex justify-end">
              <button type="button" onClick={() => onApprove(true)} className={FIRM}>
                Zatwierdź
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Month({ on }: { on: boolean }) {
  const most = Math.max(...WEEKS.map(({ lessons }) => lessons));
  const figures = [
    [HELD.length, "lekcji"],
    [new Set(HELD.map(({ who }) => who)).size, "uczniów"],
    [zl(MONTH_SUM), "szacunek"],
  ];
  return (
    <div className="flex h-full flex-col p-5">
      <dl className={cn("grid grid-cols-3 gap-3", shown(on))}>
        {figures.map(([figure, name]) => (
          <div key={name} className="flex flex-col-reverse">
            <dt className="text-body-sm text-steel">{name}</dt>
            <dd className="whitespace-nowrap text-heading-sm font-medium tabular-nums text-charcoal sm:text-heading">{figure}</dd>
          </div>
        ))}
      </dl>
      <p className={cn("mt-5 text-body-sm text-steel", shown(on))}>Lekcje w tygodniu</p>
      <ul className="mt-2 grid min-h-0 flex-1 grid-cols-5 gap-3">
        {WEEKS.map(({ name, lessons }, index) => (
          <li key={name} className="flex min-h-0 flex-col justify-end text-center">
            <span className={cn("mb-1.5 text-body-sm font-medium tabular-nums text-charcoal", shown(on))}>{lessons}</span>
            <span aria-hidden className={cn("origin-bottom rounded-t-md bg-electric-blue transition-transform", EASE, on ? "scale-y-100" : "scale-y-0")} style={{ height: `${(lessons / most) * 72}%`, transitionDelay: on ? `${index * 70}ms` : undefined }} />
            <span className="border-t border-deep-sapphire/15 pt-2 text-xs tabular-nums text-steel">
              <span className="sr-only">grudzień, dni </span>
              {name}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
