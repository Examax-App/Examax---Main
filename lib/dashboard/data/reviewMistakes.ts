"use client";

import { useEffect, useState } from "react";
import { dataSource } from "@/lib/dashboard/data/source";
import type { ReviewMistakeDTO } from "@/lib/dashboard/data/contract";

/*
 * The student's verified mistakes as the bank holds them (`review_mistakes`; brief L, 9 Dec 2026): what
 * "Powtórz błędy" reviews and whether the limit line offers it. Read when a caller mounts, since a finished practice
 * can add one; `data` is null where the bank isn't the source (the caller then reads the local answers) and stays
 * undefined while the read is on its way or after it failed, so nothing is offered on a guess.
 */
export function useReviewMistakes(): { data: ReviewMistakeDTO[] | null | undefined } {
  const [data, setData] = useState<ReviewMistakeDTO[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    dataSource.getReviewMistakes().then(
      (rows) => live && setData(rows),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return { data };
}
