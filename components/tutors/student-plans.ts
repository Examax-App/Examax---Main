import type { StudentKey } from "@/components/tutors/data";

/* The three plans on /tutors: a student's topics in the tutor's order, with the lessons each takes and which were held. */

export type Topic = { id: string; name: string; /** One per lesson: held or not. */ lessons: boolean[] };
export type PlanKey = Extract<StudentKey, "maja" | "kacper" | "zuzanna">;
export const MOST_TOPICS = 10;
export const MOST_LESSONS = 5;

const plan = (who: PlanKey, topics: [name: string, lessons: number, held: number][]): Topic[] =>
  topics.map(([name, lessons, held], index) => ({ id: `${who}-${index}`, name, lessons: Array.from({ length: lessons }, (_, lesson) => lesson < held) }));

export const PLANS: Record<PlanKey, Topic[]> = {
  maja: plan("maja", [
    ["Części mowy", 2, 2],
    ["Składnia", 2, 2],
    ["Interpunkcja", 3, 3],
    ["Środki stylistyczne", 2, 2],
    ["Pan Tadeusz", 4, 2],
    ["Rozprawka", 4, 1],
    ["Opowiadanie", 4, 0],
    ["Próbny egzamin", 4, 0],
  ]),
  kacper: plan("kacper", [
    ["Ułamki", 2, 2],
    ["Procenty", 4, 4],
    ["Pola i obwody figur", 3, 3],
    ["Twierdzenie Pitagorasa", 3, 2],
    ["Potęgi i pierwiastki", 3, 0],
    ["Układ współrzędnych", 2, 0],
    ["Statystyka opisowa", 2, 0],
    ["Próbny egzamin", 3, 0],
  ]),
  zuzanna: plan("zuzanna", [
    ["Czasowniki modalne", 2, 2],
    ["Okresy warunkowe", 3, 3],
    ["Strona bierna", 3, 3],
    ["Mowa zależna", 2, 2],
    ["List formalny", 3, 1],
    ["Opis ilustracji", 3, 1],
    ["E-mail", 2, 0],
    ["Próbna rozmowa", 3, 0],
  ]),
};

/** Whose progress it is, and the lessons held by the 1st and the 15th of each month since September. December's agree with the calendar (data.ts). */
export const PROGRESS: Record<PlanKey, { title: string; held: number[] }> = {
  maja: { title: "Postępy Mai", held: [0, 1, 1, 2, 3, 4, 5, 9] },
  kacper: { title: "Postępy Kacpra", held: [0, 0, 0, 1, 1, 2, 2, 7] },
  zuzanna: { title: "Postępy Zuzanny", held: [0, 0, 1, 2, 2, 3, 4, 9] },
};
export const SINCE = ["wrzesień", "październik", "listopad", "grudzień"];

export const moved = (topics: Topic[], id: string, to: number) => {
  const topic = topics.find((entry) => entry.id === id);
  if (!topic) return topics;
  const rest = topics.filter((entry) => entry.id !== id);
  return [...rest.slice(0, to), topic, ...rest.slice(to)];
};
export const ticked = (topics: Topic[], id: string, lesson: number) => topics.map((topic) => (topic.id === id ? { ...topic, lessons: topic.lessons.map((held, index) => (index === lesson ? !held : held)) } : topic));

/* ── The demonstration: a topic is typed in, two lessons get ticked, and it moves up. Once, about six seconds. ── */

const TYPED = "Frazeologia";
const PAN = PLANS.maja[4].id;
const added = [...PLANS.maja, { id: "maja-new", name: TYPED, lessons: [false, false] }];
const once = ticked(added, PAN, 2);
const twice = ticked(once, PAN, 3);
export const DEMO: { wait: number; topics: Topic[]; typed: string }[] = [
  { wait: 0, topics: PLANS.maja, typed: "" },
  ...[...TYPED].map((_, index) => ({ wait: index ? 95 : 900, topics: PLANS.maja, typed: TYPED.slice(0, index + 1) })),
  { wait: 450, topics: added, typed: "" },
  { wait: 1000, topics: once, typed: "" },
  { wait: 700, topics: twice, typed: "" },
  { wait: 1100, topics: moved(twice, "maja-new", 5), typed: "" },
];
