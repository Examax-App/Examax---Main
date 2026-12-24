import type { BotAvatarType } from "bot-avatars";
import { allQuestions, getQuestion } from "@/lib/dashboard/bank";
import { CHAPTERS, OTHER_CHAPTER, SUBJECT_SHORT, TOPICS, addableTopics, chapterFor, inScope, roadmapTopics, type CurriculumTopic } from "@/lib/dashboard/curriculum";
import {
  DIFFICULTY_LABEL,
  MODE_LABEL,
  accuracyBetween,
  answerLog,
  chaptersFor,
  daySeries,
  mistakesByConcept,
  practiceLimit,
  readiness,
  recommendations,
  strengths,
  topicStatsMap,
  type AnswerRecord,
  type Recommendation,
  trainingLength,
} from "@/lib/dashboard/engine";
import { plural, tasks, topicsCount } from "@/lib/dashboard/content";
import { PAPER_BY_ID, paperTitle } from "@/lib/dashboard/papers";
import { PLAN_LIMITS, aiTrainingsThisMonth } from "@/lib/dashboard/plans";
import type { Agent, AgentPermission, AiTone, Chat, DashboardState, Difficulty, ExamProfile, PracticeConfig, PracticeMode, SimulationAttempt, SubjectId, TutorAction } from "@/lib/dashboard/types";

/*
 * Korepetytor AI, answered in the browser. PLACEHOLDER for the real model:
 * it reads the message for what the student wants — an explanation, a
 * practice, an analysis of their progress, a change to the roadmap, or
 * something to remember — and answers from the student's own records, so
 * the conversation behaves as fullPlatform.md §56–66 describe:
 *
 *   It guides, never solves (§3, rule 3): explanations end on the student's
 *   next move, and pasted tasks get a first step, not a result.
 *   It knows the context (§66): the exam, the roadmap, the weak topics and
 *   the recent mistakes.
 *   It asks first (§60): creating practice happens at once; marking,
 *   adding, removing or reordering roadmap topics and switching the exam
 *   profile wait for a yes.
 *   A custom agent may only do what its permissions allow.
 *   It shows its work: a reply lists the steps taken to reach it ("Czytam
 *   Twoje wyniki", "Układam trening"), as an agent's tool calls would.
 *   It speaks in the student's chosen tone (Korepetytor AI › Osobowość),
 *   or the agent's own, and leaves memory alone when it is switched off.
 *
 * Copy addresses the student without grammatical gender ("masz", "Twoje"),
 * since the dashboard does not know it.
 */

export type TutorReply = {
  text: string;
  action?: TutorAction;
  suggestions?: string[];
  /** What was looked at or done to reach this reply, in order. */
  steps?: string[];
  /** An explanation or an example — the only replies the chosen tone may open and close (never an analysis, a fallback or a confirmation). */
  voiced?: boolean;
};

const DIACRITICS: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };

export function normalize(text: string) {
  return text.toLowerCase().replace(/[ąćęłńóśźż]/g, (letter) => DIACRITICS[letter] ?? letter);
}

/** Word stems that point at a topic when its own name does not appear. */
const SYNONYMS: Array<[string, SubjectId, string]> = [
  ["ulamk", "math", "Ułamki zwykłe i dziesiętne"],
  ["pitagoras", "math", "Twierdzenie Pitagorasa"],
  ["kwadratow", "math", "Funkcja kwadratowa"],
  ["parabol", "math", "Funkcja kwadratowa"],
  ["delt", "math", "Nierówności kwadratowe"],
  ["procent", "math", "Procenty"],
  ["poteg", "math", "Potęgi i pierwiastki"],
  ["pierwiast", "math", "Potęgi i pierwiastki"],
  ["logarytm", "math", "Logarytmy"],
  ["arytmetyczn", "math", "Ciąg arytmetyczny"],
  ["geometryczn", "math", "Ciąg geometryczny"],
  ["sinus", "math", "Funkcje kąta ostrego"],
  ["cosinus", "math", "Funkcje kąta ostrego"],
  ["tangens", "math", "Funkcje kąta ostrego"],
  ["prawdopodob", "math", "Prawdopodobieństwo"],
  ["pochodn", "math", "Pochodna funkcji"],
  ["srednia", "math", "Statystyka opisowa"],
  ["median", "math", "Statystyka opisowa"],
  ["uklad rownan", "math", "Układy równań"],
  ["metafor", "polish", "Środki stylistyczne"],
  ["epitet", "polish", "Środki stylistyczne"],
  ["przecin", "polish", "Interpunkcja"],
  ["kochanowsk", "polish", "Renesans"],
  ["mickiewicz", "polish", "Romantyzm"],
  ["conditional", "english", "Okresy warunkowe"],
  ["passive", "english", "Strona bierna"],
  ["reported", "english", "Mowa zależna"],
  ["modal", "english", "Czasowniki modalne"],
];

const SUBJECT_STEMS: Array<[string, SubjectId]> = [
  ["matem", "math"],
  ["matm", "math"],
  ["polsk", "polish"],
  ["angiel", "english"],
  ["english", "english"],
];

function stems(name: string) {
  return normalize(name)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4)
    .map((word) => word.slice(0, Math.min(6, word.length - 1)));
}

/** The topic a message names, preferring the profile's own subjects. */
export function findTopic(text: string, profile: ExamProfile): CurriculumTopic | null {
  const message = normalize(text);
  let best: { topic: CurriculumTopic; score: number } | null = null;
  for (const topic of Object.values(TOPICS)) {
    const words = stems(topic.name);
    if (!words.length) continue;
    const hits = words.filter((stem) => message.includes(stem)).length;
    // Every word of the name has to be there ("ciąg geometryczny", not just "geometrii").
    if (hits < words.length) continue;
    const score = words.length + (profile.subjects.includes(topic.subject) ? 0.5 : 0);
    if (!best || score > best.score) best = { topic, score };
  }
  if (best) return best.topic;
  for (const [stem, subject, name] of SYNONYMS) {
    if (message.includes(stem)) return Object.values(TOPICS).find((topic) => topic.subject === subject && topic.name === name) ?? null;
  }
  return null;
}

function findChapter(text: string) {
  const message = normalize(text);
  // Four letters are enough for a chapter's stem ("ciągi" → "ciag"), matched as a word's start so it never lands inside another word.
  return CHAPTERS.find((chapter) => stems(chapter.name).some((stem) => stem.length >= 4 && new RegExp(`(^|[^a-z])${stem}`).test(message))) ?? null;
}

function findSubject(text: string): SubjectId | null {
  const message = normalize(text);
  return SUBJECT_STEMS.find(([stem]) => message.includes(stem))?.[1] ?? null;
}

function findDifficulty(text: string): Difficulty | null {
  const message = normalize(text);
  if (/latw|prost/.test(message)) return "easy";
  // No "Zaawansowany" level to pick (2026-11-16): asked for, it is the hardest one there is.
  if (/zaawans|rozszerz/.test(message)) return "hard";
  if (/trudn|ciezk/.test(message)) return "hard";
  if (/sredni/.test(message)) return "medium";
  if (/miesz|rozne poziomy/.test(message)) return "mixed";
  return null;
}

