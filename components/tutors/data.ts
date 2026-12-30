import { ClipboardList, FileText, ListChecks, NotebookPen } from "lucide-react";
import type { SubjectKey } from "@/components/progress/events";
import type { IconComponent } from "@/lib/icon";

/*
 * The made-up month every picture on /tutors is drawn from: fourteen students, one
 * list of lessons, and everything else counted from that list, so the pictures
 * agree with each other. Today is Tuesday, 29 December 2026, 14:20.
 */

export const STUDENTS = {
  kacper: { name: "Kacper", photo: "/mockups/learner-kacper.jpg", subject: "math", exam: "e8", price: 80, minutes: 60 },
  maja: { name: "Maja", photo: "/mockups/learner-maja.jpg", subject: "polish", exam: "e8", price: 90, minutes: 60 },
  szymon: { name: "Szymon", photo: "/mockups/learner-szymon.jpg", subject: "math", exam: "matura", price: 80, minutes: 60 },
  zuzanna: { name: "Zuzanna", photo: "/mockups/learner.jpg", subject: "english", exam: "matura", price: 100, minutes: 90 },
} as const satisfies Record<string, { name: string; photo: string; subject: SubjectKey; exam: "e8" | "matura"; price: number; minutes: number }>;
export type StudentKey = keyof typeof STUDENTS;
export const EVERYONE = Object.keys(STUDENTS) as StudentKey[];

/* The other ten, an hour a week each: seen in the calendar by name, and together everywhere else. */
const OTHERS = {
  antek: { name: "Antek", subject: "math", price: 80, minutes: 60, time: "14:00", days: [7, 14, 21, 28], topic: "Ułamki" },
  ola: { name: "Ola", subject: "english", price: 100, minutes: 60, time: "19:00", days: [7, 14, 21, 28], topic: "Czasy przeszłe" },
  wiktor: { name: "Wiktor", subject: "math", price: 80, minutes: 60, time: "14:00", days: [2, 9, 16, 23, 30], topic: "Procenty" },
  hania: { name: "Hania", subject: "polish", price: 90, minutes: 60, time: "17:30", days: [2, 9, 16, 23, 30], topic: "Rozprawka" },
  filip: { name: "Filip", subject: "math", price: 90, minutes: 60, time: "18:30", days: [2, 9, 16, 23, 30], topic: "Funkcja liniowa" },
  lena: { name: "Lena", subject: "polish", price: 90, minutes: 60, time: "18:00", days: [3, 10, 17], topic: "Lalka" },
  kuba: { name: "Kuba", subject: "math", price: 80, minutes: 60, time: "19:00", days: [3, 10, 17], topic: "Bryły" },
  nina: { name: "Nina", subject: "english", price: 90, minutes: 60, time: "14:30", days: [4, 11, 18], topic: "Opis ilustracji" },
  tomek: { name: "Tomek", subject: "math", price: 90, minutes: 60, time: "17:30", days: [4, 11, 18], topic: "Logarytmy" },
  iga: { name: "Iga", subject: "polish", price: 90, minutes: 60, time: "18:30", days: [4, 11, 18], topic: "Interpunkcja" },
} as const satisfies Record<string, { name: string; subject: SubjectKey; price: number; minutes: number; time: string; days: number[]; topic: string }>;
type OtherKey = keyof typeof OTHERS;
const OTHER_KEYS = Object.keys(OTHERS) as OtherKey[];
export type PupilKey = StudentKey | OtherKey;
export const PUPILS: Record<PupilKey, { name: string; photo?: string; subject: SubjectKey; price: number; minutes: number }> = { ...STUDENTS, ...OTHERS };
export const isKnown = (who: PupilKey): who is StudentKey => who in STUDENTS;

