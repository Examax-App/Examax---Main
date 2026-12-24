import { Calculator, FileText, Flame, Headphones, Repeat, ScanSearch, Trophy } from "lucide-react";
import type { Accent } from "@/components/ui/FeaturePill";
import { allQuestions } from "@/lib/dashboard/bank";
import { topicsCount } from "@/lib/dashboard/content";
import { CHAPTERS, SUBJECT_DATA, inScope } from "@/lib/dashboard/curriculum";
import type { LibraryCategoryId, TrainingSpec } from "@/lib/dashboard/library";
import type { ExamProfile, ExamTag, PracticeMode } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";

/*
 * Odkrywaj — Trening's marketplace (/dashboard/training/discover, dub's
 * program list, categories.png): every prebuilt training the student can
 * browse, filter and start.
 *
 * Built, not written: one training per curriculum chapter that the question
 * bank has tasks for (so nothing in the list starts empty), each with its
 * chapter's own icon, its exam levels and its categories. A few specials
 * written by hand sit in front: the diagnostic quiz, a warm-up, the mistake
 * review, a mock test per subject and a challenge.
 */

export type CatalogLevel = "e8" | "basic" | "extended";

export const LEVEL_LABEL: Record<CatalogLevel, string> = { e8: "Ósma klasa", basic: "Matura podstawowa", extended: "Matura rozszerzona" };

/** An entry's levels in a few words, short enough for a card's fact line. */
export function levelSummary(levels: CatalogLevel[]): string {
  if (levels.length === 3) return "Wszystkie";
  if (levels.length === 1) return { e8: "Ósma klasa", basic: "Podstawa", extended: "Rozszerzenie" }[levels[0]];
  if (!levels.includes("e8")) return "Matura";
  return levels.includes("basic") ? "E8 i matura" : "E8 i rozszerzenie";
}

const LEVEL_OF: Partial<Record<ExamTag, CatalogLevel>> = { e8: "e8", mp: "basic", mr: "extended" };

export const MODE_FILTER_LABEL: Record<PracticeMode, string> = { learning: "Nauka", test: "Test", review: "Powtórka" };

/** The card's round mark: a training's own icon, on black (the specials) or on its subject's tint (the chapters). */
export type CatalogMark = { icon: IconComponent; tone: "ink" } | { icon: IconComponent; tone: "tint"; accent: Accent };

export type CatalogItem = TrainingSpec & {
  id: string;
  title: string;
  description: string;
  categories: LibraryCategoryId[];
  levels: CatalogLevel[];
  mark: CatalogMark;
};

const ALL_LEVELS: CatalogLevel[] = ["e8", "basic", "extended"];

const SPECIALS: CatalogItem[] = [
  {
    id: "diagnostic",
    kind: "diagnostic",
    title: "Quiz diagnostyczny",
    description: "Po jednym zadaniu z kolejnych tematów. Po nim rekomendacje i roadmapa wiedzą, od czego zacząć.",
    categories: ["diagnosis", "quick"],
    levels: ALL_LEVELS,
    mark: { icon: ScanSearch, tone: "ink" },
    mode: "test",
    count: 12,
  },
  {
    id: "warm-up",
    title: "Szybka rozgrzewka",
    description: "Pięć łatwych zadań z Twojej roadmapy na dobry początek nauki.",
    categories: ["quick"],
    levels: ALL_LEVELS,
    mark: { icon: Flame, tone: "ink" },
    mode: "learning",
    count: 5,
    difficulty: "easy",
  },
  {
    id: "mistakes",
    title: "Powtórka błędów",
    description: "Najpierw zadania podobne do tych, w których ostatnio zdarzyła się pomyłka.",
    categories: ["review"],
    levels: ALL_LEVELS,
    mark: { icon: Repeat, tone: "ink" },
    // Topics with recent mistakes, picked fresh: a practice that counts toward the daily limits, not a verified review (2026-11-20).
    mode: "learning",
    count: 10,
  },
  {
    id: "mock-math",
    title: "Próbny test z matematyki",
    description: "Piętnaście zadań w trybie testu, bez podpowiedzi, z całej roadmapy matematyki.",
    categories: ["mock", "math"],
    levels: ALL_LEVELS,
    mark: { icon: Calculator, tone: "ink" },
    subject: "math",
    mode: "test",
    count: 15,
  },
  {
    id: "mock-polish",
    title: "Próbny test z polskiego",
    description: "Czytanie, język i literatura w jednym teście, bez podpowiedzi.",
    categories: ["mock", "polish"],
    levels: ALL_LEVELS,
    mark: { icon: FileText, tone: "ink" },
    subject: "polish",
    mode: "test",
    count: 15,
  },
  {
    id: "mock-english",
    title: "Próbny test z angielskiego",
    description: "Gramatyka, słownictwo i rozumienie tekstów w trybie testu.",
    categories: ["mock", "english"],
    levels: ALL_LEVELS,
    mark: { icon: Headphones, tone: "ink" },
    subject: "english",
    mode: "test",
    count: 15,
  },
  {
    id: "challenge-math",
    title: "Wyzwanie z matematyki",
    description: "Trudniejsze zadania dla tych, którzy chcą sprawdzić swoje granice.",
    categories: ["challenge", "math"],
    levels: ["basic", "extended"],
    mark: { icon: Trophy, tone: "ink" },
    subject: "math",
    mode: "learning",
    count: 8,
    difficulty: "hard",
  },
];

