import { BadgePercent, BookOpen, ChartNoAxesColumn, Equal, FileText, Gauge, Hash, ListOrdered, MousePointerClick, PencilLine, RefreshCcw, Route, Timer, TrendingUp, Variable, Dices } from "lucide-react";
import type { NavGroup } from "@/components/hero-film/kit";

/*
 * The short's fixture — every name, figure and chart point on screen, so two
 * scenes can never disagree about the same learner: the diagnostic finds
 * Funkcje, prawdopodobieństwo and ciągi weak, the roadmap puts them first,
 * the agent plans sessions on them, and the simulation report counts them.
 *
 * PLACEHOLDER DATA — the learner and her figures are illustrative. The
 * sections are the maths curriculum's own (components/subjects/data/math.ts),
 * the task and the sitting are CKE's (components/simulation/sitting.ts), and
 * the sidebar is the dashboard's (lib/dashboard/nav.ts).
 */

/** The dashboard's Nauka sidebar, row for row (lib/dashboard/nav.ts), with its icons (components/dashboard/NavIcon.tsx). */
export const NAV: NavGroup[] = [
  {
    heading: "",
    items: [
      { label: "Start", icon: Gauge },
      { label: "Trening", icon: PencilLine },
      { label: "Roadmapa", icon: Route },
      { label: "Powtórki", icon: RefreshCcw, badge: 3 },
    ],
  },
  {
    heading: "Wgląd",
    items: [
      { label: "Postępy", icon: ChartNoAxesColumn },
      { label: "Aktywność", icon: MousePointerClick },
      { label: "Symulacje", icon: Timer },
    ],
  },
  {
    heading: "Biblioteka",
    items: [
      { label: "Przedmioty", icon: BookOpen },
      { label: "Arkusze CKE", icon: FileText },
    ],
  },
];

/** The rows the dashboard scene's pointer skims, top to bottom. */
export const NAV_SKIM = ["Trening", "Roadmapa", "Powtórki", "Postępy", "Aktywność", "Symulacje", "Przedmioty", "Arkusze CKE"];

export const START = {
  readiness: { from: " 0%", to: "68%" },
  /** Readiness over the last 30 days, 0–1. */
  curve: [0.22, 0.24, 0.23, 0.3, 0.32, 0.31, 0.36, 0.4, 0.38, 0.42, 0.47, 0.45, 0.5, 0.53, 0.52, 0.57, 0.6, 0.58, 0.63, 0.68],
  today: [
    { label: "Powtórka: Procenty", meta: "4 zadania" },
    { label: "Funkcje · lekcja 2", meta: "15 min" },
    { label: "Sesja z Trenerem matury", meta: "18:00" },
  ],
  subjects: [
    { label: "Matematyka", value: 68 },
    { label: "Język polski", value: 54 },
    { label: "Język angielski", value: 81 },
  ],
  streak: "12 dni",
  daysLeft: "203 dni",
};

/** What the diagnostic quiz finds, per curriculum section: weak first. */
export const DIAGNOSTIC = {
  questions: 20,
  minutes: 15,
  /** Right (1) or wrong (0) for each of the twenty questions, in order. */
  answers: [1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1],
  score: "70%",
  weak: [
    { label: "Funkcje", value: 38 },
    { label: "Prawdopodobieństwo", value: 41 },
    { label: "Ciągi", value: 45 },
  ],
  strong: [
    { label: "Liczby i działania", value: 86 },
    { label: "Wyrażenia algebraiczne", value: 78 },
  ],
};

/** The roadmap's sections, in curriculum order; `to` is where each ends up once the weak ones move first. */
export const ROADMAP = {
  stats: [
    { label: "Opanowane tematy", value: "12 z 36" },
    { label: "Do egzaminu", value: START.daysLeft },
  ],
  sections: [
    { label: "Liczby i działania", topics: "4 tematy", icon: Hash, value: 86, to: 3, weak: false },
    { label: "Wyrażenia algebraiczne", topics: "4 tematy", icon: Variable, value: 78, to: 4, weak: false },
    { label: "Równania i nierówności", topics: "4 tematy", icon: Equal, value: 64, to: 5, weak: false },
    { label: "Funkcje", topics: "5 tematów", icon: TrendingUp, value: 38, to: 0, weak: true },
    { label: "Ciągi", topics: "3 tematy", icon: ListOrdered, value: 45, to: 2, weak: true },
    { label: "Prawdopodobieństwo", topics: "3 tematy", icon: Dices, value: 41, to: 1, weak: true },
  ],
  week: { label: "Plan na ten tydzień", meta: "5 sesji · 3 h 20 min" },
};

export const AGENT = {
  name: "Trener matury",
  brief: "Ćwiczy ze mną zadania z matury i sprawdza moje rozwiązania.",
  face: "flower" as const,
  color: "#f472b6",
  routine: { days: ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"], on: ["Pn", "Śr", "Pt"], time: "18:00", length: "45 min" },
};

/** Readiness through the school year, as on the progress chart: the same learner, later on. */
export const PROGRESS = {
  icon: BadgePercent,
  mastered: { from: "12", to: "24" },
};
