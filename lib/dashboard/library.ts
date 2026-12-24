import { BookOpen, Repeat, ScanSearch, SpellCheck, Timer, Trophy, Zap } from "lucide-react";
import { SUBJECT_DATA } from "@/lib/dashboard/curriculum";
import type { IconComponent } from "@/lib/icon";
import type { Difficulty, PracticeMode, SubjectId } from "@/lib/dashboard/types";

/*
 * Everything on Trening's library page
 * (components/dashboard/views/TrainingLibraryView.tsx), top to bottom:
 * the featured slides, the categories and the trainings.
 *
 * PLACEHOLDER SET: the slides and trainings are written to try the page out.
 * Add, remove or reorder entries freely. A slide or a training opens a short
 * preview with "Rozpocznij" before anything starts. The page drops entries
 * whose subject the student's exam profile leaves out, or whose topics are
 * all outside their exam, and caps `count` at the plan's practice limit.
 */

/** What a slide or a training starts. */
export type TrainingSpec = {
  /** "diagnostic": the diagnostic quiz, a cross-section of every subject on the roadmap. */
  kind?: "diagnostic";
  /** Omitted: the student's first subject. */
  subject?: SubjectId;
  /** Topic names within the subject, as the curriculum spells them. Omitted: a mix of the whole roadmap. */
  topics?: string[];
  mode: PracticeMode;
  count: number;
  /** Omitted: the student's preferred difficulty from Settings. */
  difficulty?: Difficulty;
};

/* ── Featured ────────────────────────────────────────────────────────────── */

/** The picture each slide is drawn with, in TrainingLibraryArt.tsx. */
export type FeaturedArt = "diagnostic" | "functions" | "percent" | "poetry" | "conditionals";

export type FeaturedTraining = TrainingSpec & {
  id: string;
  title: string;
  /** Two lines at most. */
  description: string;
  art: FeaturedArt;
};

export const FEATURED: FeaturedTraining[] = [
  {
    id: "diagnostic",
    kind: "diagnostic",
    title: "Zacznij od quizu diagnostycznego",
    description: "Krótkie zadania z każdego działu przedmiotu. Po nich roadmapa wie, od czego zacząć.",
    art: "diagnostic",
    mode: "test",
    count: 12,
  },
  {
    id: "functions",
    title: "Funkcje",
    description: "Od odczytywania wartości z wykresu po parabolę i jej wierzchołek.",
    art: "functions",
    subject: "math",
    topics: ["Pojęcie funkcji", "Funkcja liniowa", "Funkcja kwadratowa", "Przekształcenia wykresów"],
    mode: "learning",
    count: 10,
  },
  {
    id: "percent",
    title: "Procenty w zadaniach z treścią",
    description: "Podwyżki, obniżki i punkty procentowe. Wracają na każdym poziomie egzaminu.",
    art: "percent",
    subject: "math",
    topics: ["Procenty"],
    mode: "learning",
    count: 8,
  },
  {
    id: "stylistic-devices",
    title: "Środki stylistyczne",
    description: "Metafora, epitet, porównanie. Rozpoznaj je we fragmencie wiersza i nazwij, po co poeta ich użył.",
    art: "poetry",
    subject: "polish",
    topics: ["Środki stylistyczne", "Budowa wiersza"],
    mode: "learning",
    count: 8,
  },
  {
    id: "conditionals",
    title: "Okresy warunkowe",
    description: "First i second conditional w transformacjach zdań. Krótki zestaw, po którym przestaną się mylić.",
    art: "conditionals",
    subject: "english",
    topics: ["Okresy warunkowe", "Środki językowe"],
    mode: "learning",
    count: 8,
  },
];

/* ── Categories ──────────────────────────────────────────────────────────── */

export type LibraryCategoryId = "diagnosis" | "math" | "polish" | "english" | "review" | "mock" | "quick" | "challenge" | "readings" | "vocabulary";

export type LibraryCategory = { id: LibraryCategoryId; label: string; icon: IconComponent };

/** The ten boxes under "Kategorie", in display order. A box narrows "Treningi" to its entries. */
export const CATEGORIES: LibraryCategory[] = [
  { id: "diagnosis", label: "Diagnoza", icon: ScanSearch },
  { id: "math", label: "Matematyka", icon: SUBJECT_DATA.math.icon },
  { id: "polish", label: "Polski", icon: SUBJECT_DATA.polish.icon },
  { id: "english", label: "Angielski", icon: SUBJECT_DATA.english.icon },
  { id: "review", label: "Powtórki", icon: Repeat },
  { id: "mock", label: "Próbne testy", icon: Timer },
  { id: "quick", label: "Na szybko", icon: Zap },
  { id: "challenge", label: "Wyzwania", icon: Trophy },
  { id: "readings", label: "Lektury", icon: BookOpen },
  { id: "vocabulary", label: "Słownictwo", icon: SpellCheck },
];

/** The subject a category belongs to, if any: its tile shows only for a profile with that subject (Lektury with Polish, Słownictwo with English). */
const CATEGORY_SUBJECT: Partial<Record<LibraryCategoryId, SubjectId>> = { math: "math", polish: "polish", readings: "polish", english: "english", vocabulary: "english" };

/** The categories that fit a profile's subjects. */
export function categoriesFor(subjects: SubjectId[]) {
  return CATEGORIES.filter((category) => {
    const subject = CATEGORY_SUBJECT[category.id];
    return !subject || subjects.includes(subject);
  });
}

/* ── Trainings ───────────────────────────────────────────────────────────── */

export type LibraryItem = TrainingSpec & {
  id: string;
  title: string;
  /** Two lines at most on the card; the preview shows it whole. */
  description: string;
  categories: LibraryCategoryId[];
};

export const LIBRARY: LibraryItem[] = [
  {
    id: "diagnostic",
    kind: "diagnostic",
    title: "Quiz diagnostyczny",
    description: "Przekrój materiału: po jednym zadaniu z kolejnych tematów. Po nim rekomendacje i roadmapa wiedzą, od czego zacząć.",
    categories: ["diagnosis", "quick"],
    mode: "test",
    count: 12,
  },
  {
    id: "short-multiplication",
    title: "Wzory skróconego mnożenia",
    description: "Kwadrat sumy, kwadrat różnicy i różnica kwadratów: najpierw w prostych przekształceniach, potem w zadaniach maturalnych.",
    categories: ["math"],
    subject: "math",
    topics: ["Wzory skróconego mnożenia", "Wyrażenia algebraiczne"],
    mode: "learning",
    count: 10,
  },
  {
    id: "present-perfect",
    title: "Present Perfect czy Past Simple?",
    description: "Dwa czasy, które najczęściej się mylą. Zdania z luką i transformacje, jak w części ze środków językowych.",
    categories: ["english", "quick"],
    subject: "english",
    topics: ["Present Perfect", "Past Simple i Continuous"],
    mode: "learning",
    count: 8,
  },
];
