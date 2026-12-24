"use client";

import { useEffect, useState } from "react";
import { Mic, Shuffle, Timer } from "lucide-react";
import { CHECKBOX_ON } from "@/components/dashboard/kit";
import { Button } from "@/components/dashboard/ui";
import { Sheet } from "@/components/ui/Sheet";
import { DataErrorLine } from "@/components/dashboard/DashboardSkeleton";
import { dataSource } from "@/lib/dashboard/data/source";
import { useData } from "@/lib/dashboard/data/useData";
import { ORAL_PREP_SECONDS, ORAL_SPEAK_SECONDS, type OralSubject } from "@/lib/dashboard/oral";
import { cn } from "@/lib/cn";

/*
 * Matura ustna as practice (PRODUCT.md: "the oral Matura is covered as
 * preparation material"): a task card drawn at random, the preparation
 * clock, then the speaking clock, then a self-check against the exam's
 * criteria. Text only — the panel never records the student.
 */

type Oral = OralSubject;

// The exam's clocks; a prompt from the backend may carry its own.
const PREP = ORAL_PREP_SECONDS;
const SPEAK = ORAL_SPEAK_SECONDS;

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The drill in the side panel: draw a task, prepare, speak, check yourself. */
export function OralDrill({ subject, open, onClose }: { subject: Oral; open: boolean; onClose: () => void }) {
  const [task, setTask] = useState(0);
  const [run, setRun] = useState<{ stage: "ready" | "prep" | "speak" | "check"; left: number }>({ stage: "ready", left: PREP });
  const { stage, left } = run;
  const [checked, setChecked] = useState<string[]>([]);
  // The task cards come from the data source (`getOralPrompts`).
  const prompts = useData(() => dataSource.getOralPrompts(subject), [subject], "oral-prompts");
  const cards = prompts.data ?? [];
  const criteria = cards[task]?.criteria ?? [];

  // The clock ticks; a clock that runs out moves the drill on, as the exam's would.
  useEffect(() => {
    if (stage !== "prep" && stage !== "speak") return;
    const timer = window.setInterval(() => setRun((current) => (current.left > 1 ? { ...current, left: current.left - 1 } : current.stage === "prep" ? { stage: "speak", left: SPEAK } : { stage: "check", left: 0 })), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const draw = () => {
    if (cards.length > 1) setTask((current) => (current + 1 + Math.floor(Math.random() * (cards.length - 1))) % cards.length);
    setRun({ stage: "ready", left: PREP });
    setChecked([]);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Matura ustna" bar>
      <div className="flex flex-col gap-5 p-5">
        <section className="rounded-xl border border-ash bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-charcoal">Twoje zadanie</span>
            <button type="button" onClick={draw} className="flex items-center gap-1.5 rounded-md text-sm text-steel outline-none hover:text-charcoal focus-visible:ring-2 focus-visible:ring-electric-blue/50">
              <Shuffle className="size-3.5" strokeWidth={1.75} aria-hidden />
              Inne zadanie
            </button>
          </div>
          {prompts.status === "ready" ? (
            <p className="mt-3 text-pretty text-[15px] leading-7 text-charcoal">{cards[task]?.text}</p>
          ) : prompts.status === "loading" ? (
            <span aria-busy="true" aria-label="Wczytywanie zadania" className="mt-3 flex flex-col gap-2">
              <span className="h-5 w-full rounded-md bg-black/[0.05] motion-safe:animate-pulse [animation-duration:1.2s] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]" />
              <span className="h-5 w-2/3 rounded-md bg-black/[0.05] motion-safe:animate-pulse [animation-duration:1.2s] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]" />
            </span>
          ) : (
            <DataErrorLine className="mt-3" onRetry={prompts.retry} />
          )}
        </section>

        {stage === "check" ? (
          <section>
            <h3 className="text-sm font-semibold text-charcoal">Sprawdź się</h3>
            <p className="mt-1 text-sm text-steel">Zaznacz, co udało się w Twojej wypowiedzi.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {criteria.map((criterion) => {
                const on = checked.includes(criterion);
                return (
                  <li key={criterion}>
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => setChecked(on ? checked.filter((entry) => entry !== criterion) : [...checked, criterion])} className="flex w-full items-center gap-3 rounded-lg border border-ash bg-white px-3 py-2.5 text-left text-sm text-charcoal outline-none transition-colors hover:bg-black/[0.02] focus-visible:ring-2 focus-visible:ring-electric-blue/50">
                      <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border text-[10px]", on ? CHECKBOX_ON : "border-smoke bg-white")}>{on ? "✓" : null}</span>
                      {criterion}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-sm text-steel">
              {checked.length} z {criteria.length} kryteriów
            </p>
            <Button variant="secondary" className="mt-4 w-full" onClick={draw}>
              Kolejne zadanie
            </Button>
          </section>
        ) : (
          <section className="flex flex-col items-center rounded-xl border border-ash bg-canvas-muted px-4 py-8 text-center">
            <span className="flex items-center gap-2 text-sm text-steel">
              {stage === "speak" ? <Mic className="size-4" strokeWidth={1.75} aria-hidden /> : <Timer className="size-4" strokeWidth={1.75} aria-hidden />}
              {stage === "speak" ? "Wypowiedź" : "Przygotowanie"}
            </span>
            <p role="timer" className="mt-2 font-satoshi text-5xl font-medium tabular-nums text-charcoal">
              {clock(stage === "ready" ? PREP : left)}
            </p>
            <p className="mt-2 max-w-xs text-sm text-steel">{stage === "speak" ? "Mów na głos, jak przed zespołem. Panel niczego nie nagrywa." : "Zrób plan wypowiedzi: teza, dwa argumenty, kontekst."}</p>
            <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
              {stage === "ready" ? (
                <Button onClick={() => setRun({ stage: "prep", left: PREP })}>Zacznij przygotowanie</Button>
              ) : stage === "prep" ? (
                <Button onClick={() => setRun({ stage: "speak", left: SPEAK })}>
                  Zaczynam mówić
                </Button>
              ) : (
                <Button onClick={() => setRun({ stage: "check", left: 0 })}>Koniec wypowiedzi</Button>
              )}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
