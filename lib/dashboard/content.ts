import { BookOpen, FileText, Languages, ScanSearch, Sigma, Sparkles } from "lucide-react";
import type { MenuOption, FilterGroup } from "@/components/dashboard/ui";

/*
 * What the dashboard's toolbars and lists offer: date ranges, filters and
 * the CKE papers. Shared here so two pages never word the same choice
 * differently.
 */

/** dub's date-range choices, in Polish. */
export const RANGES: MenuOption[] = [
  { value: "24h", label: "Ostatnie 24 godziny" },
  { value: "7d", label: "Ostatnie 7 dni" },
  { value: "30d", label: "Ostatnie 30 dni" },
  { value: "90d", label: "Ostatnie 3 miesiące" },
  { value: "all", label: "Od początku" },
];

const SUBJECT_FILTER: FilterGroup = {
  label: "Przedmiot",
  options: [
    { value: "math", label: "Matematyka", icon: Sigma },
    { value: "polish", label: "Język polski", icon: BookOpen },
    { value: "english", label: "Język angielski", icon: Languages },
  ],
};

const SOURCE_FILTER: FilterGroup = {
  label: "Źródło",
  options: [
    { value: "cke", label: "Arkusze CKE", icon: FileText },
    { value: "quiz", label: "Quizy od Korepetytora AI", icon: Sparkles },
    { value: "diagnostic", label: "Quiz diagnostyczny", icon: ScanSearch },
  ],
};

/** The filters a list of the student's work can be narrowed by. */
export const WORK_FILTERS: FilterGroup[] = [SUBJECT_FILTER, SOURCE_FILTER];

export const SUBJECT_FILTERS: FilterGroup[] = [SUBJECT_FILTER];

/** Ranges for charts drawn by day. */
export const DAY_RANGES: MenuOption[] = [
  { value: "7", label: "Ostatnie 7 dni" },
  { value: "30", label: "Ostatnie 30 dni" },
  { value: "90", label: "Ostatnie 3 miesiące" },
];

/** The Polish plural form for a count: `pluralWord(3, "dział", "działy", "działów")` → "działy". */
export function pluralWord(count: number, one: string, few: string, many: string) {
  const ones = count % 10;
  const tens = count % 100;
  if (count === 1) return one;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return few;
  return many;
}

/** The count with its word: "3 działy", "5 działów". */
export function plural(count: number, one: string, few: string, many: string) {
  return `${count} ${pluralWord(count, one, few, many)}`;
}

/** "1 zadanie", "3 zadania", "12 zadań". */
export const tasks = (count: number) => plural(count, "zadanie", "zadania", "zadań");

/** After "z" (and "/", read as "z"), the genitive: "z 1 zadania", "z 3 zadań", "z 12 zadań". */
export const ofTasks = (count: number) => `${count} ${count === 1 ? "zadania" : "zadań"}`;

/** "1 temat", "3 tematy", "12 tematów". */
export const topicsCount = (count: number) => plural(count, "temat", "tematy", "tematów");

/** "1 krok", "3 kroki", "5 kroków". */
export const stepsCount = (count: number) => plural(count, "krok", "kroki", "kroków");

/** "1 dzień", "3 dni". */
export const daysCount = (count: number) => `${count} ${count === 1 ? "dzień" : "dni"}`;