/** Chapters that also count as readings or vocabulary. */
const EXTRA_CATEGORY: Record<string, LibraryCategoryId> = { "polish:Lektury": "readings", "polish:Epoki literackie": "readings", "english:Słownictwo": "vocabulary" };

function chapterItems(): CatalogItem[] {
  const covered = new Set(allQuestions().map((question) => question.topicId));
  return CHAPTERS.filter((chapter) => chapter.topics.some((topic) => covered.has(topic.id))).map((chapter) => {
    const levels = ALL_LEVELS.filter((level) => chapter.topics.some((topic) => topic.exams.some((tag) => LEVEL_OF[tag] === level)));
    const names = chapter.topics.map((topic) => topic.name);
    const rest = names.length - 3;
    const extra = EXTRA_CATEGORY[`${chapter.subject}:${chapter.name}`];
    const categories: LibraryCategoryId[] = [chapter.subject, ...(extra ? [extra] : []), ...(levels.length === 1 && levels[0] === "extended" ? (["challenge"] as const) : [])];
    return {
      id: `chapter-${chapter.id}`,
      title: chapter.name,
      description: `${names.slice(0, 3).join(", ")}${rest > 0 ? ` i jeszcze ${topicsCount(rest)}` : ""}.`,
      categories,
      levels,
      mark: { icon: chapter.icon, tone: "tint", accent: SUBJECT_DATA[chapter.subject].accent },
      subject: chapter.subject,
      topics: names,
      mode: "learning",
      count: Math.min(12, Math.max(6, names.length * 2)),
    };
  });
}

export const CATALOG: CatalogItem[] = [...SPECIALS, ...chapterItems()];

/** Whether an entry is part of the student's own exam: the specials always are; a chapter when one of its topics is. */
export function inExam(item: CatalogItem, profile: ExamProfile) {
  if (!item.topics?.length) return true;
  return item.topics.some((name) => {
    const chapter = CHAPTERS.find((candidate) => candidate.subject === item.subject && candidate.topics.some((topic) => topic.name === name));
    const topic = chapter?.topics.find((candidate) => candidate.name === name);
    return !!topic && inScope(topic, profile);
  });
}

/** The entries for the student's subjects (others' subjects never show). */
export function catalogFor(profile: ExamProfile): CatalogItem[] {
  return CATALOG.filter((item) => !item.subject || profile.subjects.includes(item.subject));
}

/* ── Filters and sort ────────────────────────────────────────────────────── */

export type CatalogSort = "recommended" | "short" | "long" | "az";

export const SORT_LABEL: Record<CatalogSort, string> = { recommended: "Polecane", short: "Najkrótsze", long: "Najdłuższe", az: "Nazwa A–Z" };

export type CatalogFilters = { categories: LibraryCategoryId[]; levels: CatalogLevel[]; modes: PracticeMode[]; query: string };

export function filterCatalog(items: CatalogItem[], filters: CatalogFilters): CatalogItem[] {
  const query = filters.query.trim().toLocaleLowerCase("pl");
  return items.filter(
    (item) =>
      (!filters.categories.length || item.categories.some((category) => filters.categories.includes(category))) &&
      (!filters.levels.length || item.levels.some((level) => filters.levels.includes(level))) &&
      (!filters.modes.length || filters.modes.includes(item.mode)) &&
      (!query || matchRank(item, query) !== null),
  );
}

/** How well an entry answers a search: its name first, then its topics, then its two lines; null when nothing matches. */
function matchRank(item: CatalogItem, query: string): number | null {
  const has = (text: string) => text.toLocaleLowerCase("pl").includes(query);
  if (has(item.title)) return 0;
  if ((item.topics ?? []).some(has)) return 1;
  if (has(item.description)) return 2;
  return null;
}

/** With a search, entries whose name matches come first, then a topic, then the description; within each, the order given. */
export function rankCatalog(items: CatalogItem[], query: string): CatalogItem[] {
  const text = query.trim().toLocaleLowerCase("pl");
  if (!text) return items;
  return items
    .map((item, index) => ({ item, index, rank: matchRank(item, text) ?? 3 }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}

/** "Polecane" keeps the student's own exam first, then the catalogue's order. */
export function sortCatalog(items: CatalogItem[], sort: CatalogSort, profile: ExamProfile): CatalogItem[] {
  const list = [...items];
  if (sort === "short") return list.sort((a, b) => a.count - b.count);
  if (sort === "long") return list.sort((a, b) => b.count - a.count);
  if (sort === "az") return list.sort((a, b) => a.title.localeCompare(b.title, "pl"));
  return list.sort((a, b) => Number(inExam(b, profile)) - Number(inExam(a, profile)));
}
