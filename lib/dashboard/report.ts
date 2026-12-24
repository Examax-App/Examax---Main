/*
 * A student's report from inside the panel ("Zgłoś problem", a task's "Zgłoś", "Zgłoś odpowiedź"), shared by the
 * browser and app/api/dashboard/report, so the two can't disagree on what a valid one is.
 */

/** "Zgłoś problem": its kinds. */
export const REPORT_CATEGORIES = [
  { value: "bug", label: "Coś nie działa" },
  { value: "task", label: "Błąd w zadaniu" },
  { value: "payment", label: "Płatność" },
  { value: "account", label: "Logowanie i konto" },
  { value: "idea", label: "Pomysł" },
  { value: "other", label: "Inne" },
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]["value"];

export const REPORT_TEXT_MAX = 2000;

export type ReportRequest =
  | { kind: "problem"; category: ReportCategory; text: string; page: string | null }
  /** `source`: the CKE session (or paper) and the task's number there; null for a task that isn't CKE's. */
  | { kind: "task"; reason: string; page: string | null; taskId: string; source: { paper: string; number: string } | null }
  /** The conversation's and the answer's ids on the server; null for what never got there (a line the page wrote itself). */
  | { kind: "answer"; reason: string; page: string | null; chatId: string | null; messageId: string | null };

const NOT_SENT = "Nie udało się wysłać zgłoszenia. Spróbuj ponownie.";

/** Sends one report: null once the server accepted it, otherwise the line to show. Never throws. */
export async function sendReport(report: ReportRequest): Promise<string | null> {
  try {
    const response = await fetch("/api/dashboard/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) });
    if (response.ok) return null;
    return response.status === 429 ? "Wysłano zbyt wiele zgłoszeń. Spróbuj ponownie później." : NOT_SENT;
  } catch {
    return NOT_SENT;
  }
}
