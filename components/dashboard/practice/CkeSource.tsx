import { paperShortName } from "@/lib/dashboard/papers";
import type { Question } from "@/lib/dashboard/bank";
import { cn } from "@/lib/cn";

/** What each kind of CKE publication is called before the exam and year; an exam paper needs no word of its own. */
const KIND: Record<string, string> = { probny: "Arkusz próbny", diagnostyczny: "Arkusz diagnostyczny", pokazowy: "Arkusz pokazowy", informator: "Informator", zbior: "Zbiór zadań" };

/** "Źródło: CKE, Matura 2024, matematyka PP, zad. 5": where a CKE task's material comes from. Null for a sample task. */
export function ckeSourceText(question: Question): string | null {
  const info = question.cke;
  if (info) {
    const source = info.source;
    const paper = source ? paperShortName(source.paperSlug, source.year).replace(/ · /g, ", ") : null;
    const name = [source?.kind ? KIND[source.kind] : null, paper].filter(Boolean).join(", ");
    return `Źródło: CKE${name ? `, ${name}` : ""}, zad. ${info.number}`;
  }
  if (question.source?.kind === "cke") return `Źródło: CKE, ${question.source.session}, zad. ${question.source.task}`;
  return null;
}

/**
 * The source line under CKE material (a figure, a source text) and under a paper's task header: small and muted
 * in the colour of the text around it, so it reads the same on the dashboard, on the printed sheet and in dark mode.
 */
export function CkeSource({ question, className }: { question: Question; className?: string }) {
  const text = ckeSourceText(question);
  if (!text) return null;
  return <p className={cn("select-text text-[11px] leading-4 opacity-60", className)}>{text}</p>;
}
