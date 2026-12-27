"use client";

import { useRef, useState } from "react";
import { Face } from "@/components/agents/Face";
import { glue } from "@/components/agents/parts";
import { cn } from "@/lib/cn";

const ANSWERS = [
  { said: "60%", reply: "Tak. Za kocura Janek płaci 0,6x. Teraz tak samo policz cenę kotki." },
  { said: "40%", reply: "40% to sama zniżka. Odejmij ją od całej ceny, czyli od 100%." },
];

const MINE = "ml-auto w-fit max-w-[80%] rounded-2xl bg-charcoal px-3.5 py-2 text-body leading-5 text-white";

/** The help under a task: stuck, the next step, and what comes after either answer. Both ends are laid out all the time, so nothing moves. */
export function TaskTutor() {
  const [said, setSaid] = useState<number | null>(null);
  const reply = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const answer = (index: number | null) => {
    setSaid(index);
    requestAnimationFrame(() => (index === null ? first.current : reply.current)?.focus({ preventScroll: true }));
  };
  return (
    <div className="space-y-3">
      <p className={MINE}>Nie wiem, jak zacząć.</p>
      <div className="flex items-start gap-3">
        <Face size={28} />
        <p className="min-w-0 pt-0.5 text-pretty text-body leading-6 text-charcoal">{glue("Zacznij od kocura. Skoro cena spadła o 40%, to ile procent ceny zostało?")}</p>
      </div>
      <div className="grid">
        <div role="group" aria-label="Twoja odpowiedź" className={cn("flex justify-end gap-2 self-start [grid-area:1/1]", said === null ? null : "invisible")}>
          {ANSWERS.map((option, index) => (
            <button key={option.said} ref={index ? undefined : first} type="button" onClick={() => answer(index)} className="focus-ring h-9 cursor-pointer rounded-full border border-smoke bg-white px-4 text-body font-medium tabular-nums text-charcoal transition-colors hover:border-charcoal">
              {option.said}
            </button>
          ))}
        </div>
        {ANSWERS.map((option, index) => {
          const on = said === index;
          return (
            <div key={option.said} ref={on ? reply : undefined} tabIndex={-1} className={cn("space-y-3 outline-none [grid-area:1/1]", on ? "motion-safe:animate-rise [--offset:6px]" : "invisible")}>
              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={() => answer(null)} className="focus-ring h-9 cursor-pointer rounded text-[13px] font-medium text-steel underline decoration-dotted underline-offset-2 hover:text-charcoal">
                  Odpowiedz inaczej
                </button>
                <p className={MINE}>{option.said}</p>
              </div>
              <div className="flex items-start gap-3">
                <Face size={28} />
                <p className="min-w-0 pt-0.5 text-pretty text-body leading-6 text-charcoal">{glue(option.reply)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
