import { plainLine } from "@/lib/cke/plain";
import type { Question } from "@/lib/dashboard/bank/types";

/**
 * A question's text in a one-line list row: a CKE task's maths written out in plain characters (never "$" or a
 * backslash; KaTeX's raised exponents escaped a truncated row, 5b item 8), a sample task's plain text. On its own (2c, 2 Dec 2026), so list pages such as the roadmap's don't compile the whole
 * question view; practice/Question.tsx re-exports it.
 */
export function PromptText({ question }: { question: Question | null | undefined }) {
  if (!question) return null;
  return <>{question.cke ? plainLine(question.prompt) : question.prompt}</>;
}