export const TODAY_IS = 29;
export type Lesson = { /** Of December; 32 is New Year's Day. */ day: number; who: PupilKey; time: string; topic: string; cancelled?: boolean };
const FOURS: Lesson[] = (
  [
    [1, "kacper", "15:00", "Ułamki"],
    [1, "maja", "16:30", "Części mowy"],
    [1, "szymon", "18:00", "Logarytmy"],
    [2, "kacper", "15:00", "Obniżki i podwyżki"],
    [3, "zuzanna", "14:30", "Mowa zależna"],
    [3, "maja", "16:30", "Składnia"],
    [7, "zuzanna", "17:30", "Opis ilustracji"],
    [8, "kacper", "15:00", "Procenty"],
    [8, "maja", "16:30", "Interpunkcja"],
    [8, "szymon", "18:00", "Funkcja liniowa"],
    [9, "kacper", "15:00", "Procenty"],
    [10, "zuzanna", "14:30", "Okresy warunkowe"],
    [10, "maja", "16:30", "Budowa wiersza"],
    [11, "zuzanna", "16:00", "Okresy warunkowe"],
    [14, "szymon", "15:00", "Funkcja kwadratowa"],
    [14, "zuzanna", "17:30", "Czasowniki modalne"],
    [15, "kacper", "15:00", "Pola figur"],
    [15, "maja", "16:30", "Rozprawka"],
    [15, "szymon", "18:00", "Funkcja kwadratowa"],
    [16, "kacper", "15:00", "Pola figur"],
    [17, "zuzanna", "14:30", "Strona bierna"],
    [17, "maja", "16:30", "Środki stylistyczne"],
    [18, "kacper", "16:00", "Kąty w trójkącie"],
    [21, "szymon", "15:00", "Miejsca zerowe"],
    [21, "zuzanna", "17:30", "Strona bierna"],
    [22, "kacper", "15:00", "Trójkąty prostokątne"],
    [22, "maja", "16:30", "Pan Tadeusz"],
    [22, "szymon", "18:00", "Ciąg arytmetyczny"],
    [23, "kacper", "15:00", "Trójkąty prostokątne"],
    [28, "szymon", "15:00", "Ciąg arytmetyczny"],
    [28, "zuzanna", "17:30", "List formalny"],
    [29, "kacper", "15:00", "Twierdzenie Pitagorasa"],
    [29, "maja", "16:30", "Pan Tadeusz"],
    [29, "szymon", "18:00", "Ciąg arytmetyczny"],
    [30, "kacper", "15:00", "Potęgi"],
    [31, "zuzanna", "14:30", "E-mail"],
  ] as const
).map(([day, who, time, topic]) => ({ day, who, time, topic, cancelled: day === 28 && who === "szymon" }));
const LESSONS: Lesson[] = [...FOURS, ...OTHER_KEYS.flatMap((who) => OTHERS[who].days.map((day) => ({ day, who, time: OTHERS[who].time, topic: OTHERS[who].topic })))].sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));

/** Held so far: today's first lesson is still forty minutes away, and a cancelled one doesn't count. */
export const HELD = LESSONS.filter(({ day, cancelled }) => day < TODAY_IS && !cancelled);
const sum = (lessons: Lesson[]) => lessons.reduce((total, { who }) => total + PUPILS[who].price, 0);
export const MONTH_SUM = sum(HELD);
/** The lesson days of the month so far, with what each brought. */
export const EARNING_DAYS = [...new Set(HELD.map(({ day }) => day))].map((day) => ({ day, sum: sum(HELD.filter((lesson) => lesson.day === day)) }));

/** What the ten bring in together. */
const RESTS = HELD.filter(({ who }) => !isKnown(who));
export const OTHERS_ROW = { name: `Pozostali uczniowie (${OTHER_KEYS.length})`, lessons: RESTS.length, sum: sum(RESTS) };

const WEEK_DAYS = [
  { day: 28, short: "pn", name: "poniedziałek" },
  { day: 29, short: "wt", name: "wtorek" },
  { day: 30, short: "śr", name: "środa" },
  { day: 31, short: "cz", name: "czwartek" },
  { day: 32, short: "pt", name: "piątek" },
];
/** This week. New Year's Day has no lessons. */
export const WEEK = WEEK_DAYS.map((entry) => ({ ...entry, date: entry.day > 31 ? entry.day - 31 : entry.day, lessons: LESSONS.filter(({ day }) => day === entry.day) }));
export const TODAY = FOURS.filter(({ day }) => day === TODAY_IS) as (Lesson & { who: StudentKey })[];

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Work that has come in. Szymon's hasn't: it was due yesterday. */
export const TO_CHECK: { who: StudentKey; work: string; when: string }[] = [
  { who: "zuzanna", work: "List formalny", when: "dziś" },
  { who: "maja", work: "Pan Tadeusz, quiz", when: "wczoraj" },
  { who: "kacper", work: "Pola figur, 8 zadań", when: "2 dni temu" },
];

