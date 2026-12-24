"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Flag } from "lucide-react";
import { Popover } from "@/components/dashboard/Floating";
import { Button } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * "Zgłoś": the flag a student uses to say something is wrong — under a tutor's
 * answer (components/dashboard/ai/Thread.tsx) and on a task's tools line
 * (TaskReport, components/dashboard/practice/TaskReport.tsx). One popover,
 * the same rows, "Coś innego" for a few words, and a thank-you that fades.
 */

/** A menu row, shared with the thread's own menus. */
export const ROW = "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-ash/50 focus-visible:bg-ash/50 disabled:pointer-events-none";

const ANSWER_REASONS = ["Błąd w odpowiedzi", "Niezrozumiałe wyjaśnienie", "Nie na temat", "Coś innego"];

export const FEEDBACK_CONTROL = "grid size-6 place-items-center rounded-md text-fog outline-none transition-[color,background-color,transform] duration-150 hover:bg-paper-mist hover:text-charcoal active:scale-90 focus-visible:ring-2 focus-visible:ring-black/50 motion-reduce:active:scale-100";

/** How a used control folds away. */
export function useFold() {
  const reduce = useReducedMotion();
  return reduce ? { opacity: 0 } : { opacity: 0, scale: 0.85, filter: "blur(2px)" };
}

/** The short thank-you that takes a used control's place, then fades (its parent clears it). */
export function Thanks({ children, className }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.span key="thanks" role="status" initial={reduce ? { opacity: 0 } : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, delay: 0.08 }} className={cn("flex select-none items-center gap-1 px-1 text-xs text-steel", className)}>
      <Check className="size-3.5 text-vivid-green" strokeWidth={2.25} aria-hidden />
      {children}
    </motion.span>
  );
}


/** A thank-you that clears itself after a moment. */
export function useThanks() {
  const [thanks, setThanks] = useState<string | null>(null);
  useEffect(() => {
    if (!thanks) return;
    const timer = window.setTimeout(() => setThanks(null), 2200);
    return () => window.clearTimeout(timer);
  }, [thanks]);
  return [thanks, setThanks] as const;
}

/**
 * "Zgłoś odpowiedź": the flag under a tutor's answer, one click on why, or
 * "Coś innego" for a few words of the student's own. Shared by the thread's
 * feedback row and a practice's tutor lines; the caller sends the report. A
 * failed one leaves the menu open with the line and the words.
 */
export function ReportFlag({
  id,
  onReport,
  label = "Zgłoś odpowiedź",
  reasons = ANSWER_REASONS,
  trigger,
}: {
  id: string;
  /** Sends it: null once accepted, otherwise the line to show. */
  onReport: (reason: string) => Promise<string | null>;
  /** The control's and the menu's accessible name. */
  label?: string;
  /** The menu's rows; "Coś innego" opens the short field. */
  reasons?: readonly string[];
  /** The control, when it is not the tutor's bare flag (a task's "Zgłoś" on its tools line). */
  trigger?: (props: Record<string, unknown>, open: boolean) => React.ReactNode;
}) {
  const [reporting, setReporting] = useState(false);
  // "Coś innego" swaps the reasons for a short field: the student says what is wrong in their own words.
  const [describing, setDescribing] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const report = async (reason: string) => {
    if (sending) return;
    setSending(true);
    setError(null);
    const failed = await onReport(reason);
    setSending(false);
    if (failed) return setError(failed);
    setReporting(false);
    setDescribing(false);
    setNote("");
  };
  const problem = error ? (
    <p role="alert" className="px-2 py-1 text-xs text-alert-red">
      {error}
    </p>
  ) : null;
  return (
    <Popover
      open={reporting}
      onOpenChange={(next) => {
        // Open until the server answers, so a failure is seen.
        if (sending) return;
        setReporting(next);
        setError(null);
        if (!next) setDescribing(false);
      }}
      label={label}
      className="w-60 p-1"
      trigger={(props) =>
        trigger ? (
          trigger(props, reporting)
        ) : (
          <button type="button" {...props} aria-label={label} title={label} className={cn(FEEDBACK_CONTROL, reporting && "bg-paper-mist text-charcoal")}>
            <Flag className="size-3.5" strokeWidth={1.75} aria-hidden />
          </button>
        )
      }
    >
      {describing ? (
        <form
          className="flex flex-col gap-2 p-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim()) void report(`Coś innego: ${note.trim()}`);
          }}
        >
          <label htmlFor={`report-${id}`} className="px-1 pt-0.5 text-[11px] font-medium text-fog">
            Co jest nie tak?
          </label>
          <textarea
            id={`report-${id}`}
            autoFocus
            rows={3}
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (note.trim()) void report(`Coś innego: ${note.trim()}`);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setDescribing(false);
              }
            }}
            placeholder="Opisz krótko problem"
            className="w-full resize-none rounded-md border border-ash bg-white px-2.5 py-2 text-sm leading-5 text-charcoal outline-none transition-colors placeholder:text-silver focus:border-smoke"
          />
          {problem}
          <div className="flex items-center justify-end gap-1.5">
            <Button variant="ghost" size="xs" disabled={sending} onClick={() => setDescribing(false)}>
              Wróć
            </Button>
            <Button type="submit" size="xs" disabled={!note.trim() || sending} aria-busy={sending}>
              Wyślij
            </Button>
          </div>
        </form>
      ) : (
        <div role="menu" aria-label={label}>
          <p className="px-2 pb-1 pt-1 text-[11px] font-medium text-fog">Co jest nie tak?</p>
          {reasons.map((reason) => (
            <button key={reason} type="button" role="menuitem" disabled={sending} onClick={() => (reason === "Coś innego" ? setDescribing(true) : void report(reason))} className={ROW}>
              {reason}
            </button>
          ))}
          {problem}
        </div>
      )}
    </Popover>
  );
}
