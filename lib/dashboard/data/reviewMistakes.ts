"use client";

import { useEffect, useState } from "react";
import { dataSource } from "@/lib/dashboard/data/source";
import type { ReviewMistakeDTO } from "@/lib/dashboard/data/contract";
import type { SubjectId } from "@/lib/dashboard/types";

/*
 * The student's verified mistakes as the bank holds them (`review_mistakes`; brief L, 9 Dec 2026): what
 * "Powtórz błędy" reviews and whether the limit line offers it. Read when a caller mounts, since a finished practice
 * can add one; `data` is null where the bank isn't the source (the caller then reads the local answers) and stays
 * undefined while the read is on its way or after it failed, so nothing is offered on a guess.
 * With a subject, only its mistakes (the newest 60 of them); null: nothing is read.
 */
export function useReviewMistakes(subject?: SubjectId | null): { data: ReviewMistakeDTO[] | null | undefined } {
  const [read, setRead] = useState<{ subject?: SubjectId | null; data: ReviewMistakeDTO[] | null } | null>(null);
  useEffect(() => {
    if (subject === null) return;
    let live = true;
    dataSource.getReviewMistakes(subject).then(
      (data) => live && setRead({ subject, data }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [subject]);
  return { data: read && read.subject === subject ? read.data : undefined };
}