export type TopicState = "Opanowany" | "W nauce" | "Do odkrycia";
const ABOUT: Record<StudentKey, { topics: [string, TopicState][]; note: string }> = {
  kacper: {
    topics: [["Twierdzenie Pitagorasa", "W nauce"], ["Procenty", "Opanowany"], ["Potęgi", "Do odkrycia"]],
    note: "Myli przyprostokątną z przeciwprostokątną. Zacząć od rysunku.",
  },
  maja: {
    topics: [["Pan Tadeusz", "W nauce"], ["Interpunkcja", "Opanowany"], ["Opowiadanie", "Do odkrycia"]],
    note: "Rozpoznaje środki stylistyczne, ale nie pisze, po co są.",
  },
  szymon: {
    topics: [["Ciąg arytmetyczny", "W nauce"], ["Funkcja kwadratowa", "W nauce"], ["Logarytmy", "Opanowany"]],
    note: "Nie oddał ostatniej pracy. Zapytać, co było trudne.",
  },
  zuzanna: {
    topics: [["Strona bierna", "Opanowany"], ["List formalny", "W nauce"], ["Mowa zależna", "Opanowany"]],
    note: "Mówi swobodnie, w listach miesza style. Dać jeden wzór.",
  },
};
const comingOf = (who: StudentKey) => LESSONS.find((entry) => entry.who === who && entry.day >= TODAY_IS);
/** The same hour a week after the coming lesson: "5 stycznia, 16:30". */
export const nextAfter = (who: StudentKey) => {
  const lesson = comingOf(who);
  return lesson ? `${lesson.day + 7 - 31} stycznia, ${lesson.time}` : "";
};
const nextOf = (who: StudentKey) => {
  const lesson = comingOf(who);
  if (!lesson) return "";
  return `${lesson.day === TODAY_IS ? "dziś" : WEEK_DAYS.find(({ day }) => day === lesson.day)?.name}, ${lesson.time}`;
};
export const PROFILES = Object.fromEntries(
  EVERYONE.map((who) => {
    const held = HELD.filter((lesson) => lesson.who === who);
    return [who, { ...ABOUT[who], next: nextOf(who), lessons: held.length, sum: sum(held), history: held.slice(-3).reverse().map(({ day, topic }) => [`${day} grudnia`, topic] as const) }];
  }),
) as Record<StudentKey, { topics: [string, TopicState][]; note: string; next: string; lessons: number; sum: number; history: (readonly [string, string])[] }>;

/** "2 630 zł", with spaces that don't break. */
export const zl = (amount: number) => `${String(amount).replace(/\B(?=(\d{3})+$)/g, "\u00a0")}\u00a0zł`;

export type Material = { name: string; kind: "Notatka" | "Zadania" | "Quiz" | "Arkusz"; subject: SubjectKey; own: boolean };
export const KIND_ICON: Record<Material["kind"], IconComponent> = { Notatka: NotebookPen, Zadania: ListChecks, Quiz: ClipboardList, Arkusz: FileText };
export const MATERIALS: Material[] = [
  { name: "Inwokacja, notatki", kind: "Notatka", subject: "polish", own: true },
  { name: "Trójkąty prostokątne", kind: "Zadania", subject: "math", own: false },
  { name: "Wzór listu", kind: "Notatka", subject: "english", own: true },
  { name: "Arkusz E8, 2025", kind: "Arkusz", subject: "math", own: false },
  { name: "Środki stylistyczne", kind: "Quiz", subject: "polish", own: true },
  { name: "Strona bierna", kind: "Zadania", subject: "english", own: false },
  { name: "Funkcja kwadratowa", kind: "Zadania", subject: "math", own: false },
  { name: "Wzory na pola figur", kind: "Notatka", subject: "math", own: true },
];
