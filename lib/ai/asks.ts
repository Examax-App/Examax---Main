import type { RoadmapBlock } from "@/lib/ai/context";
import type { Course } from "@/lib/ai/course";
import { ASK_TOOL, type AskKind } from "@/lib/ai/permission";
import type { Outcome, RoadmapProposal, TutorAsk } from "@/lib/ai/tools.server";
import { CHAPTER_BY_ID, TOPICS } from "@/lib/dashboard/curriculum";

/*
 * The two lines only the model reads about permissions (AI-core item 0): what the student answered in the pane, and the
 * order to open the pane after a question written in text. Neither is stored or shown.
 */

const nameOf = (key: string) => TOPICS[key]?.name ?? CHAPTER_BY_ID[key]?.name ?? key;

/** A change's keys (one `key` in a row saved before 20 Dec 2026). */
const keysOf = (proposal: RoadmapProposal) => ("keys" in proposal ? proposal.keys : [proposal.key]);

/** What was asked, in a few words. */
function subjectOf(ask: TutorAsk) {
  if (ask.type === "history") return "dostęp do mojej historii nauki";
  if (ask.type === "memory") return `notatka „${ask.text}”`;
  if (ask.type === "roadmap") return `zmiana w roadmapie (${ask.proposal.change}: ${keysOf(ask.proposal).map(nameOf).join(", ")})`;
  if (ask.type === "simulation") return `symulacja „${ask.proposal.title}”`;
  if (ask.type === "course") return `kurs „${ask.proposal.title}”`;
  return `trening (${ask.proposal.topicKeys.map(nameOf).join(", ") || ask.proposal.subject}, ${ask.proposal.count} zadań)`;
}

const DONE: Record<TutorAsk["type"], string> = {
  history: "Historia jest w kontekście.",
  create_practice: "Trening jest już układany i czeka na karcie.",
  roadmap: "Roadmapa jest już zmieniona.",
  memory: "Notatka jest zapisana.",
  simulation: "Uczeń ma otwarte okno startu tego arkusza i sam włącza zegar.",
  course: "Kurs jest na karcie; uczeń otwiera kroki po kolei, a wyjaśnienie kroku powstaje po otwarciu.",
};

/** One request and what came of it; `saved`: false when Pamięć AI had no room for an allowed note; `problem`: why an allowed simulation can't start. */
export type Answered = { ask: TutorAsk; state: "done" | "declined"; saved?: boolean; problem?: string };

/** The student's answers in the pane, as the one message the tutor goes on from: every request of the reply at once. */
export function answerNote(answers: Answered[]) {
  const lines = answers.map(({ ask, state, saved = true, problem }) => {
    if (state === "declined") return `Przycisk „Nie teraz”: ${subjectOf(ask)}. Pomagaj dalej bez tego i nie pytaj o to ponownie.`;
    if (problem) return `Przycisk „Zezwól”: ${subjectOf(ask)}. Nie można jej zacząć: ${problem} Powiedz o tym jednym zdaniem.`;
    if (!saved) return `Przycisk „Zezwól”: ${subjectOf(ask)}. Pamięć jest pełna, więc notatki nie zapisano. Powiedz o tym jednym zdaniem.`;
    return `Przycisk „Zezwól”: ${subjectOf(ask)}. ${DONE[ask.type]}`;
  });
  return `(${lines.join(" ")} Zrób teraz to, co zostało z mojej prośby; jeśli nic nie zostało, napisz jedno krótkie zdanie, co dalej.)`;
}

/**
 * After "Zezwól" on a course there is nothing left to work out (AI-REAL item 10): the app's own words, with no call.
 * Null when the tutor has something to go on with: no course was allowed, or its history was.
 */
export function courseLine(answers: Answered[]): string | null {
  const course = answers.find(({ ask, state }) => ask.type === "course" && state === "done")?.ask;
  if (course?.type !== "course" || answers.some(({ ask }) => ask.type === "history")) return null;
  const full = answers.some(({ ask, state, saved = true }) => ask.type === "memory" && state === "done" && !saved);
  return `Kurs „${course.proposal.title}” jest gotowy. Zacznij od kroku „${course.proposal.steps[0].title}”.${full ? " Pamięć AI jest pełna, więc notatka się nie zapisała." : ""}`;
}

/** What the tutor writes before a course's pane, which the app opens itself: the overview and nothing about the course. */
export const OVERVIEW_NOTE =
  "(Napisz teraz tylko przegląd, łącznie do 200 słów: po kolei każdy temat, o który proszę: co to jest, najważniejsza zasada, krótki przykład z wynikiem. O kursie, krokach, roadmapie, testach i zgodzie nie piszesz: pokaże je aplikacja. O nic nie pytasz, chyba że nie wiadomo, o który temat chodzi.)";

/**
 * A course's step, opened for the first time (AI-TEACH item 3): what the student's "Krok 2: …" means to the tutor.
 * `n` counts from 0; `words` is set when the last try was cut by the plan's ceiling.
 */
export function stepNote(course: Course, n: number, words: number | null = null) {
  const step = course.steps[n];
  const others = course.steps.filter((_, at) => at !== n).map((other) => `„${other.title}”`);
  return [
    `(Uczeń otwiera krok ${n + 1} z ${course.steps.length} kursu „${course.title}”, temat ${course.topic.key}: „${step.title}”.`,
    ` ${step.mixed ? "Napisz krótko" : "Wyjaśnij teraz w całości tylko ten krok"}: ${step.about.replace(/\.$/, "")}.`,
    others.length ? ` Pozostałe kroki mają własne wyjaśnienia: ${others.join(", ")}.` : "",
    words ? ` Poprzednia wersja się nie zmieściła: napisz najwyżej ${words} słów, najpierw jeden przykład do wyniku, reszta tylko, jeśli się zmieści.` : "",
    ` Pod wyjaśnieniem czeka ${step.tasks.length === 5 ? "5 zadań" : `${step.tasks.length} zadania`} CKE z tematu „${step.name ?? course.topic.name}”, więc nie układasz zadań do rozwiązania i nie proponujesz treningu ani następnego kroku.)`,
  ].join("");
}

const words = (text: string) => new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 5)));

/**
 * The order to call one tool now: the roadmap's keys the talk names (the tools take names too, so a few are enough), and
 * what was wrong with the call before.
 */
export function forceNote(kind: AskKind, roadmap: RoadmapBlock | null, talk: string, last?: Outcome) {
  const said = words(talk);
  const topics = (roadmap?.chapters ?? []).flatMap((chapter) => [{ key: chapter.key, name: `dział ${chapter.name}` }, ...chapter.topics]);
  const near = (name: string) => [...words(name)].filter((word) => said.has(word)).length;
  const list = topics
    .map((topic) => ({ ...topic, score: near(topic.name) }))
    .filter((topic) => topic.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((topic) => `${topic.key} = ${topic.name}`);
  return [`(Nie pytaj o zgodę w tekście. Wywołaj teraz narzędzie ${ASK_TOOL[kind]}; aplikacja sama zapyta ucznia.`, last?.problem ? ` Poprzednie wywołanie odrzucono: ${last.problem}` : "", last?.near?.length ? ` near: ${last.near.map((topic) => `${topic.key} = ${topic.name}`).join("; ")}.` : "", list.length ? ` Klucze: ${list.join("; ")}.` : "", ")"].join("");
}