const PERMISSION_LABEL: Record<AgentPermission, string> = {
  explain: "tłumaczenia krok po kroku",
  check: "sprawdzania rozwiązań",
  test: "tworzenia zestawów ćwiczeń",
  pick: "dobierania zadań CKE",
  plan: "zmian w roadmapie",
  review: "pilnowania powtórek",
};

function allowed(agent: Agent | null, ...permissions: AgentPermission[]) {
  return !agent || permissions.some((permission) => agent.permissions.includes(permission));
}

function noPermission(agent: Agent, permission: AgentPermission): TutorReply {
  return {
    text: `Nie mam uprawnienia do ${PERMISSION_LABEL[permission]}. Możesz je włączyć w ustawieniach korepetytora „${agent.name}” albo zapytać Korepetytora AI.`,
    suggestions: ["Jak mi idzie?", "Wytłumacz mi temat"],
  };
}

/** The topic the conversation was last about, for follow-ups like "daj przykład". */
function lastTopic(chat: Chat, profile: ExamProfile): CurriculumTopic | null {
  for (let index = chat.messages.length - 1; index >= 0; index--) {
    const message = chat.messages[index];
    for (const { action } of message.actions ?? []) if ("topicId" in action) return TOPICS[action.topicId] ?? null;
    const topic = findTopic(message.text, profile);
    if (topic) return topic;
  }
  return null;
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/* ── Intents ─────────────────────────────────────────────────────────────── */

function explain(topic: CurriculumTopic, state: DashboardState): TutorReply {
  const sample = allQuestions().find((question) => question.topicId === topic.id);
  const style = state.settings.explanationStyle;
  const lines = [`**${topic.name}** — ${topic.description.charAt(0).toLowerCase()}${topic.description.slice(1)}`];
  if (topic.concepts.length > 1) lines.push(`Najważniejsze pojęcia: ${topic.concepts.join(", ")}.`);
  if (sample) {
    lines.push(`Weźmy przykład: ${sample.prompt}${sample.choices ? ` (${sample.choices.map((choice, index) => `${"ABCD"[index]}. ${choice}`).join("; ")})` : ""}`);
    if (style !== "short") lines.push(sample.ai);
    if (style === "steps") lines.push(`Pierwsze kroki:\n1. ${sample.hints[0]}\n2. ${sample.hints[1]}`);
    lines.push("Twój ruch: od czego zaczniesz? Napisz pierwszy krok, a sprawdzę go.");
  } else {
    lines.push("Od czego chcesz zacząć — od definicji, czy od przykładu?");
  }
  return { text: lines.join("\n\n"), suggestions: ["Daj podpowiedź", "Daj inny przykład", `Ułóż 5 zadań: ${topic.name}`], voiced: true };
}

function example(topic: CurriculumTopic): TutorReply {
  const pool = allQuestions().filter((question) => question.topicId === topic.id);
  if (!pool.length) return { text: `Nie mam jeszcze przykładowych zadań z tematu „${topic.name}”. Mogę za to opisać jego najważniejsze pojęcia.`, suggestions: [`Wytłumacz ${topic.name}`] };
  const question = getQuestion(`${pool[0].base}~${Math.floor(Math.random() * 30) + 1}`) ?? pool[0];
  return {
    text: `Spróbuj tego:\n\n${question.prompt}${question.choices ? `\n\n${question.choices.map((choice, index) => `${"ABCD"[index]}. ${choice}`).join("\n")}` : ""}\n\nNapisz, od czego zaczniesz — sprawdzimy pierwszy krok razem.`,
    suggestions: ["Daj podpowiedź", "Daj inny przykład"],
    voiced: true,
  };
}

function hint(chat: Chat, profile: ExamProfile): TutorReply {
  const topic = lastTopic(chat, profile);
  const question = topic ? allQuestions().find((candidate) => candidate.topicId === topic.id) : null;
  if (!question) return { text: "Przy którym zadaniu potrzebujesz podpowiedzi? Wklej jego treść albo nazwij temat." };
  return { text: `Podpowiedź: ${question.hints[0]}\n\nJeśli to za mało, napisz „więcej” — dam kolejną, ale nie od razu wynik.`, suggestions: ["Więcej", "Pokaż następny krok"] };
}

/** A pasted task: name the first move and ask for it, never the result. */
function guideTask(text: string): TutorReply | null {
  const message = normalize(text).replace(/\s+/g, "");
  if (/x(\^2|²)/.test(message) && message.includes("=")) {
    return { text: "To równanie kwadratowe. Zanim cokolwiek policzymy: jakie są tu współczynniki a, b i c?\n\nGdy je wypiszesz, następnym krokiem będzie wyróżnik Δ = b² − 4ac. Napisz, ile Ci wychodzi — sprawdzę.", suggestions: ["Nie wiem, co to współczynniki", "Daj podpowiedź"] };
  }
  if (/x(\^2|²)/.test(message) && /[<>≤≥]/.test(message)) {
    return { text: "Nierówność kwadratową rozwiązuje się w trzech ruchach: miejsca zerowe, szkic paraboli, odczytanie przedziału. Zacznijmy od pierwszego — jakie są miejsca zerowe tego trójmianu?" };
  }
  if (/\d+%/.test(message)) {
    return { text: "Procenty najłatwiej liczyć od 1% albo 10% liczby. Ile wynosi 10% liczby z tego zadania? Od tego zbudujemy resztę." };
  }
  if (/\d/.test(message) && message.includes("=") && /x/.test(message)) {
    return { text: "Zacznij od uporządkowania równania: wyrazy z x na jedną stronę, liczby na drugą. Jak wygląda równanie po tym kroku?" };
  }
  return null;
}

/**
 * Reads a practice request — "mam 30 minut, ułóż trening z moich
 * najsłabszych tematów z matematyki" — into a configuration (§15): the
 * subject, the topics (named, or the weakest), the length (from a count or
 * from minutes, capped by the plan), the difficulty and the mode.
 */
/** About how long one task takes, for every "N zadań · około M min" in the panel. */
export const MINUTES_PER_TASK = 2.5;

export function practiceFromText(text: string, state: DashboardState, profile: ExamProfile, chat?: Chat, previous?: PracticeConfig) {
  const message = normalize(text);
  const stats = topicStatsMap(state, profile);
  const covered = new Set(allQuestions().map((question) => question.topicId));
  const mixed = /miesz|wszystk|rozne|caly przedmiot/.test(message);
  // A request that names no topic follows the conversation (§66): "ułóż mi trening" after talking about Procenty means Procenty.
  const named = findTopic(text, profile);
  const recalled = !named && !mixed && chat ? lastTopic(chat, profile) : null;
  const topic = named ?? (recalled && covered.has(recalled.id) ? recalled : null);
  const subject = topic?.subject ?? findSubject(text) ?? profile.subjects[0] ?? "math";
  let topicIds: string[] = [];
  let title = topic?.name ?? "Trening mieszany";
  let weakest = false;
  // Nothing named and nothing to follow: the weakest topics rather than everything, unless a mix was asked for.
  const fallback = !topic && !mixed && !/slab|najslab|bled/.test(message);
  if (/slab|najslab|bled/.test(message) || fallback) {
    const weak = strengths(stats).weak.filter((entry) => TOPICS[entry.topicId]?.subject === subject).slice(0, 3);
    topicIds = weak.map((entry) => entry.topicId);
    title = weak.length === 1 ? (TOPICS[weak[0].topicId]?.name ?? title) : weak.length ? "Najsłabsze tematy" : title;
    weakest = weak.length > 0;
  } else if (topic && covered.has(topic.id)) topicIds = [topic.id];

  const limit = practiceLimit(state);
  const explicit = message.match(/(\d+)\s*(pyta|zada|cwicz|przyklad|question)/);
  const minutes = message.match(/(\d+)\s*min/);
  // One time model everywhere: about 2.5 minutes a task, as the start popup counts ("10 zadań · około 25 min").
  let count = explicit ? Number(explicit[1]) : minutes ? Math.round(Number(minutes[1]) / MINUTES_PER_TASK) : trainingLength(state);
  const capped = count > limit;
  count = Math.max(3, Math.min(count, limit));
  const mode: PracticeMode = /test|sprawdzian|egzamin/.test(message) ? "test" : /powtor|bled/.test(message) ? "review" : "learning";
  const config: PracticeConfig = { title, subject, topicIds, difficulty: findDifficulty(text) ?? state.settings.difficulty, mode, count };
  if (previous) return { config: refine(previous, config, message, { scoped: !!named || !!findSubject(text) || mixed || /slab|najslab|bled/.test(message), sized: !!explicit || !!minutes, limit }), minutes: minutes ? Number(minutes[1]) : null, capped, limit, uncovered: named && !covered.has(named.id) ? named : null, weakest };
  return { config, minutes: minutes ? Number(minutes[1]) : null, capped, limit, uncovered: topic && !covered.has(topic.id) ? topic : null, weakest };
}

/**
 * A follow-up to the builder's last proposal ("krócej", "tylko procenty",
 * "trudniej"): what the message names replaces that part, and the rest of
 * the last proposal stays as it was.
 */
function refine(previous: PracticeConfig, asked: PracticeConfig, message: string, { scoped, sized, limit }: { scoped: boolean; sized: boolean; limit: number }): PracticeConfig {
  const levels: Difficulty[] = ["easy", "medium", "hard"];
  const step = /latwiej|prosciej/.test(message) ? -1 : /trudniej|ciezej/.test(message) ? 1 : 0;
  const stepped = step && levels.includes(previous.difficulty) ? levels[Math.max(0, Math.min(2, levels.indexOf(previous.difficulty) + step))] : step ? (step < 0 ? "easy" : "hard") : null;
  const resized = /krocej|mniej|krotsz|szybc/.test(message) ? Math.round(previous.count * 0.7) : /dluzej|wiecej|dluzsz/.test(message) ? Math.round(previous.count * 1.4) : previous.count;
  return {
    ...(scoped ? { title: asked.title, subject: asked.subject, topicIds: asked.topicIds } : { title: previous.title, subject: previous.subject, topicIds: previous.topicIds }),
    difficulty: stepped ?? findDifficulty(message) ?? previous.difficulty,
    mode: /test|sprawdzian|egzamin|powtor|bled/.test(message) ? asked.mode : previous.mode,
    count: Math.max(3, Math.min(sized ? asked.count : resized, limit)),
  };
}

function createPractice(text: string, state: DashboardState, profile: ExamProfile, chat?: Chat, previous?: PracticeConfig): TutorReply {
  // "Quizy od Korepetytora AI" are Pro, and a day's count is the plan's (lib/pricing.ts). The builder is always there, within the plan's practice limits (lib/dashboard/limits.ts).
  const allowance = PLAN_LIMITS[state.plan].aiTrainings;
  if (allowance === 0) return { text: "Treningi układane przez Korepetytora AI są w planie Pro. Trening z tego tematu ułożysz sam w „Nowy trening”.", suggestions: ["Wytłumacz pierwszy temat"] };
  if (allowance !== null && aiTrainingsThisMonth(state) >= allowance) return { text: `W tym miesiącu to już ${allowance} quizów ode mnie — kolejne ułożę od 1. dnia następnego miesiąca. Trening możesz ułożyć sam w „Nowy trening”.` };
  const { config, minutes, capped, limit, uncovered } = practiceFromText(text, state, profile, chat, previous);
  const scope = config.topicIds.length ? config.topicIds.map((id) => TOPICS[id]?.name).join(", ") : `wszystkie tematy z przedmiotu ${SUBJECT_SHORT[config.subject].toLowerCase()}`;
  const lines = [`Trening „${config.title}”: ${tasks(config.count)}, poziom ${DIFFICULTY_LABEL[config.difficulty].toLowerCase()}, tryb ${MODE_LABEL[config.mode].toLowerCase()}.`, `Zakres: ${scope}.`];
  if (minutes) lines.push(`Przy ${minutes} minutach to około dwóch i pół minuty na zadanie.`);
  if (capped) lines.push(`Twój plan pozwala na ${limit} zadań w jednym treningu, więc tyle ustawiłem.`);
  if (uncovered) lines.push(`Dla tematu „${uncovered.name}” nie mam jeszcze zadań, więc trening obejmuje cały przedmiot.`);
  return { text: lines.join(" "), action: { type: "create_practice", config }, suggestions: ["Jak mi idzie?", "Wytłumacz pierwszy temat"] };
}

function analyze(text: string, state: DashboardState, profile: ExamProfile): TutorReply {
  const log = answerLog(state, profile.id);
  if (!log.length) {
    return {
      text: "Nie mam jeszcze z czego wyciągać wniosków — nie ma żadnych odpowiedzi w tym profilu. Zacznij od quizu diagnostycznego: po kilkunastu zadaniach powiem, co idzie dobrze, a co warto przećwiczyć.",
      suggestions: ["Ułóż quiz diagnostyczny", "Wytłumacz mi temat"],
    };
  }
  const stats = topicStatsMap(state, profile, log);
  const message = normalize(text);
  const topic = findTopic(text, profile);
  const chapter = topic ? null : findChapter(text);
  const subject = topic || chapter ? null : findSubject(text);

  // "Why am I weak in geometry?" (§47): the mistakes inside that area.
  if (topic || chapter || subject) {
    const inArea = (record: AnswerRecord) => (topic ? record.topicId === topic.id : chapter ? TOPICS[record.topicId]?.chapterId === chapter.id : record.subject === subject);
    const records = log.filter(inArea);
    const name = topic?.name ?? chapter?.name ?? SUBJECT_SHORT[subject!];
    if (!records.length) return { text: `W obszarze „${name}” nie ma jeszcze odpowiedzi. Ułożyć krótki trening, żeby było od czego zacząć?`, suggestions: [`Ułóż 5 zadań: ${name}`] };
    const wrong = records.filter((record) => !record.correct);
    const concepts = mistakesByConcept(records);
    const lines = [`„${name}”: ${records.length} odpowiedzi, ${percent((records.length - wrong.length) / records.length)} poprawnych.`];
    if (concepts.length) {
      const top = concepts[0];
      const share = wrong.length ? top.wrong / wrong.length : 0;
      lines.push(`${share >= 0.5 ? "Większość" : "Najwięcej"} błędnych odpowiedzi dotyczy pojęcia „${top.concept}”${TOPICS[top.topicId]?.name && TOPICS[top.topicId].name !== top.concept ? ` (${TOPICS[top.topicId].name})` : ""} — ${top.wrong} z ${top.total}.`);
      if (concepts[1]) lines.push(`Na drugim miejscu: „${concepts[1].concept}”.`);
      lines.push("Proponuję krótką powtórkę właśnie z tego. Ułożyć?");
      return { text: lines.join(" "), suggestions: [`Ułóż powtórkę: ${TOPICS[top.topicId]?.name ?? name}`, `Wytłumacz ${TOPICS[top.topicId]?.name ?? name}`] };
    }
    lines.push("Błędów tu nie ma — to jeden z Twoich mocnych obszarów.");
    return { text: lines.join(" ") };
  }

  const ready = readiness(profile, state, stats);
  const now = accuracyBetween(log, 0, 30);
  const before = accuracyBetween(log, 30, 60);
  const { strong, weak } = strengths(stats);
  const lines: string[] = [];
  if (state.plan !== "free") lines.push(`Na podstawie Twoich postępów gotowość do egzaminu wynosi około ${ready.score}%, a przećwiczone masz ${ready.covered}% tematów z roadmapy. To szacunek, nie gwarancja wyniku.`);
  else lines.push(`Przećwiczone masz ${ready.covered}% tematów z roadmapy.`);
  if (now.accuracy !== null) {
    lines.push(`W ostatnich 30 dniach: ${now.answered} odpowiedzi, ${percent(now.accuracy)} poprawnych${before.accuracy !== null ? ` (miesiąc wcześniej ${percent(before.accuracy)})` : ""}.`);
  }
  if (/wolno|powoli|slabo idzie|nie idzie/.test(message)) {
    const days = daySeries(state, profile.id, 14).filter((point) => point.answered > 0).length;
    lines.push(`W ostatnich dwóch tygodniach masz ${days} ${days === 1 ? "dzień" : "dni"} nauki. ${days < 4 ? "Krótsze, ale częstsze sesje zwykle dają więcej niż jedna długa." : "Rytm jest dobry — warto teraz celować w słabe tematy, a nie w nowe."}`);
  }
  if (strong[0]) lines.push(`Najmocniejszy temat: ${TOPICS[strong[0].topicId]?.name} (${percent(strong[0].recent)} w ostatnich 10 odpowiedziach).`);
  if (weak[0]) lines.push(`Najwięcej trudności: ${TOPICS[weak[0].topicId]?.name} (${percent(weak[0].recent)} w ostatnich 10 odpowiedziach).`);
  const next = recommendations(state, profile, stats, log)[0];
  if (next) lines.push(`Na teraz: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}.`);
  return { text: lines.join(" "), suggestions: weak[0] ? [`Dlaczego mam trudności z tematem ${TOPICS[weak[0].topicId]?.name}?`, "Ułóż trening z najsłabszych tematów"] : ["Ułóż trening mieszany"] };
}

function roadmapChange(text: string, state: DashboardState, profile: ExamProfile): TutorReply | null {
  const message = normalize(text);
  const prefs = state.topicPrefs[profile.id] ?? {};
  const onRoadmap = (topic: CurriculumTopic) => roadmapTopics(profile, prefs).some((candidate) => candidate.id === topic.id);

  if (/(znam juz|umiem juz|juz umiem|juz znam|potrafie juz|mam juz opanowan)/.test(message)) {
    const topic = findTopic(text, profile);
    if (!topic) return { text: "Który temat masz już opanowany? Napisz jego nazwę, a oznaczę go na roadmapie." };
    return { text: `Czy oznaczyć temat „${topic.name}” jako opanowany? Roadmapa policzy go jako zrobiony i przestanę go polecać. Jeśli w zadaniach coś pójdzie nie tak, status sam się zmieni.`, action: { type: "mark_topic", topicId: topic.id } };
  }
  if (/(dodaj|dopisz|wrzuc|wlacz)/.test(message) && /(plan|roadmap|nauk)/.test(message)) {
    const topic = findTopic(text, profile);
    if (!topic) {
      // A chapter: its topics that are not on the roadmap yet and belong to this profile's subjects.
      const chapter = findChapter(text);
      const missing = chapter ? chapter.topics.filter((candidate) => !onRoadmap(candidate) && (prefs[candidate.id]?.removed || addableTopics(profile, prefs).some((entry) => entry.id === candidate.id))) : [];
      const level = (topic: CurriculumTopic) => (inScope(topic, profile) ? "" : ` To temat spoza zakresu Twojego egzaminu (${topic.exams.includes("mr") ? "poziom rozszerzony" : "inny poziom"}).`);
      if (chapter && missing.length === 1) return { text: `Dodać „${missing[0].name}” z działu „${chapter.name}” do roadmapy?${level(missing[0])}`, action: { type: "add_topic", topicId: missing[0].id } };
      if (chapter && missing.length > 1) return { text: `W dziale „${chapter.name}” poza roadmapą ${missing.length === 2 ? "są dwa tematy" : `jest ${topicsCount(missing.length)}`}: ${missing.map((candidate) => candidate.name).join(", ")}. Dodać pierwszy, „${missing[0].name}”?${level(missing[0])}`, action: { type: "add_topic", topicId: missing[0].id } };
      if (chapter) return { text: `Cały dział „${chapter.name}” jest już na Twojej roadmapie.` };
      return { text: "Który temat dodać do roadmapy?" };
    }
    if (onRoadmap(topic)) return { text: `„${topic.name}” jest już na Twojej roadmapie, w dziale „${topic.chapterName}”.` };
    if (prefs[topic.id]?.removed) return { text: `„${topic.name}” było na roadmapie, ale zostało usunięte. Przywrócić?`, action: { type: "add_topic", topicId: topic.id } };
    if (!addableTopics(profile, prefs).some((candidate) => candidate.id === topic.id)) return { text: `Temat „${topic.name}” nie należy do przedmiotów tego profilu. Możesz dodać przedmiot w Ustawieniach › Profile egzaminów.` };
    return { text: `Dodać „${topic.name}” do roadmapy? Ten temat jest spoza zakresu Twojego egzaminu (${topic.exams.includes("mr") ? "poziom rozszerzony" : "inny poziom"}), więc pojawi się na końcu działu „${topic.chapterName}”.`, action: { type: "add_topic", topicId: topic.id } };
  }
  if (/(usun|wyrzuc|skresl|wykresl)/.test(message)) {
    const topic = findTopic(text, profile);
    const chapter = !topic || /dzial/.test(message) ? findChapter(text) : null;
    if (chapter) {
      const view = chaptersFor(profile, state, topicStatsMap(state, profile), chapter.subject).find((candidate) => candidate.id === chapter.id);
      if (!view) return { text: `Działu „${chapter.name}” nie ma na Twojej roadmapie.` };
      return { text: `Usunąć cały dział „${chapter.name}” (${topicsCount(view.topics.length)}) z roadmapy? To duża zmiana, dlatego pytam. Wyniki zostaną zachowane, a dział przywrócisz w Roadmapa › Działy.`, action: { type: "remove_chapter", chapterId: chapter.id, topicIds: view.topics.map((candidate) => candidate.id) } };
    }
    if (!topic) return { text: "Który temat lub dział usunąć z roadmapy?" };
    if (!onRoadmap(topic)) return { text: `„${topic.name}” nie ma na Twojej roadmapie.` };
    return { text: `Usunąć „${topic.name}” z roadmapy? Wyniki zostaną zachowane, a temat przywrócisz w Roadmapa › Działy.`, action: { type: "remove_topic", topicId: topic.id } };
  }
  if (/(najpierw|na poczatek|priorytet|wazniejsz|przesun)/.test(message)) {
    const topic = findTopic(text, profile);
    // A chapter ("przesuń geometrię na początek") moves all of its topics on the roadmap, as "usuń" does.
    const chapter = !topic || /dzial/.test(message) ? findChapter(text) : null;
    if (chapter) {
      const view = chaptersFor(profile, state, topicStatsMap(state, profile), chapter.subject).find((candidate) => candidate.id === chapter.id);
      if (!view) return { text: `Działu „${chapter.name}” nie ma na Twojej roadmapie. Mogę go dodać — napisz „dodaj ${chapter.name.toLowerCase()} do planu”.` };
      return { text: `Przesunąć dział „${chapter.name}” (${topicsCount(view.topics.length)}) na początek roadmapy? Rekomendacje zaczną od niego.`, action: { type: "prioritize", topicIds: view.topics.map((candidate) => candidate.id) } };
    }
    if (!topic) return { text: "Który temat albo dział przesunąć na początek? Napisz jego nazwę." };
    return { text: `Przesunąć „${topic.name}” na początek kolejki w dziale „${topic.chapterName}”? Rekomendacje zaczną od tego tematu.`, action: { type: "prioritize", topicIds: [topic.id] } };
  }
  return null;
}

/* ── Respond ─────────────────────────────────────────────────────────────── */

function answer(state: DashboardState, chat: Chat, text: string, agent: Agent | null): TutorReply {
  const profile = state.profiles.find((candidate) => candidate.id === chat.profileId) ?? state.profiles[0];
  const message = normalize(text.trim());

  if (!message) return { text: "Napisz, w czym mogę pomóc." };

  if (/^(czesc|hej|siema|dzien dobry|witaj|elo|hello)\b/.test(message) && message.length < 25) {
    return { text: `Cześć${state.profile.firstName ? `, ${state.profile.firstName}` : ""}. Mogę wytłumaczyć temat krok po kroku, ułożyć trening, sprawdzić, jak Ci idzie, albo zmienić coś w roadmapie — zawsze za Twoją zgodą. Od czego zaczynamy?`, suggestions: ["Jak mi idzie?", "Ułóż trening na 20 minut", "Wytłumacz funkcję kwadratową"] };
  }

  // Memory (§57–58).
  if (/(co (o mnie )?pamietasz|co wiesz o mnie|twoja pamiec)/.test(message)) {
    if (!PLAN_LIMITS[state.plan].memory) return { text: "Pamięć Twoich błędów i postępów jest w planie Max. Na Twoim planie każda rozmowa zaczyna się od Twoich wyników, bez zapisanych notatek." };
    if (!state.settings.ai.useMemory) return { text: "Pamięć jest wyłączona, więc niczego o Tobie nie używam. Włączysz ją w Korepetytor AI › Pamięć AI." };
    const items = state.memory.slice(0, 6);
    if (!items.length) return { text: "Na razie niczego o Tobie nie zapisałem. Pamięć uzupełnia się sama po treningach, a Ty możesz ją przejrzeć i zmienić w Korepetytor AI › Pamięć AI." };
    return { text: `Oto, co pamiętam:\n${items.map((item) => `• ${item.text}`).join("\n")}\n\nWszystko to możesz przejrzeć, zmienić albo usunąć w Korepetytor AI › Pamięć AI.` };
  }
  const remember = text.match(/(?:zapamietaj|zapamiętaj|pamietaj|pamiętaj)[,:]?\s*(?:ze|że)?\s*(.+)/i);
  if (remember && remember[1].trim().length > 3 && state.settings.ai.useMemory && PLAN_LIMITS[state.plan].memory) {
    const note = remember[1].trim().replace(/\.$/, "");
    return { text: "Notatkę zmienisz później w Korepetytor AI › Pamięć AI.", action: { type: "remember", text: `${note.charAt(0).toUpperCase()}${note.slice(1)}` } };
  }
  if (/^(wole|lubie gdy|lubie, gdy|wolalbym|wolalabym)/.test(message) && state.settings.ai.useMemory && PLAN_LIMITS[state.plan].memory) {
    const note = text.trim().replace(/\.$/, "");
    return { text: "Dobrze, w tej rozmowie tak zrobimy.", action: { type: "remember", text: note } };
  }

  // Switching the exam profile always asks (§60).
  if (/(zmien|przelacz)/.test(message) && /(egzamin|profil)/.test(message)) {
    const other = state.profiles.find((candidate) => candidate.id !== profile.id);
    if (!other) return { text: "Masz jeden profil egzaminu. Kolejny dodasz w Ustawieniach › Profile egzaminów albo w menu w lewym górnym rogu." };
    return { text: `Przełączyć na profil „${other.exam === "e8" ? "Egzamin ósmoklasisty" : other.exam === "matura" ? "Matura" : "Profil ogólny"}”? Roadmapa, wyniki i rekomendacje zmienią się na tamte.`, action: { type: "switch_profile", profileId: other.id } };
  }

  // The last simulation, read the way its report reads it (§55).
  if (/(symulac|arkusz|probn)/.test(message) && /(omow|jak posz|gdzie|strac|wynik|punkt|podsumuj)/.test(message)) {
    const last = state.simulations.filter((attempt) => attempt.profileId === profile.id && attempt.status !== "in_progress").sort((a, b) => (b.finishedAt ?? b.startedAt).localeCompare(a.finishedAt ?? a.startedAt))[0];
    if (!last) return { text: "Nie masz jeszcze ukończonej symulacji. Pełny arkusz w warunkach egzaminu znajdziesz w Symulacje › Arkusze CKE — po nim omówimy, gdzie uciekają punkty.", suggestions: ["Jak mi idzie?"] };
    const review = simulationReview(last);
    const paper = PAPER_BY_ID[last.paperId];
    // Only a paper that lost points has topics to practise.
    if (!review.topicIds.length) return { text: `**${paper ? paperTitle(paper) : "Ostatnia symulacja"}**\n\n${review.text}`, suggestions: ["Jak mi idzie?"] };
    return { text: `**${paper ? paperTitle(paper) : "Ostatnia symulacja"}**\n\n${review.text}\n\nChcesz, żebym ułożył trening z tych tematów?`, suggestions: ["Tak, ułóż trening z tych tematów", "Jak mi idzie?"] };
  }

  const change = roadmapChange(text, state, profile);
  if (change) {
    if (agent && !allowed(agent, "plan") && change.action) return noPermission(agent, "plan");
    return change;
  }

  if (/(uloz|stworz|utworz|przygotuj|zrob|wygeneruj|daj mi|chce|potrzebuje)/.test(message) && /(trening|quiz|test|zadan|cwicz|sprawdzian|powtork|diagnost)/.test(message)) {
    if (agent && !allowed(agent, "test", "pick", "review")) return noPermission(agent, "test");
    return createPractice(text, state, profile, chat);
  }
  if (/mam\s+\d+\s*min/.test(message)) {
    if (agent && !allowed(agent, "test", "pick")) return noPermission(agent, "test");
    return createPractice(text, state, profile, chat);
  }

  if (/(jak (mi )?idzie|postep|przygotowan|gotow|statyst|wynik|dlaczego|czemu|mocn|slab|poprawi)/.test(message)) return analyze(text, state, profile);

  if (/(sprawdz|czy dobrze|czy poprawnie|dobrze rozwiaz)/.test(message)) {
    if (agent && !allowed(agent, "check")) return noPermission(agent, "check");
    return guideTask(text) ?? { text: "Wklej swoje rozwiązanie krok po kroku. Przejdę przez nie z Tobą i wskażę pierwsze miejsce, w którym coś się nie zgadza — resztę poprawisz samodzielnie." };
  }

  if (/(inny przyklad|daj (mi )?przyklad|przyklad)/.test(message)) {
    const topic = findTopic(text, profile) ?? lastTopic(chat, profile);
    if (topic) return example(topic);
  }
  if (/(podpowiedz|podpowiedzi|wiecej|nastepny krok)/.test(message)) return hint(chat, profile);

  const task = guideTask(text);
  if (task) {
    if (agent && !allowed(agent, "explain", "check")) return noPermission(agent, "explain");
    return task;
  }

  const topic = findTopic(text, profile);
  if (topic) {
    if (agent && !allowed(agent, "explain")) return noPermission(agent, "explain");
    return explain(topic, state);
  }

  const next = recommendations(state, profile, topicStatsMap(state, profile))[0];
  return {
    text: "Nie jestem pewien, o co chodzi. Mogę wytłumaczyć temat, ułożyć trening, ocenić, jak Ci idzie, albo zmienić coś w roadmapie. Napisz na przykład „wytłumacz ciąg arytmetyczny” albo „mam 30 minut, ułóż trening”.",
    suggestions: next ? [next.title, "Jak mi idzie?"] : ["Jak mi idzie?", "Ułóż trening na 20 minut"],
  };
}

/* ── Steps and voice ─────────────────────────────────────────────────────── */

/** The steps that led to a reply, read off what it does — what an agent's tool calls would show. */
function stepsFor(reply: TutorReply, text: string, state: DashboardState, profile: ExamProfile): string[] {
  const message = normalize(text);
  const answered = answerLog(state, profile.id).length;
  if (reply.action?.type === "create_practice") return ["Czytam Twoje wyniki", "Dobieram zadania z bazy CKE", "Układam trening"];
  if (reply.action?.type === "remember") return ["Zapisuję w pamięci"];
  if (reply.action?.type === "switch_profile") return ["Sprawdzam profile egzaminów"];
  if (reply.action) return ["Przeglądam roadmapę", "Przygotowuję zmianę do akceptacji"];
  if (/(co (o mnie )?pamietasz|co wiesz o mnie|twoja pamiec)/.test(message)) return ["Czytam pamięć"];
  if (/(jak (mi )?idzie|postep|przygotowan|gotow|statyst|wynik|dlaczego|czemu|mocn|slab|poprawi)/.test(message) && answered) {
    // Each step names something the reply then shows (PRODUCT.md, "Honest numbers").
    const topic = findTopic(text, profile);
    const chapter = topic ? null : findChapter(text);
    const subject = topic || chapter ? null : findSubject(text);
    if (topic || chapter || subject) {
      const log = answerLog(state, profile.id);
      const inArea = log.filter((record) => (topic ? record.topicId === topic.id : chapter ? TOPICS[record.topicId]?.chapterId === chapter.id : record.subject === subject));
      const name = topic?.name ?? chapter?.name ?? SUBJECT_SHORT[subject!];
      return inArea.length ? [`Analizuję ${inArea.length} odpowiedzi z „${name}”`, ...(/pojęcia „/.test(reply.text) ? ["Szukam pojęć z największą liczbą błędów"] : [])] : [];
    }
    return [`Analizuję ${answered} odpowiedzi`, ...(reply.text.includes("miesiąc wcześniej") ? ["Porównuję z poprzednim miesiącem"] : []), ...(reply.text.includes("Najwięcej trudności") ? ["Szukam słabych tematów"] : [])];
  }
  const topic = findTopic(text, profile);
  if (topic && reply.text.startsWith(`**${topic.name}**`)) return [`Otwieram temat „${topic.name}”`, "Szukam przykładu w bazie zadań"];
  if (/spróbuj tego/i.test(reply.text)) return ["Szukam zadania w bazie"];
  return [];
}

const TONE: Record<AiTone, { open?: string; close?: string }> = {
  warm: { close: "Daj znać, jeśli coś będzie niejasne." },
  direct: {},
  motivating: { open: "Dobry wybór!", close: "Idziesz krok po kroku — tak się zdaje egzamin." },
};

/**
 * The reply in the chosen voice. Only explanations and examples change —
 * an analysis, a fallback, a confirmation or a question stays as it is. "direct" keeps the first two
 * paragraphs and drops the courtesy; the others add their opening and close.
 */
function voice(reply: TutorReply, tone: AiTone, chat: Chat): TutorReply {
  if (!reply.voiced) return reply;
  if (tone === "direct") return { ...reply, text: reply.text.split(/\n{2,}/).slice(0, 2).join("\n\n") };
  const { open, close } = TONE[tone];
  // The courtesy once per conversation: said again on every reply it reads as a template.
  const said = (line?: string) => !!line && chat.messages.some((message) => message.role === "assistant" && message.text.includes(line));
  return { ...reply, text: [said(open) ? undefined : open, reply.text, said(close) ? undefined : close].filter(Boolean).join("\n\n") };
}

/**
 * The reply inside a practice (§16, §22–23): about the question on screen
 * and nothing else — guiding, never solving. Before the answer is checked
 * it gives the next step of the hint ladder; after it, the reason, the worked
 * steps or the common mistakes, as asked. Its suggestions stay on the task.
 */
/** The numbers in a line as written ("−5", "1/5", "2,5") and as values. */
function numbersIn(text: string): Array<{ raw: string; value: number }> {
  return [...text.replace(/−/g, "-").matchAll(/-?\d+(?:[.,]\d+)?(?:\s*\/\s*-?\d+(?:[.,]\d+)?)?/g)]
    .map(([raw]) => {
      const [top, bottom] = raw.replace(/,/g, ".").split("/").map((part) => Number(part.trim()));
      return { raw: raw.replace(/-/g, "−").replace(/\s+/g, ""), value: bottom === undefined ? top : top / bottom };
    })
    .filter((entry) => Number.isFinite(entry.value));
}

/**
 * "Sprawdź mój krok": a step the student wrote, held against the numbers
 * the worked solution passes through — it agrees, or it names the number
 * that never comes up. A bare result is never marked here (that is
 * "Sprawdź"'s job), and a step without numbers is left to the usual reply.
 */
function checkStep(question: NonNullable<ReturnType<typeof getQuestion>>, text: string, shown: number): string | null {
  const said = numbersIn(text);
  if (!said.length) return null;
  const words = normalize(text).replace(/moj krok|krok/g, "").replace(/[^a-z]/g, "");
  if (said.length === 1 && words.length < 3) return "Sam wynik ocenię po „Sprawdź”. Pokaż obliczenia — sprawdzę każdy krok.";
  const known = [question.prompt, ...(question.data ?? []), ...question.solution, ...question.hints].flatMap((line) => numbersIn(line).map((entry) => entry.value));
  const off = said.find((entry) => !known.some((value) => Math.abs(value - entry.value) < 1e-6));
  if (!off) return "Zgadza się z moim rachunkiem. Idź dalej — całość ocenię po „Sprawdź”.";
  return `Tu coś się nie zgadza: ${off.raw} nie wychodzi mi na żadnym etapie. Sprawdź znaki i kolejność działań.${shown < question.hints.length ? ` Podpowiedź ${shown + 1} może pomóc.` : ""}`;
}

function aboutQuestion(state: DashboardState, context: NonNullable<Chat["context"]>, text: string, asked: number): TutorReply {
  const question = getQuestion(context.questionId);
  if (!question) return { text: "Tego zadania już nie widzę. Wróć do pytania i zapytaj jeszcze raz." };
  const practice = state.practices.find((candidate) => candidate.id === context.practiceId);
  const checked = practice?.answers[question.id];
  const message = normalize(text);
  const suggestions: string[] = [];
  if (!checked) {
    // The hints are the button's (one ladder, never said twice); the chat asks back, so the student takes the next step.
    const shown = practice?.hintsShown?.[question.id] ?? 0;
    const step = checkStep(question, text, shown);
    if (step) return { text: step, suggestions };
    const back = shown ? `Wróć do podpowiedzi ${shown} — co z niej wynika w tym zadaniu? Napisz pierwszy krok, a ja go sprawdzę.` : `Zacznij od tego, co zadanie podaje wprost. Co wiesz o „${question.concept.trim() || question.topicName}”? Napisz pierwszy krok, a ja go sprawdzę.`;
    if (/wynik|odpowiedz|rozwiaz|podaj/.test(message)) return { text: `Wyniku nie podam — na egzaminie liczy się, żeby dojść do niego samodzielnie. ${back}`, suggestions };
    if (asked > 0) return { text: shown < question.hints.length ? `Zapisz ten krok i idź dalej. Jeśli utkniesz, weź podpowiedź ${shown + 1} — ocenię całość po „Sprawdź”.` : "Zapisz ten krok i idź dalej — ocenię całość po „Sprawdź”.", suggestions };
    return { text: back, suggestions };
  }
  if (/skrot|krotko/.test(message)) return { text: question.ai.split(/(?<=[.!?])\s+/)[0], suggestions };
  if (/blad|pomyl|myl|pulapk/.test(message)) return { text: question.mistakes.length ? `Najczęściej: ${question.mistakes.map((mistake) => mistake.replace(/\.$/, "")).join("; ")}.` : "Przy tym zadaniu nie ma jednego typowego błędu — sprawdź znak i jednostki.", suggestions };
  if (/krok|jak|rozpisz|pokaz/.test(message)) return { text: question.solution.map((step, index) => `${index + 1}. ${step}`).join("\n"), suggestions };
  // The other explanation is already on the page once asked for, so a "why" then walks the steps instead.
  if (checked.ai) return { text: question.solution.map((step, index) => `${index + 1}. ${step}`).join("\n"), suggestions: ["Jaki jest częsty błąd?"] };
  return { text: question.ai, suggestions };
}

/** The training the conversation last proposed, if any. */
function lastProposal(chat: Chat): PracticeConfig | undefined {
  const action = chat.messages.flatMap((message) => message.actions ?? []).findLast(({ action }) => action.type === "create_practice")?.action;
  return action?.type === "create_practice" ? action.config : undefined;
}

/** Korepetytor AI's reply to a message (or the agent's, within its permissions), with its steps, in its voice. */
export function respond(state: DashboardState, chat: Chat, text: string, agent: Agent | null): TutorReply {
  if (chat.context) return aboutQuestion(state, chat.context, text, chat.messages.filter((message) => message.role === "user").length - 1);
  const profile = state.profiles.find((candidate) => candidate.id === chat.profileId) ?? state.profiles[0];
  // The builder's chat proposes a training with every reply, each one refining the last; its chips would lead elsewhere, so it has none.
  const reply = chat.purpose === "builder" ? { ...createPractice(text, state, profile, chat, lastProposal(chat)), suggestions: undefined } : answer(state, chat, text, agent);
  return voice({ ...reply, steps: stepsFor(reply, text, state, profile) }, agent?.tone ?? state.settings.ai.tone, chat);
}

/**
 * The title a chat gets from its first real question — named for what it is
 * about, as Claude names its conversations, not a copy of what was typed:
 * "Trening: Ciąg arytmetyczny", "Twoje postępy", "Funkcja kwadratowa". A
 * greeting leaves it untitled (null), so the next question names it.
 */
export function chatTitle(text: string, reply: TutorReply, state: DashboardState, chat: Chat): string | null {
  const profile = state.profiles.find((candidate) => candidate.id === chat.profileId) ?? state.profiles[0];
  const message = normalize(text.trim());
  const topicName = (topicId: string) => TOPICS[topicId]?.name ?? "temat";
  const action = reply.action;
  if (action?.type === "create_practice") return `Trening: ${action.config.title}`;
  if (action?.type === "remember") return "Twoje preferencje";
  if (action?.type === "switch_profile") return "Zmiana profilu egzaminu";
  if (action?.type === "add_topic" || action?.type === "remove_topic" || action?.type === "mark_topic") return `Roadmapa: ${topicName(action.topicId)}`;
  if (action?.type === "prioritize") return `Kolejność: ${action.topicIds.map(topicName).join(", ")}`;
  if (action?.type === "remove_chapter") return "Zmiany w roadmapie";
  if (/^(czesc|hej|siema|dzien dobry|witaj|elo|hello)\b/.test(message) && message.length < 25) return null;
  if (/(co (o mnie )?pamietasz|co wiesz o mnie|twoja pamiec)/.test(message)) return "Co o Tobie pamiętam";
  if (/(symulac|arkusz|probn)/.test(message)) return "Omówienie symulacji";
  const topic = findTopic(text, profile);
  if (/(sprawdz|czy dobrze|czy poprawnie|dobrze rozwiaz)/.test(message)) return topic ? `Sprawdzenie: ${topic.name}` : "Sprawdzenie rozwiązania";
  if (/(dlaczego|czemu)/.test(message) && topic) return `Trudności: ${topic.name}`;
  if (/(jak (mi )?idzie|postep|przygotowan|gotow|statyst|wynik|mocn|slab|poprawi)/.test(message)) return "Twoje postępy";
  if (/(inny przyklad|daj (mi )?przyklad|przyklad)/.test(message) && topic) return `Przykład: ${topic.name}`;
  if (topic) return topic.name;
  const clean = text.trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "");
  const short = clean.length > 40 ? `${clean.slice(0, 40).replace(/\s+\S*$/, "")}…` : clean;
  return short ? `${short.charAt(0).toUpperCase()}${short.slice(1)}` : null;
}

