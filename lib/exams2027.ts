import { E8_DATE, MATURA_DATE } from "@/lib/examDates";

/*
 * The 2027 exams on the public pages (/matura, /egzamin-osmoklasisty, /poradniki): every date a page, its title or its
 * description names is here once. From CKE's timetable of 20 August 2026; the first days come from lib/examDates.ts,
 * the dates the app itself uses.
 */

/** CKE's own documents, linked on every page that uses them. */
export const CKE = {
  timetable: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/2026_2027/komunikaty/20260820_E8_EM_Komunikat_o_harmonogramie_2027_fin.pdf",
  aids: "https://cke.gov.pl/images/_EGZAMIN_OSMOKLASISTY/2026_2027/komunikaty/20260820_E8_EM_Komunikat_o_przyborach_2027_fin.pdf",
  maturaInfo: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/komunikaty/2026_2027/20260820_EM_2027_Informacja_fin.pdf",
  maturaAbout: "https://cke.gov.pl/egzamin-maturalny/egzamin-maturalny-w-formule-2023/o-egzaminie/",
  /** The marking scheme the guide quotes: basic maths, May 2026, task 10. */
  marking2026: "https://cke.gov.pl/images/_EGZAMIN_MATURALNY_OD_2023/Arkusze_egzaminacyjne/2026/Matematyka/poziom_podstawowy/MMAP-P0-100-2605-zasady.pdf",
  maturaPapers: "https://cke.gov.pl/egzamin-maturalny/egzamin-maturalny-w-formule-2023/arkusze/",
  e8Papers: "https://cke.gov.pl/egzamin-osmoklasisty/arkusze/",
  e8About: "https://cke.gov.pl/egzamin-osmoklasisty/o-egzaminie/",
} as const;

/** The day the facts were last checked against those documents. */
export const CHECKED = "2026-12-30";

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export type ExamDay = { name: string; date: string; minutes: number };

export const MATURA = {
  year: MATURA_DATE.getFullYear(),
  /** Written and oral, the main session. */
  first: iso(MATURA_DATE),
  writtenLast: "2027-05-24",
  oralLast: "2027-05-31",
  /** Every one at 9:00. */
  written: [
    { name: "Język polski, podstawowy", date: iso(MATURA_DATE), minutes: 240 },
    { name: "Matematyka, podstawowy", date: "2027-05-05", minutes: 180 },
    { name: "Język obcy, podstawowy", date: "2027-05-06", minutes: 120 },
    { name: "Język angielski, rozszerzony", date: "2027-05-07", minutes: 150 },
    { name: "Matematyka, rozszerzony", date: "2027-05-11", minutes: 180 },
    { name: "Język polski, rozszerzony", date: "2027-05-20", minutes: 210 },
  ] satisfies ExamDay[],
  declaration: "2027-02-07",
  /** 7 February is a Sunday, so CKE takes the declaration a day later too. */
  declarationLast: "2027-02-08",
  additional: { first: "2027-06-01", last: "2027-06-16" },
  results: "2027-07-09",
  resit: { written: "2027-08-23", oral: "2027-08-24", results: "2027-09-10" },
};

export const E8 = {
  year: E8_DATE.getFullYear(),
  first: iso(E8_DATE),
  last: "2027-05-12",
  /** Every one at 9:00. */
  written: [
    { name: "Język polski", date: iso(E8_DATE), minutes: 150 },
    { name: "Matematyka", date: "2027-05-11", minutes: 125 },
    { name: "Język obcy", date: "2027-05-12", minutes: 110 },
  ] satisfies ExamDay[],
  additional: ["2027-06-09", "2027-06-10", "2027-06-11"],
  results: "2027-07-06",
};

const format = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pl-PL", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
/** The day never parts from its month at a line's end. */
const joined = (text: string) => text.replace(/(\d+) /g, "$1\u00a0");

/** "4 maja". */
export const day = (date: string) => joined(format(date, { day: "numeric", month: "long" }));
/** "4 maja 2027". */
export const dayYear = (date: string) => joined(format(date, { day: "numeric", month: "long", year: "numeric" }));
/** "wtorek, 4 maja". */
export const weekday = (date: string) => joined(format(date, { weekday: "long", day: "numeric", month: "long" }));
/** "10" of "10 maja", for "od 10 do 12 maja". */
export const dayNumber = (date: string) => String(Number(date.slice(8)));
/** For titles and descriptions, where a non-breaking space has no use. */
export const plain = (text: string) => text.replace(/\u00a0/g, " ");
