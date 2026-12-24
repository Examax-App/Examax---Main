"use client";

import { DataErrorLine, RowsSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { PageContent } from "@/components/dashboard/ui";
import { answersFor } from "@/lib/dashboard/answers";
import { retryAnswers, useAnswersRead } from "@/lib/dashboard/sync";
import type { DashboardState } from "@/lib/dashboard/types";

/*
 * The pages counted from the student's answers (Do powtórki, Postępy) in a browser that has never had them (23 Dec 2026):
 * their loading state while the read is under way, never the empty one, which would tell a student with mistakes that
 * there are none. If the read fails for good, one line and "Spróbuj ponownie".
 */

/** "loading"; "failed" with nothing here to show; "partial": failed, and the page counts what this browser holds. Null: the page as it is. */
export function useAnswersGap(state: DashboardState, answered: number): "loading" | "failed" | "partial" | null {
  const read = useAnswersRead();
  if (!read || answersFor(state)) return null;
  return read === "reading" ? "loading" : answered ? "partial" : "failed";
}

export function AnswersGapPage({ title, gap }: { title: string; gap: "loading" | "failed" }) {
  return (
    <PageContent title={title} wide>
      {gap === "failed" ? (
        <DataErrorLine onRetry={retryAnswers} />
      ) : (
        <div aria-busy="true" aria-label="Wczytywanie" className="flex flex-col gap-4">
          <RowsSkeleton />
        </div>
      )}
    </PageContent>
  );
}

/** Above a page counted from what this browser holds. */
export function AnswersGapLine({ gap }: { gap: ReturnType<typeof useAnswersGap> }) {
  return gap === "partial" ? <DataErrorLine onRetry={retryAnswers} className="mb-4" /> : null;
}
