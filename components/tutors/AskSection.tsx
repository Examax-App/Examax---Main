"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Face as Bot } from "@/components/agents/Face";
import { Bubble, Field, glue } from "@/components/agents/parts";
import { Band } from "@/components/enterprise/pieces";
import { AppWindow } from "@/components/tutors/AppWindow";
import { ANSWERS, HOMEWORK, KNOWS, QUESTIONS, WHO, WORK_ON } from "@/components/tutors/assistant";
import { FIRM, QUIET, Settled, WRITES, Written } from "@/components/tutors/chat-parts";
import { PROFILES, STUDENTS } from "@/components/tutors/data";
import { Frost, Glass } from "@/components/tutors/Frost";
import { Heading } from "@/components/tutors/Heading";
import { Face, Marta, useOnScreen, useStill, useTurn } from "@/components/tutors/kit";
import { SubjectLine, TopicTag } from "@/components/tutors/marks";
import { type PlanKey, PLANS } from "@/components/tutors/student-plans";
import { cn } from "@/lib/cn";

/** The question is typed, sent, thought about, answered; then its card. The demonstration also presses "Dodaj". */
const [TYPED, SENT, WORKING, WRITING, CARD, PRESSED] = [0, 1, 2, 3, 4, 5];
const WAITS = [1_000, 350, 600, WRITES + 100, 1_300, 280];
const SPRING = { type: "spring", stiffness: 260, damping: 26 } as const;
const BEFORE = 1;

type Done = "yes" | "no";

