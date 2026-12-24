"use client";

import Link from "next/link";
import { limitText, resetTime, todayOf, type PracticeRefusal } from "@/lib/dashboard/limits";
import { usePracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { useReviewMistakes } from "@/lib/dashboard/data/reviewMistakes";
import { answerLog } from "@/lib/dashboard/engine";
import { PLAN_LIMITS, nextPlan } from "@/lib/dashboard/plans";
import { useDashboardState } from "@/lib/dashboard/store";
import { cn } from "@/lib/cn";

/*
 * The practice limits' one calm line (lib/dashboard/limits.ts): what's used
 * up and when it comes back, then a quiet way to keep going — a review of
 * mistakes never counts. No wall, no upsell. In the builder it takes the
 * start button's place; every other start shows it as the dashboard's limit
 * toast (DashboardShell `notifyLimit`), the same card as the shared toast
 * without its red mark, since nothing went wrong.
 */

export function LimitLine({ refusal, className, onReview }: { refusal: PracticeRefusal; className?: string; /** A dialog the line sits in closes on the way to the review (the builder). */ onReview?: () => void }) {
  const state = useDashboardState();
  const mistakes = useReviewMistakes().data;
  // "Powtórz błędy" only when there is a mistake to review (brief L): the bank's count where it is the source, else
  // this browser's answers. While the bank's read is on its way, no link.
  const canReview = mistakes === undefined ? false : mistakes === null ? answerLog(state).some((record) => !record.correct) : mistakes.length > 0;
  return (
    <p role="status" className={cn("text-sm text-steel", className)}>
      {limitText(refusal)}
      {refusal.reason !== "quiz_too_long" && refusal.reason !== "ai_training_limit" && canReview ? (
        <>
          {" "}
          <Link href="/dashboard/training/review" onClick={onReview} className="whitespace-nowrap font-medium text-charcoal underline-offset-4 outline-none hover:underline focus-visible:underline">
            Powtórz błędy
          </Link>
        </>
      ) : null}
    </p>
  );
}

/** The limit line as a toast, bottom centre, above dialogs (z-60), like the shared toast. */
export function LimitToast({ refusal, raised = false }: { refusal: (PracticeRefusal & { id: number }) | null; /** Clear of a page's bottom bar, as the shared toast's `raised`. */ raised?: boolean }) {
  return (
    <div aria-live="polite" className={cn("pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4", raised ? "bottom-24" : "bottom-6")}>
      {refusal ? (
        <div key={refusal.id} className="animate-auth-rise pointer-events-auto max-w-md rounded-lg border border-ash bg-white px-4 py-3 shadow-md">
          <LimitLine refusal={refusal} className="text-charcoal" />
        </div>
      ) : null}
    </div>
  );
}

/** The sidebar's usage meter (Wykorzystanie): a 2px track with the electric-blue fill to `percent`. Shared with the plan tooltip. */
export function UsageMeter({ percent, className }: { percent: number; className?: string }) {
  const shown = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={cn("h-0.5 w-full overflow-hidden rounded-full bg-charcoal/10", className)} aria-hidden>
      <div className="size-full rounded-full bg-gradient-to-r from-transparent to-electric-blue transition-transform duration-250 ease-in-out" style={{ transform: `translateX(-${100 - shown}%)` }} />
    </div>
  );
}

/**
 * The "?" beside every "Liczba zadań" (the builder, a training's preview; L2, 2026-11-20): the plan's practice limits
 * as a small usage card, built like the sidebar's Wykorzystanie rows. Counted as the server counts them (a review of
 * mistakes doesn't use them, "Daj inny przykład" does); "dziś" never below 0 nor above the limit. A tooltip is not
 * interactive, so there is no link: the way up is the sidebar's "Ulepsz plan".
 */
export function PlanLimitsTip() {
  const state = useDashboardState();
  const limits = PLAN_LIMITS[state.plan];
  const practice = usePracticeUsage().data;
  const today = Math.min(limits.questionsDaily, Math.max(0, todayOf(state, practice).questions));
  const upgrade = nextPlan(state.plan);
  const next = upgrade ? PLAN_LIMITS[upgrade] : null;
  const row = (label: string, value: string, percent?: number) => (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-slate">{label}</span>
        <span className="font-medium tabular-nums text-steel">{value}</span>
      </div>
      {percent === undefined ? null : <UsageMeter percent={percent} className="mt-1.5" />}
    </div>
  );
  return (
    <div className="w-[248px] text-left">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-charcoal">Plan {limits.name}</span>
        <span className="text-xs text-fog">Limit wraca o {resetTime()}</span>
      </div>
      <div className="mt-2.5 flex flex-col gap-2.5">
        {row("Zadania w treningu", `do ${limits.perQuiz}`)}
        {row("Zadania dziś", `${today} z ${limits.questionsDaily}`, (today / limits.questionsDaily) * 100)}
      </div>
      {next ? (
        // The card's full width, plain wrapping: the bubble's text-pretty would break it at half.
        <p className="mt-2 w-full border-t border-ash pt-2 text-xs text-fog [text-wrap:wrap]">
          W {next.name}: do {next.perQuiz} zadań w treningu i {next.questionsDaily} dziennie.
        </p>
      ) : null}
    </div>
  );
}
