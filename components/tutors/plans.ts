/*
 * The price plans on /tutors: prices and limits are a draft of 30 Dec 2026. All of it is planned, not final, and the page says so.
 * How much AI a plan has is said in words, because tasks differ in size.
 * Nothing else reads them, neither lib/pricing.ts nor Stripe.
 */

export type PlanId = "free" | "pro" | "max" | "ultra";
/** What the slider counts. */
export type Unit = "students" | "lessons";
export type Feature = { name: string; icon: "calendar" | "board" | "homework" | "library" | "draft" | "money" | "summary" | "changes" | "help" | "move" | "early" };
export type TutorPlan = { id: PlanId; name: string; /** For a month. */ price: number; line: string; /** How much AI, in words. */ ai: string; heading: string; features: Feature[] } & Record<Unit, number>;

export const TUTOR_PLANS: TutorPlan[] = [
  {
    id: "free",
    name: "Free",
    price: 0,
    line: "Żeby sprawdzić, czy to dla Ciebie.",
    students: 2,
    lessons: 10,
    ai: "AI na próbę",
    heading: "W planie:",
    features: [
      { name: "Kalendarz i plan ucznia", icon: "calendar" },
      { name: "Wspólna tablica i jej zapis", icon: "board" },
      { name: "Własne prace domowe", icon: "homework" },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: 119,
    line: "Dla mniejszej liczby uczniów.",
    students: 15,
    lessons: 120,
    ai: "Podstawowy limit AI",
    heading: "Wszystko z Free oraz:",
    features: [
      { name: "Zadania i quizy z Examax", icon: "library" },
      { name: "Szkic pracy domowej od AI", icon: "draft" },
      { name: "Szacunek zarobków", icon: "money" },
    ],
  },
  {
    id: "max",
    name: "Max",
    price: 249,
    line: "Dla pełnego grafiku.",
    students: 40,
    lessons: 250,
    ai: "Wysoki limit AI",
    heading: "Wszystko z Pro oraz:",
    features: [
      { name: "Podsumowanie przed lekcją", icon: "summary" },
      { name: "Propozycje zmian w planie", icon: "changes" },
    ],
  },
  {
    id: "ultra",
    name: "Ultra",
    price: 499,
    line: "Dla największej liczby uczniów.",
    students: 100,
    lessons: 500,
    ai: "Najwyższy limit AI",
    heading: "Wszystko z Max oraz:",
    features: [
      { name: "Pierwszeństwo w pomocy", icon: "help" },
      { name: "Pomoc w przeniesieniu uczniów", icon: "move" },
      { name: "Wcześniejszy dostęp do nowości", icon: "early" },
    ],
  },
];
export const AI_COUNTS = "Krótka odpowiedź zużywa mniej, szkic całej pracy więcej.";

/** A year costs ten months. */
export const yearly = ({ price }: TutorPlan) => price * 10;
/** What a year saves against twelve months. */
export const saved = (plan: TutorPlan) => ({ amount: plan.price * 12 - yearly(plan), percent: Math.round((1 - yearly(plan) / (plan.price * 12)) * 100) });

/** Where the slider stops. */
export const STOPS: Record<Unit, number[]> = {
  students: [1, 2, 5, 10, 15, 20, 30, 40, 60, 80, 100],
  lessons: [5, 10, 40, 80, 120, 160, 200, 250, 300, 400, 500],
};
/** What the slider shows first. */
export const START: Record<Unit, number> = { students: 10, lessons: 80 };

/** The smallest plan that is enough, by its place in TUTOR_PLANS. */
export const fitting = (unit: Unit, count: number) => TUTOR_PLANS.findIndex((plan) => count <= plan[unit]);
/** The stops that belong to one plan: all the slider has on a phone. */
export const stopsOf = (unit: Unit, plan: number) => STOPS[unit].filter((stop) => fitting(unit, stop) === plan);

/** "1 uczeń", "20 uczniów", "200 lekcji". */
export const amount = (unit: Unit, count: number) => `${count} ${unit === "lessons" ? "lekcji" : count === 1 ? "uczeń" : "uczniów"}`;
/** "150 lekcji w miesiącu", "15 uczniów". */
export const limit = (unit: Unit, plan: TutorPlan) => amount(unit, plan[unit]) + (unit === "lessons" ? " w miesiącu" : "");

/** One line of the comparison: in every plan from `from` on, in the words `say` gives it. */
export type Compared = { name: string; from: PlanId; say?: (plan: TutorPlan) => string };
export const COMPARED: { heading: string; rows: Compared[] }[] = [
  {
    heading: "Limity",
    rows: [
      { name: "Uczniowie", from: "free", say: (plan) => limit("students", plan) },
      { name: "Lekcje", from: "free", say: (plan) => limit("lessons", plan) },
    ],
  },
  {
    heading: "Lekcje",
    rows: [
      { name: "Kalendarz i plan ucznia", from: "free" },
      { name: "Wspólna tablica i jej zapis", from: "free" },
      { name: "Szacunek zarobków", from: "pro" },
    ],
  },
  {
    heading: "Prace domowe",
    rows: [
      { name: "Własne prace domowe", from: "free" },
      { name: "Zadania i quizy z Examax", from: "pro" },
    ],
  },
  {
    heading: "AI",
    rows: [
      { name: "Limit AI", from: "free", say: (plan) => plan.ai },
      { name: "Szkic pracy domowej od AI", from: "pro" },
      { name: "Podsumowanie przed lekcją", from: "max" },
      { name: "Propozycje zmian w planie", from: "max" },
    ],
  },
  {
    heading: "Pomoc",
    rows: [
      { name: "Pierwszeństwo w pomocy", from: "ultra" },
      { name: "Pomoc w przeniesieniu uczniów", from: "ultra" },
      { name: "Wcześniejszy dostęp do nowości", from: "ultra" },
    ],
  },
];