/* ── After a simulation (§55) ────────────────────────────────────────────── */

export function simulationReview(attempt: SimulationAttempt) {
  const paper = PAPER_BY_ID[attempt.paperId];
  const questions = attempt.questionIds.map((id) => getQuestion(id)).filter((question) => !!question);
  const lost = new Map<string, { chapter: string; points: number; concepts: Set<string>; topicIds: Set<string> }>();
  for (const question of questions) {
    const answer = attempt.answers[question.id];
    // An answer still to be self-marked hasn't lost anything yet (B6).
    if (answer?.pending) continue;
    const missed = question.points - (answer?.points ?? 0);
    if (missed <= 0) continue;
    const chapter = chapterFor(question.topicId);
    const key = chapter?.id ?? OTHER_CHAPTER;
    const entry = lost.get(key) ?? { chapter: chapter?.name ?? OTHER_CHAPTER, points: 0, concepts: new Set(), topicIds: new Set() };
    entry.points += missed;
    if (question.concept.trim()) entry.concepts.add(question.concept.trim());
    entry.topicIds.add(question.topicId);
    lost.set(key, entry);
  }
  // "Inne" (a topic key the curriculum doesn't know) never leads, and only names a second place when nothing else does.
  const ranked = [...lost.values()].sort((a, b) => Number(a.chapter === OTHER_CHAPTER) - Number(b.chapter === OTHER_CHAPTER) || b.points - a.points);
  if (!ranked.length) return { text: `${paper ? paperTitle(paper) : "Arkusz"}: bez straconych punktów. Następny krok to arkusz z innej sesji albo poziom wyżej.`, topicIds: [] as string[] };
  const top = ranked[0];
  const concepts = [...top.concepts].slice(0, 3);
  const second = ranked[1];
  // Built only from the parts that exist: the chapter always, a concept and a second chapter only when there is one.
  const text = [
    `Najwięcej punktów ucieka w dziale „${top.chapter}” (${top.points} pkt).`,
    concepts.length ? `Skup się na: ${concepts.join(", ")}.` : "",
    second ? `Potem: „${second.chapter}” (${second.points} pkt).` : "",
  ].filter(Boolean).join(" ");
  return { text, topicIds: [...new Set(ranked.flatMap((entry) => [...entry.topicIds]))].slice(0, 4) };
}


