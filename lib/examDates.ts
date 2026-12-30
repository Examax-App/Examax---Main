/**
 * First days of the May 2027 session, from CKE's timetable of 20 August 2026:
 * the matura and the eighth-grade exam both open with Polish at 9:00.
 * https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/2026_2027/komunikaty/20260820_E8_EM_Komunikat_o_harmonogramie_2027_fin.pdf
 */
export const MATURA_DATE = new Date(2027, 4, 4);
export const E8_DATE = new Date(2027, 4, 10);

/**
 * The sessions a student can aim for, nearest first. `day` is set only where
 * a date is already held above; a session CKE has not dated yet is known by
 * its month alone, and `date` is then the first of that month, a stand-in
 * for the countdown until the timetable is out.
 */
export type ExamSession = { date: string; name: string; dated: boolean };

export const EXAM_SESSIONS: Record<"matura" | "e8", ExamSession[]> = {
  matura: [
    { date: "2027-05-04", name: "termin główny", dated: true },
    { date: "2027-06-01", name: "termin dodatkowy", dated: false },
    { date: "2027-08-01", name: "termin poprawkowy", dated: false },
    { date: "2028-05-01", name: "termin główny", dated: false },
  ],
  e8: [
    { date: "2027-05-10", name: "termin główny", dated: true },
    { date: "2027-06-01", name: "termin dodatkowy", dated: false },
    { date: "2028-05-01", name: "termin główny", dated: false },
  ],
};

export function daysUntil(target: Date) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((target.getTime() - today.getTime()) / 86_400_000));
}

/** A main May session as the onboarding's date step shows it: its ISO day, and whether the day is an estimate. */
export type MainSession = { date: string; approximate: boolean };

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * The exam's main May session `yearsAhead` years after the nearest one not yet
 * past (0 = "W tym roku", 1 = "Za rok" …). May 2027 is the dated session
 * above; a later year takes the same day of May and is marked approximate
 * until CKE publishes its timetable.
 */
export function mainSession(exam: "matura" | "e8", yearsAhead: number, now = new Date()): MainSession {
  const base = exam === "e8" ? E8_DATE : MATURA_DATE;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let year = base.getFullYear();
  while (new Date(year, base.getMonth(), base.getDate()) < today) year++;
  year += yearsAhead;
  return { date: iso(new Date(year, base.getMonth(), base.getDate())), approximate: year !== base.getFullYear() };
}

/** How many days either side of a session's first day still count as that session (the exams run over several days). */
const SESSION_SLACK_DAYS = 3;

/**
 * Whether an ISO day falls on a CKE session of the exam: a main May session
 * (± a few days), or the month of a later session CKE has not dated yet
 * (termin dodatkowy, poprawkowy).
 */
export function isExamSessionDay(exam: "matura" | "e8", day: string, now = new Date()) {
  const target = new Date(`${day}T12:00:00`);
  if (Number.isNaN(target.getTime())) return false;
  const near = (session: string) => Math.abs(target.getTime() - new Date(`${session}T12:00:00`).getTime()) <= SESSION_SLACK_DAYS * 86_400_000;
  const mains = [0, 1, 2, 3, 4].map((years) => mainSession(exam, years, now).date);
  const undated = EXAM_SESSIONS[exam].filter((session) => !session.dated && session.name !== "termin główny").map((session) => session.date.slice(0, 7));
  return mains.some(near) || undated.includes(day.slice(0, 7));
}
