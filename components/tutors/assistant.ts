import { HELD, MONTH_SUM, nextAfter, PROFILES, TO_CHECK, type StudentKey, zl } from "@/components/tutors/data";
import type { PlanKey } from "@/components/tutors/student-plans";

/*
 * What the AI says on /tutors. All of it is written here: nothing is asked, nothing leaves the page. Lessons, dates,
 * notes and sums agree with data.ts and student-plans.ts.
 */

export const WHO: PlanKey[] = ["maja", "kacper", "zuzanna"];

/* ── The chat about one student ── */

export const QUESTIONS = ["Co już umie?", "Nad czym teraz pracować?", "Przygotuj pracę domową"];
export const KNOWS = 0;
export const WORK_ON = 1;
export const HOMEWORK = 2;
type Answers = {
  says: [string, string, string];
  /** Topics of the student's plan, all their lessons held. */ knows: string[];
  /** What "Dodaj" puts into the plan, after the topic they are on. */ review: string;
  draft: { rows: string[]; count: (rows: number) => string };
  due: string;
};
const due = (who: StudentKey) => `na ${nextAfter(who).split(",")[0]}`;
const plural = (one: string, few: string) => (rows: number) => `${rows} ${rows === 1 ? one : few}`;
export const ANSWERS: Record<PlanKey, Answers> = {
  maja: {
    says: [
      "Dobrze radzi sobie z interpunkcją i składnią. Rozpoznaje środki stylistyczne.",
      "Wskazuje epitet, ale nie pisze, po co jest w tekście. Zacznij od dwóch przykładów z inwokacji.",
      "Szkic: 3 pytania o funkcję epitetu",
    ],
    knows: ["Interpunkcja", "Składnia"],
    review: "Powtórka: funkcja epitetu",
    draft: { rows: ["Znajdź dwa epitety w inwokacji", "Co mówią o ojczyźnie?", "Po co są w tekście?"], count: plural("pytanie", "pytania") },
    due: due("maja"),
  },
  kacper: {
    says: [
      "Procenty ma opanowane. Pola figur liczy poprawnie.",
      "Myli przyprostokątną z przeciwprostokątną. Zacznij od rysunku i podpisania boków.",
      "Szkic: 4 zadania z trójkątami",
    ],
    knows: ["Procenty", "Pola i obwody figur"],
    review: "Powtórka: boki trójkąta",
    draft: { rows: ["Podpisz boki trójkąta", "Przekątna prostokąta", "Drabina oparta o ścianę", "Wysokość trójkąta"], count: plural("zadanie", "zadania") },
    due: due("kacper"),
  },
  zuzanna: {
    says: [
      "Strona bierna i mowa zależna są opanowane. Mówi swobodnie.",
      "W listach miesza styl formalny z potocznym. Daj jeden wzór i poproś o przeróbkę.",
      "Szkic: przerób e-mail na list formalny",
    ],
    knows: ["Strona bierna", "Mowa zależna"],
    review: "Powtórka: styl formalny",
    draft: { rows: ["Dobierz zwrot na początek", "Zamień potoczne słowa", "Dopisz zakończenie"], count: plural("krok", "kroki") },
    due: due("zuzanna"),
  },
};

/* ── One sentence that runs an errand ── */

export type ErrandKey = "move" | "find" | "remind" | "month";
export const ERRANDS: { key: ErrandKey; tab: string; says: string; reply: string; /** The button, and what it has done. */ accept?: [does: string, done: string] }[] = [
  { key: "move", tab: "Przełóż lekcję", says: "Kacper nie może w środę.", reply: "W czwartek o 16:00 masz wolne. Przenieść lekcję?", accept: ["Przenieś", "Przeniesiono"] },
  { key: "find", tab: "Znajdź termin", says: "Maja chce drugą lekcję w tygodniu.", reply: "Wolny jest czwartek o 17:30. Dodać co tydzień?", accept: ["Dodaj", "Dodano"] },
  { key: "remind", tab: "Przypomnij o pracy", says: "Kto nie oddał pracy?", reply: "Szymon. Termin minął wczoraj. Przygotować przypomnienie?", accept: ["Przygotuj", "Szkic jest gotowy"] },
  { key: "month", tab: "Podsumuj miesiąc", says: "Jak wyglądał grudzień?", reply: `${HELD.length} lekcji z ${new Set(HELD.map(({ who }) => who)).size} uczniami, szacunek ${zl(MONTH_SUM)}.` },
];
export const REMINDER = "Cześć, przypominam o zadaniach z ciągu arytmetycznego. Daj znać, jeśli coś było trudne.";
/** Who has handed work in, and when; Szymon's was due yesterday. */
export const HANDED: { who: StudentKey; work: string; when?: string }[] = [...TO_CHECK, { who: "szymon", work: "Ciąg arytmetyczny" }];
/** December's lessons by week, Monday to Sunday. */
export const WEEKS = [
  [1, 6],
  [7, 13],
  [14, 20],
  [21, 27],
  [28, 31],
].map(([from, to]) => ({ name: from === to ? `${from}` : `${from}–${to}`, lessons: HELD.filter(({ day }) => day >= from && day <= to).length }));