/** The first AI section: one large window, a student on the left, the conversation, and their plan on the right. */
export function AskSection() {
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const turn = useTurn(box);
  const seen = useOnScreen(box);
  const still = useStill();
  const [who, setWho] = useState<PlanKey>("maja");
  const [ask, setAsk] = useState(WORK_ON);
  const [at, setAt] = useState(TYPED);
  const [demo, setDemo] = useState(true);
  /** Counts the questions, so the same one asked again is written again. */
  const [asked, setAsked] = useState(0);
  const [done, setDone] = useState<Record<string, Done | undefined>>({});
  const [cut, setCut] = useState<Record<string, number[]>>({});
  const [editing, setEditing] = useState(false);

  const key = `${who}-${ask}`;
  const step = still ? CARD : at;
  const answers = ANSWERS[who];
  const settled = done[key];
  const reviewed = done[`${who}-${WORK_ON}`] === "yes";
  const removed = cut[who] ?? [];

  const begun = turn || at > TYPED;
  useEffect(() => {
    if (still || !begun || at > PRESSED || (at >= CARD && !demo)) return;
    const wait = window.setTimeout(() => {
      if (at === PRESSED) {
        setDone((all) => ({ ...all, [`maja-${WORK_ON}`]: "yes" }));
        setDemo(false);
        setAt(CARD);
      } else setAt(at + 1);
    }, WAITS[at]);
    return () => window.clearTimeout(wait);
  }, [begun, still, at, demo]);

  const put = (student: PlanKey, question: number) => {
    setDemo(false);
    setEditing(false);
    setWho(student);
    setAsk(question);
    setAsked(asked + 1);
    setAt(SENT);
  };
  /* The pressed button is gone: the keyboard goes on from what took its place. */
  const settle = (to: Done | undefined) => {
    setDemo(false);
    setEditing(false);
    setAt(CARD);
    setDone((all) => ({ ...all, [key]: to }));
    requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
  };

  return (
    <Band id="ai" labelledBy="ask-heading">
      <Heading id="ask-heading" lines={["Zapytaj, co dalej z uczniem"]}>
        AI zna jego lekcje, prace i plan.
      </Heading>
      <div className="relative border-t border-ash px-3 py-5 sm:px-8 sm:py-14">
        <Frost from="corners" />
        <div ref={box} data-ask data-step={step} onPointerDown={() => setDemo(false)} className="relative">
          <AppWindow
            active="Uczniowie"
            person={<Marta size={28} />}
            title={
              <>
                <Face who={who} size={24} />
                {STUDENTS[who].name}
              </>
            }
            right={<SubjectLine who={who} />}
          >
            <div className="grid lg:h-[616px] xl:h-[560px] lg:grid-cols-[124px_minmax(0,1fr)_252px]">
              <div role="group" aria-label="Uczeń" className="flex gap-1 border-b border-ash p-2 lg:flex-col lg:border-b-0 lg:border-r">
                {WHO.map((student) => (
                  <button
                    key={student}
                    type="button"
                    aria-pressed={who === student}
                    onClick={() => put(student, ask)}
                    className={cn("focus-ring flex h-10 cursor-pointer items-center gap-2 rounded-buttons px-2 text-body transition-colors duration-150 max-lg:flex-1 max-lg:justify-center", who === student ? "bg-paper-mist font-medium text-charcoal" : "text-steel hover:text-charcoal")}
                  >
                    <Face who={student} size={24} />
                    {STUDENTS[student].name}
                  </button>
                ))}
              </div>

              <div className="relative flex min-w-0 flex-col">
                <Frost from="below" />
                <div className="relative h-[372px] px-4 pt-5 sm:h-[340px] sm:px-5 lg:h-auto lg:flex-1">
                  {step >= SENT ? <Bubble key={`q${asked}`} className="motion-safe:animate-rise [--offset:6px]">{QUESTIONS[ask]}</Bubble> : null}
                  {step >= WORKING ? (
                    <div className="mt-4 flex gap-3">
                      <Bot size={28} working={step < CARD && !still} still={still || !seen} />
                      <div className="min-w-0 flex-1 pt-1">
                        {step >= WRITING ? <Written key={`a${asked}`} text={answers.says[ask]} still={still} className="text-pretty text-body leading-6 text-charcoal" /> : null}
                        {step >= CARD ? (
                          <Glass key={`c${asked}`} className="mt-3 p-4 motion-safe:animate-rise [--offset:8px]">
                            <div ref={card} tabIndex={-1} data-ask-card className="outline-none">
                              {ask === KNOWS ? (
                                <ul className="divide-y divide-deep-sapphire/10 text-body text-charcoal">
                                  {answers.knows.map((topic) => (
                                    <li key={topic} className="flex min-h-11 items-center justify-between gap-3 first:-mt-2 last:-mb-2">
                                      {topic}
                                      <TopicTag state="Opanowany" />
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                              {ask === WORK_ON ? (
                                <>
                                  <p className="text-body font-medium text-charcoal">Dodać powtórkę do planu?</p>
                                  <div className="mt-3">
                                    {settled ? (
                                      <Settled good={settled === "yes"} onUndo={() => settle(undefined)}>
                                        {settled === "yes" ? "Dodano do planu" : "Plan bez zmian"}
                                      </Settled>
                                    ) : (
                                      <div className="flex justify-end gap-2">
                                        <button type="button" onClick={() => settle("no")} className={QUIET}>
                                          Nie teraz
                                        </button>
                                        <button type="button" onClick={() => settle("yes")} className={cn(FIRM, at === PRESSED && "scale-90")}>
                                          Dodaj
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : null}
                              {ask === HOMEWORK ? (
                                <>
                                  <p className="flex justify-between gap-3 text-body font-medium text-charcoal">
                                    <span aria-live="polite">{answers.draft.count(answers.draft.rows.length - removed.length)}</span>
                                    <span className="text-body-sm font-normal text-steel">{answers.due}</span>
                                  </p>
                                  <ul className="mt-1.5 text-body-sm text-charcoal">
                                    {answers.draft.rows.map((row, index) => {
                                      const out = removed.includes(index);
                                      const last = !out && removed.length === answers.draft.rows.length - 1;
                                      return (
                                        <li key={row} className={cn("flex h-8 items-center gap-2.5", out && !editing && "hidden")}>
                                          {editing ? (
                                            <button
                                              type="button"
                                              aria-label={out ? `Przywróć: ${row}` : `Usuń: ${row}`}
                                              disabled={last}
                                              onClick={() => setCut({ ...cut, [who]: out ? removed.filter((entry) => entry !== index) : [...removed, index] })}
                                              className="focus-ring -mx-2 -my-1 grid size-8 place-items-center rounded-buttons text-steel transition-colors enabled:cursor-pointer enabled:hover:text-charcoal disabled:text-silver"
                                            >
                                              {out ? <Plus className="size-4" strokeWidth={2} aria-hidden /> : <Minus className="size-4" strokeWidth={2} aria-hidden />}
                                            </button>
                                          ) : (
                                            <Check className="size-4 shrink-0 text-electric-blue" strokeWidth={2.25} aria-hidden />
                                          )}
                                          <span className={cn("truncate", out && "text-steel line-through")}>{row}</span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                  <div className="mt-2.5">
                                    {settled === "yes" ? (
                                      <Settled onUndo={() => settle(undefined)}>Gotowe do wysłania</Settled>
                                    ) : (
                                      <div className="flex justify-end gap-2">
                                        <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)} className={cn(QUIET, editing && "bg-paper-mist")}>
                                          Zmień
                                        </button>
                                        <button type="button" onClick={() => settle("yes")} className={FIRM}>
                                          Zatwierdź
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </>
                              ) : null}
                            </div>
                          </Glass>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="relative p-3 sm:p-4">
                  <div role="group" aria-label="Zapytaj o ucznia" className="mb-2.5 flex flex-wrap gap-1.5">
                    {QUESTIONS.map((question, index) => (
                      <button
                        key={question}
                        type="button"
                        aria-pressed={step >= SENT && ask === index}
                        onClick={() => put(who, index)}
                        className={cn("focus-ring h-10 cursor-pointer whitespace-nowrap rounded-full border bg-white px-3 text-body-sm transition-colors duration-150 lg:h-8", step >= SENT && ask === index ? "border-charcoal text-charcoal" : "border-ash text-slate hover:border-silver hover:text-charcoal")}
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                  <Field typing={step === TYPED ? QUESTIONS[ask] : undefined} />
                </div>
              </div>

              <div data-ask-plan className="border-t border-ash px-4 pb-2 pt-4 lg:border-l lg:border-t-0">
                <p className="text-body font-medium text-charcoal">Plan</p>
                <p className="mt-0.5 text-body-sm text-steel">Następna lekcja: {PROFILES[who].next}</p>
                <ul key={who} className="mt-3 border-t border-ash max-lg:min-h-[317px]">
                  <Topics who={who} review={reviewed ? answers.review : null} />
                </ul>
              </div>
            </div>
          </AppWindow>
        </div>
      </div>
    </Band>
  );
}

/** The plan from the topic before the current one on, with the review after it once that is agreed to. */
function Topics({ who, review }: { who: PlanKey; review: string | null }) {
  const topics = PLANS[who];
  const current = topics.findIndex(({ lessons }) => lessons.includes(false));
  const from = Math.max(0, Math.min(current - BEFORE, topics.length - 6));
  return topics.slice(from, from + 6).map(({ id, name, lessons }, index) => {
    const held = lessons.filter(Boolean).length;
    return (
      <li key={id}>
        <p className="flex h-11 items-center justify-between gap-3 border-b border-ash text-body text-charcoal">
          <span className={cn("truncate", from + index === current && "font-medium")}>{name}</span>
          <span className="shrink-0 text-xs tabular-nums text-steel">
            {held} z {lessons.length}
          </span>
        </p>
        <AnimatePresence initial={false}>
          {review && from + index === current ? (
            <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 44, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden">
              <span data-review className="flex h-11 items-center gap-2 border-b border-ash bg-[#f3f8ff] px-2 text-body font-medium text-electric-blue">
                <Plus className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
                <span className="truncate">{glue(review)}</span>
              </span>
            </motion.p>
          ) : null}
        </AnimatePresence>
      </li>
    );
  });
}
