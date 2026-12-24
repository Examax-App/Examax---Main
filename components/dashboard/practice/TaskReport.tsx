"use client";

import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Flag } from "lucide-react";
import { keepReport, keptReports } from "@/components/dashboard/HelpDialogs";
import { ReportFlag, Thanks, useFold, useThanks } from "@/components/dashboard/ReportFlag";
import type { Question } from "@/lib/dashboard/bank";
import { sendReport } from "@/lib/dashboard/report";
import { cn } from "@/lib/cn";

/*
 * "Zgłoś": a task's flag on its tools line, beside Brudnopis and Wzory — the
 * tutor's flag (ReportFlag) with a task's reasons. One report per task per
 * session, sent with the task's CKE paper and number; this browser remembers
 * the sent ones.
 */

const TASK_REASONS = ["Błąd w treści zadania", "Zadanie nie ma sensu", "Błędna odpowiedź lub klucz", "Problem z rysunkiem lub nagraniem", "Coś innego"] as const;

/** For useSyncExternalStore reads of this browser's storage, which nothing here changes from outside. */
const subscribeToNothing = () => () => {};

export function TaskReport({ question, sessionId, className }: { question: Question; sessionId: string; className?: string }) {
  const fold = useFold();
  const [thanks, setThanks] = useThanks();
  const stored = useSyncExternalStore(subscribeToNothing, () => keptReports().some((report) => report.taskId === question.id && report.sessionId === sessionId), () => false);
  const [sent, setSent] = useState(false);
  const reported = stored || sent;
  return (
    <span className={cn("relative inline-flex items-center", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {reported ? (
          thanks ? null : (
            <motion.span key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="inline-flex items-center gap-1.5 text-fog" title="Zadanie zgłoszone">
              <Flag className="size-3.5" strokeWidth={1.75} aria-hidden />
              <span className="sr-only sm:not-sr-only">Zgłoszone</span>
            </motion.span>
          )
        ) : (
          <motion.span key="report" exit={fold} transition={{ duration: 0.16 }} className="inline-flex">
            <ReportFlag
              id={`task-${question.id}`}
              label="Zgłoś zadanie"
              reasons={TASK_REASONS}
              onReport={async (reason) => {
                const cke = question.cke?.source ? { paper: [question.cke.source.ckeCode, question.cke.source.paperSlug].filter(Boolean).join(", "), number: question.cke.number } : null;
                const failed = await sendReport({ kind: "task", reason, page: window.location.pathname, taskId: question.id, source: cke });
                if (failed) return failed;
                keepReport({ category: "task", text: reason, page: window.location.pathname, taskId: question.id, paperSlug: question.cke?.source?.paperSlug ?? (question.source?.kind === "cke" ? question.source.session : null), sessionId });
                setSent(true);
                setThanks("Dziękujemy za zgłoszenie.");
                return null;
              }}
              trigger={(props, open) => (
                <button type="button" {...props} aria-label="Zgłoś zadanie" title="Zgłoś zadanie" className={cn("inline-flex items-center gap-1.5 rounded-md outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50", open ? "text-charcoal" : "text-steel")}>
                  <Flag className="size-3.5" strokeWidth={1.75} aria-hidden />
                  <span className="sr-only sm:not-sr-only">Zgłoś</span>
                </button>
              )}
            />
          </motion.span>
        )}
        {thanks ? <Thanks key="thanks" className="whitespace-nowrap px-0">{thanks}</Thanks> : null}
      </AnimatePresence>
    </span>
  );
}