/* ── A summary before the lesson, and where each sentence comes from ── */

export const SOURCES = ["Lekcje", "Tablice", "Quizy", "Prace domowe", "Twoje notatki"] as const;
const [LESSONS, BOARDS, QUIZZES, WORKS, NOTES] = [0, 1, 2, 3, 4];
export type Summary = { when: string; groups: { name: string; rows: { name: string; from: number[] }[] }[]; sources: string[] };
export const SUMMARIES: Record<PlanKey, Summary> = {
  maja: {
    when: "Maja, dziś 16:30",
    groups: [
      { name: "Umie", rows: [{ name: "Interpunkcja", from: [LESSONS, WORKS] }, { name: "Składnia", from: [LESSONS] }] },
      { name: "Do powtórki", rows: [{ name: "Funkcja epitetu", from: [QUIZZES, NOTES] }, { name: "Podmiot liryczny", from: [QUIZZES] }] },
      { name: "Na dziś", rows: [{ name: "Dwa przykłady z inwokacji", from: [BOARDS, NOTES] }, { name: "Krótki quiz na koniec", from: [QUIZZES] }] },
    ],
    sources: ["3 grudnia składnia, 8 grudnia interpunkcja", "22 grudnia: inwokacja z zaznaczoną apostrofą", "Pan Tadeusz: 2 błędy w pytaniach o epitet, 1 o podmiot liryczny", "Interpunkcja: 9 z 10 dobrze", PROFILES.maja.note],
  },
  kacper: {
    when: "Kacper, dziś 15:00",
    groups: [
      { name: "Umie", rows: [{ name: "Procenty", from: [LESSONS, WORKS] }, { name: "Pola figur", from: [LESSONS] }] },
      { name: "Do powtórki", rows: [{ name: "Nazwy boków trójkąta", from: [QUIZZES, NOTES] }, { name: "Zadania z przekątną", from: [QUIZZES] }] },
      { name: "Na dziś", rows: [{ name: "Rysunek z podpisanymi bokami", from: [BOARDS, NOTES] }, { name: "Krótki quiz na koniec", from: [QUIZZES] }] },
    ],
    sources: ["9 grudnia procenty, 16 grudnia pola figur", "23 grudnia: trójkąt prostokątny", "Trójkąty: 2 błędy w nazwach boków, 1 w zadaniu z przekątną", "Procenty: 9 z 10 dobrze", PROFILES.kacper.note],
  },
  zuzanna: {
    when: "Zuzanna, czwartek 14:30",
    groups: [
      { name: "Umie", rows: [{ name: "Strona bierna", from: [LESSONS, WORKS] }, { name: "Mowa zależna", from: [LESSONS] }] },
      { name: "Do powtórki", rows: [{ name: "Styl formalny", from: [QUIZZES, NOTES] }, { name: "Zwroty w liście", from: [QUIZZES] }] },
      { name: "Na czwartek", rows: [{ name: "Jeden wzór listu", from: [BOARDS, NOTES] }, { name: "Krótki quiz na koniec", from: [QUIZZES] }] },
    ],
    sources: ["3 grudnia mowa zależna, 21 grudnia strona bierna", "28 grudnia: list formalny", "List formalny: 2 błędy w stylu, 1 w zwrotach", "Strona bierna: 8 z 10 dobrze", PROFILES.zuzanna.note],
  },
};
