"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { glue } from "@/components/agents/parts";
import { useFrames } from "@/components/tutors/kit";
import { cn } from "@/lib/cn";

/* What the AI sections of /tutors share: an answer that writes itself, and the buttons under a proposal. */

export const WRITES = 1_500;
/** The text comes in letter by letter. The rest is there from the start, unseen, so nothing moves; a screen reader gets it whole. */
export function Written({ text, still, className }: { text: string; still: boolean; className?: string }) {
  const [passed, setPassed] = useState(0);
  const done = still || passed >= WRITES;
  useFrames(!done, (ms) => setPassed((before) => before + ms));
  const whole = glue(text);
  const at = done ? whole.length : Math.floor((passed / WRITES) * whole.length);
  return (
    <p className={className}>
      <span className="sr-only">{whole}</span>
      <span aria-hidden>
        {whole.slice(0, at)}
        <span className="opacity-0">{whole.slice(at)}</span>
      </span>
    </p>
  );
}

const BUTTON = "focus-ring h-10 cursor-pointer whitespace-nowrap rounded-buttons border px-3.5 text-body-sm font-medium transition-[background-color,transform] duration-150 lg:h-9";
export const QUIET = `${BUTTON} border-ash bg-white text-charcoal hover:bg-paper-mist`;
export const FIRM = `${BUTTON} border-midnight-ink bg-primary-action-fill text-white hover:bg-graphite`;

/** What was done, in the place of the buttons that did it, and the way back. */
export function Settled({ children, onUndo, undo = "Cofnij", good = true }: { children: string; onUndo: () => void; undo?: string; good?: boolean }) {
  return (
    <div className="flex h-10 items-center justify-between gap-3 lg:h-9">
      <span className={cn("flex items-center gap-2 text-body-sm font-medium", good ? "text-charcoal" : "text-steel")}>
        {good ? <Check className="size-4 text-electric-blue" strokeWidth={2.25} aria-hidden /> : null}
        {children}
      </span>
      <button type="button" onClick={onUndo} className={cn(QUIET, "border-transparent bg-transparent hover:bg-white/70")}>
        {undo}
      </button>
    </div>
  );
}
