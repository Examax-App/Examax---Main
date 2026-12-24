"use client";

import { DataErrorLine } from "@/components/dashboard/DashboardSkeleton";
import type { Solutions } from "@/lib/dashboard/solutions";

/** One neutral line where a session's solutions aren't here: never opened before and offline, or the read failed. */
export function SolutionsLine({ solutions, className }: { solutions: Solutions; className?: string }) {
  if (solutions.status === "offline") return <p role="status" className={`text-sm text-steel ${className ?? ""}`}>Rozwiązania wczytają się po powrocie połączenia.</p>;
  if (solutions.status === "failed") return <DataErrorLine onRetry={solutions.retry} className={className} />;
  return null;
}