/* ── The section's front page: what Korepetytor AI already knows ─────────── */

export type TutorTemplate = { name: string; /** "Egzaminatora" — for "polecam …". */ accusative: string; purpose: string; face: BotAvatarType; color?: string; permissions: AgentPermission[]; tone?: AiTone };

/** The four starting points of §64 — Learning, Planning, Review and Simulation tutors. */
export const TUTOR_TEMPLATES: TutorTemplate[] = [
  { name: "Korektor", accusative: "Korektora", purpose: "Sprawdza rozwiązania linijka po linijce.", face: "clover", permissions: ["check", "explain"], tone: "direct" },
  { name: "Nawigator", accusative: "Nawigatora", purpose: "Pilnuje roadmapy i priorytetów.", face: "triangle", permissions: ["plan", "test"] },
  { name: "Trener powtórek", accusative: "Trenera powtórek", purpose: "Wraca do błędów i układa powtórki.", face: "star", permissions: ["review", "test", "check"], tone: "motivating" },
  { name: "Egzaminator", accusative: "Egzaminatora", purpose: "Omawia arkusze i pokazuje, gdzie uciekły punkty.", face: "droid", permissions: ["pick", "explain", "plan"], tone: "direct" },
];

/** About how long a recommended practice takes, to the five minutes. */
export function recommendedMinutes(recommendation: Recommendation) {
  return Math.max(10, Math.round((recommendation.config.count * 2) / 5) * 5);
}

/**
 * The tutor worth asking now, and why, in a few words ("Po ostatniej
 * symulacji polecam Egzaminatora"): Egzaminator after a simulation this
 * week, Trener powtórek once two topics keep going wrong.
 * `agentId` is set when the student already has that tutor.
 */
export function recommendTutor(state: DashboardState, profile: ExamProfile, stats: ReturnType<typeof topicStatsMap>, now = new Date()): { template: TutorTemplate; lead: string; agentId?: string } | null {
  const pick = (name: string, lead: string) => {
    const template = TUTOR_TEMPLATES.find((entry) => entry.name === name)!;
    return { template, lead, agentId: state.agents.find((agent) => agent.name === name)?.id };
  };
  const week = now.getTime() - 7 * 86_400_000;
  if (state.simulations.some((attempt) => attempt.profileId === profile.id && attempt.status !== "in_progress" && new Date(attempt.finishedAt ?? attempt.startedAt).getTime() >= week)) return pick("Egzaminator", "Po ostatniej symulacji polecam");
  const weak = strengths(stats).weak.length;
  if (weak >= 2) return pick("Trener powtórek", `${plural(weak, "temat", "tematy", "tematów")} do powtórki — polecam`);
  return null;
}
