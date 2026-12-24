import "server-only";

import { tool } from "ai";
import { z } from "zod";
import { bankExams } from "@/lib/dashboard/data/map";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import type { AgentPermission, PlanTier } from "@/lib/dashboard/types";
import type { HistoryBlock, RoadmapBlock, StudentBlock } from "@/lib/ai/context";
import { CHAPTER_BY_ID, TOPICS } from "@/lib/dashboard/curriculum";
import { MAX_ASKS } from "@/lib/ai/actions";
import { MAX_STEPS, type Course } from "@/lib/ai/course";
import type { AskKind } from "@/lib/ai/permission";
import { NO_PAPER, type SimulationProposal, type Simulations } from "@/lib/ai/simulation";
import { findTargets, nearTargets, type GuideSubject, type TopicGuide } from "@/lib/ai/topicGuide";

/*
 * The tutor's tools (round 2026-11-21, B3): a whitelist, and the only way the
 * model reaches the student's data. No scripts, no SQL, no silent change to
 * the roadmap. Each tool's data comes through `TutorDeps`, which the route
 * builds for the signed-in student (lib/ai/store.server.ts) and the mock test
 * fakes (scripts/ai/tutor-mock.mts).
 *
 * - get_student_summary: read-only, built on the server: exam, level, subjects, date, plan, limits. No name (C1).
 * - get_topic_guide (AI-TEACH item 1): read-only, the same for every student, so no pane: CKE's requirements, the
 *   concepts, how many tasks and in which years. Never a task's text or key (lib/ai/topicGuide.ts).
 * - request_history: the learning history, only with the student's consent (C2): allowed → the history; denied →
 *   "no access"; not asked yet → the app shows the consent popover and the model waits for the answer.
 * - propose_training: validated against the real topics (topic_task_counts > 0)
 *   and the plan's per-quiz length; it returns a proposal that the app shows as
 *   the proposal card. Nothing starts until the student presses Start.
 * - save_memory: Max only (Pamięć AI is a Max feature, decided 21 Nov), within the database's cap of 200. Like a training
 *   and a roadmap change, it only asks (AI-core item 0): the note is written after the student's "Zezwól".
 * - propose_course (item 6): the topic, the steps and what each explains; the server lays CKE tasks on the steps
 *   (lib/ai/course.ts). Asked about every time, never remembered. The model sees no task, only how many each step has.
 * - propose_simulation (AI2-LAST item 2): one CKE paper the student may sit, picked by the server (lib/ai/simulation.ts).
 *   "Zezwól" opens that paper's start dialog; the student starts the clock there. Asked about every time, as a start uses
 *   one of the plan's simulations.
 * - get_task_help: a task of the student's own session, already answered.
 * - propose_roadmap_change (E6): one change to the roadmap (mark a topic mastered, add or remove a topic, remove a
 *   chapter, move topics to the front), checked against the curriculum; it becomes the confirm card in the app and
 *   changes nothing until the student says yes. Korepetytor AI and tutors with the "plan" permission; any other tutor
 *   gets a refusal (no card) it can explain.
 *
 * Every action goes through one permission (AI-core item 0): `deps.permission(kind)` is the remembered choice, a "Nie
 * teraz" given in this conversation, or "ask" — then the reply carries a request (`TutorAsk`) and the app shows its
 * pane. A reply may ask for up to three things, one of each kind (item 5): the panes come one after another and the tutor
 * goes on after the last answer.
 */

/** What get_student_summary returns: the context's student block (lib/ai/context.ts) and the roadmap, nothing personal. */
export type StudentSummary = StudentBlock & { roadmap?: RoadmapBlock | null };

/** The student's answer to the history request: remembered ('allow' / 'deny'), given in this chat, or not yet ('ask'). */
export type HistoryAccess = "allow" | "deny" | "ask";

type Near = Array<{ key: string; name: string }>;
/**
 * What came of one call (AI-REAL item 1). `settled`: the pane is open, or it was refused for good, so the app doesn't
 * force it again. Otherwise `problem` and `near` go into the forced step's note. `say`: the student's line for it, shown
 * when no step after this one can say it.
 */
export type Outcome = { settled: boolean; problem?: string; near?: Near; say?: string };

/** One action the tutor asks to do, as ai_messages.action keeps it. */
export type TutorAsk = { type: "history" } | { type: "create_practice"; proposal: TrainingProposal } | { type: "roadmap"; proposal: RoadmapProposal } | { type: "memory"; text: string } | { type: "course"; proposal: Course } | { type: "simulation"; proposal: SimulationProposal };
export type AskState = "pending" | "done" | "declined";
export const askKind = (ask: TutorAsk): AskKind => (ask.type === "create_practice" ? "training" : ask.type);

export type TaskHelp = { number: string; content: string; answer: unknown; solution: string | null; steps: string[] };

export type TutorDeps = {
  summary(): Promise<StudentSummary>;
  /** Whether the history may be read in this conversation. */
  historyAccess(): Promise<HistoryAccess>;
  history(): Promise<HistoryBlock>;
  /** Published tasks per topic key for an exam ("e8", "mp", "mr") and subject. */
  topicCounts(exam: string, subject: string): Promise<Map<string, number>>;
  /** The topic by its key or name, at the student's own exam unless another is named; null when there is no such topic. */
  topicGuide(subject: GuideSubject, topic: string, exam?: "e8" | "matura"): Promise<TopicGuide | null>;
  saveMemory(text: string): Promise<void>;
  /** A training, a roadmap change or a note: remembered, refused in this conversation, or to be asked. */
  permission(kind: Exclude<AskKind, "history">): Promise<HistoryAccess>;
  /** The course with each step's CKE tasks laid out by the server, or why there can't be one. */
  planCourse(wanted: CourseProposal): Promise<{ course: Course; /** The other topics the name held. */ later?: Near } | { problem: string; near?: Near; /** Nothing to repair: the bank can't hold it. */ final?: boolean }>;
  /** The papers the student may sit as a simulation, and whether the plan has one left. */
  simulations(): Promise<Simulations>;
  /** Whether this very action was already allowed and done in this conversation. */
  alreadyDone(ask: TutorAsk): boolean;
  /** The task and its key, or null when it isn't the student's or isn't answered yet. */
  taskHelp(sessionTaskId: string): Promise<TaskHelp | null>;
};

/** What the schema refused, for the forced step's note: the fields only, never the model's words. */
export function schemaProblem(error: unknown): string {
  for (let at = error, depth = 0; at && depth < 6; at = (at as { cause?: unknown }).cause, depth += 1) {
    const issues = (at as { issues?: Array<{ path?: PropertyKey[]; message?: string }> }).issues;
    if (Array.isArray(issues)) return issues.slice(0, 3).map((issue) => `${(issue.path ?? []).map(String).join(".") || "pola"}: ${issue.message ?? "źle"}`).join("; ").slice(0, 300);
  }
  return "pola nie pasowały do narzędzia.";
}

export const proposalSchema = z.object({
  subject: z.enum(["math", "polish", "english"]),
  exam: z.enum(["e8", "matura"]),
  level: z.enum(["basic", "extended"]).nullable(),
  topicKeys: z.array(z.string().min(1).max(80)).max(10),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]),
  count: z.number().int().min(1).max(60),
  mode: z.enum(["learning", "test"]),
});
export type TrainingProposal = z.infer<typeof proposalSchema>;

export const courseSchema = z.object({
  subject: z.enum(["math", "polish", "english"]),
  topic: z.string().min(1).max(80),
  title: z.string().min(1).max(120),
  // More, or longer, than a course holds is folded and cut by layOut, not refused.
  steps: z.array(z.object({ title: z.string().min(1).max(200), about: z.string().min(1).max(600), topic: z.string().max(80).optional() })).min(1).max(8),
});
export type CourseProposal = z.infer<typeof courseSchema>;

/** One roadmap change the model may propose (the app's own action types, lib/dashboard/types ChatAction). */
export const roadmapChangeSchema = z.object({
  change: z.enum(["mark_topic", "add_topic", "remove_topic", "remove_chapter", "prioritize"]),
  /** A topic's key, or a chapter's (remove_chapter); up to five topics, in their order, only for prioritize. */
  keys: z.array(z.string().min(1).max(80)).min(1).max(5),
});
/** Saved before 20 Dec 2026 a change named one `key`. */
export type RoadmapProposal = z.infer<typeof roadmapChangeSchema> | { change: z.infer<typeof roadmapChangeSchema>["change"]; key: string };
export const keysOf = (proposal: RoadmapProposal) => ("keys" in proposal ? proposal.keys : [proposal.key]);

const SUBJECTS = ["math", "polish", "english"] as const;
const plainName = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();

/**
 * Topics as the model named them, by key or by name, as the roadmap and a training know them: a concept stands for its
 * topic. `unknown` is the first one that fits nothing, or fits more than one subject; `near` then has keys to pick from.
 */
export function topicKeysFor(asked: string[], subject?: GuideSubject): { keys: string[] } | { unknown: string; near: Near } {
  const keys: string[] = [];
  for (const name of asked) {
    const own = TOPICS[name] ? [name] : null;
    const found = own ? [own] : (subject ? [subject] : SUBJECTS).map((one) => findTargets(one, name).map((target) => target.topicKey)).filter((list) => list.length);
    if (found.length !== 1) {
      const near = found.length ? found.flat().map((key) => ({ key, name: TOPICS[key].name })) : (subject ? [subject] : SUBJECTS).flatMap((one) => nearTargets(one, name));
      return { unknown: name, near: near.slice(0, 6) };
    }
    keys.push(...found[0]);
  }
  return { keys: [...new Set(keys)] };
}

/** Checks a roadmap change against the curriculum: the reason it can't be offered, or null. */
export function roadmapProblem(proposal: RoadmapProposal): string | null {
  const keys = keysOf(proposal);
  if (keys.length > 1 && proposal.change !== "prioritize") return "Ta zmiana dotyczy jednego tematu naraz. Kilka tematów przyjmuje tylko prioritize.";
  const unknown = keys.find((key) => !(proposal.change === "remove_chapter" ? CHAPTER_BY_ID : TOPICS)[key]);
  return unknown ? `Nie ma ${proposal.change === "remove_chapter" ? "działu" : "tematu"} ${unknown}.` : null;
}


/** Checks a proposal against the bank and the plan: the reason it can't be offered, or null. */
export async function proposalProblem(proposal: TrainingProposal, plan: PlanTier, deps: Pick<TutorDeps, "topicCounts">): Promise<string | null> {
  const perQuiz = PLAN_LIMITS[plan].perQuiz;
  if (proposal.count > perQuiz) return `W planie ${PLAN_LIMITS[plan].name} trening ma do ${perQuiz} zadań.`;
  if (!proposal.topicKeys.length) return null;
  const counts = new Map<string, number>();
  for (const code of bankExams(proposal.exam, proposal.level)) for (const [key, published] of await deps.topicCounts(code, proposal.subject)) counts.set(key, (counts.get(key) ?? 0) + published);
  const empty = proposal.topicKeys.filter((key) => !counts.get(key));
  return empty.length ? `Nie ma zadań CKE w tematach: ${empty.join(", ")}.` : null;
}

/** Which tools an agent may use: Korepetytor AI itself (null) all of them; a custom tutor by its permissions. Memory needs Pro or Max. */
export function allowedTools(permissions: AgentPermission[] | null, plan: PlanTier) {
  const all = permissions === null;
  return {
    get_student_summary: true,
    get_topic_guide: true,
    request_history: true,
    propose_training: all || permissions.some((permission) => permission === "pick" || permission === "test" || permission === "review"),
    propose_course: all || permissions.includes("pick"),
    propose_simulation: all || permissions.some((permission) => permission === "pick" || permission === "test"),
    get_task_help: all || permissions.some((permission) => permission === "explain" || permission === "check"),
    // Every tutor has it, so it can say why it can't (E6): without the "plan" permission it refuses, with no card.
    propose_roadmap_change: true,
    save_memory: plan === "max",
  };
}

const DENIED = "Uczeń nie zgodził się na to. Pomagaj dalej bez tego i nie pytaj ponownie w tej rozmowie.";
const ONE_OF_A_KIND = "W tej odpowiedzi jest już taka prośba. Następną zaproponuj po odpowiedzi ucznia.";
const DONE_ALREADY = "To już jest zrobione w tej rozmowie. Nie proponuj tego ponownie.";

export type TutorToolOptions = {
  plan: PlanTier;
  permissions: AgentPermission[] | null;
  /** One more request for the app's pane ("pending"), or an action the student's remembered choice already allows ("done"). */
  onAsk: (ask: TutorAsk, state: "pending" | "done") => void;
  /** What came of each call for a kind. */
  onResult?: (kind: AskKind, outcome: Outcome) => void;
  /** A note written to Pamięć AI (a remembered "Zezwól"): the app reads its memory again. */
  onMemory?: () => void;
};

export function tutorTools(deps: TutorDeps, options: TutorToolOptions) {
  const allowed = allowedTools(options.permissions, options.plan);
  const asked = new Set<AskKind>();
  const full = (kind: AskKind) => asked.has(kind) || asked.size >= MAX_ASKS;
  /** Refuses a call the model can repair ("fixable"), or for good. */
  const refuse = (kind: AskKind, problem: string, { final = false, near, say }: { final?: boolean; near?: Near; say?: string } = {}) => {
    options.onResult?.(kind, { settled: final, problem, near, say });
    return { ok: false as const, problem, ...(near?.length ? { near } : {}) };
  };
  /** Puts one action to the student, or does what their remembered choice says. */
  const request = async (ask: Exclude<TutorAsk, { type: "history" }>, shown: { ask: string; done: string }) => {
    const kind = askKind(ask) as Exclude<AskKind, "history">;
    if (full(kind)) return refuse(kind, ONE_OF_A_KIND, { final: true });
    if (deps.alreadyDone(ask)) return refuse(kind, DONE_ALREADY, { final: true });
    // Taken before anything is awaited: two calls in one step never ask for the same kind twice.
    asked.add(kind);
    const access = await deps.permission(kind);
    if (access === "deny") {
      asked.delete(kind);
      return refuse(kind, DENIED, { final: true });
    }
    if (access === "allow" && ask.type === "memory") {
      try {
        await deps.saveMemory(ask.text);
        options.onMemory?.();
      } catch {
        asked.delete(kind);
        return refuse(kind, "Pamięć jest pełna albo niedostępna w tym planie.", { final: true, say: "Pamięć AI jest pełna, więc notatka się nie zapisała." });
      }
    }
    options.onAsk(ask, access === "allow" ? "done" : "pending");
    options.onResult?.(kind, { settled: true });
    return { ok: true as const, shown: access === "allow" ? shown.done : shown.ask };
  };
  const tools = {
    get_student_summary: tool({
      description: "Podsumowanie ucznia: egzamin, poziom, przedmioty, data egzaminu, plan, limity na dziś i roadmapa (działy i tematy z kluczami; status tematu tylko za zgodą na historię, w Pro i Max). Wyniki i błędy: request_history.",
      inputSchema: z.object({}),
      execute: async () => deps.summary(),
    }),
    get_topic_guide: tool({
      description:
        "Fakty o temacie z bazy Examax, zanim go wyjaśnisz albo zaproponujesz: requirements (wymagania CKE z zadań w bazie, nie cała podstawa; edition: rok, z którego pochodzi zapis; nie znaczy, że wymaganie odpadło), concepts (klucz, liczba zadań), prerequisites, tasks (zadania CKE według trudności i typu), papers (years: roczne arkusze w bazie; withTopic: ile zadań głównie z tego tematu było w danym roku), ideas (czego dotyczą zadania). topic to klucz albo nazwa tematu; exam tylko wtedy, gdy uczeń pyta o inny egzamin niż swój.",
      inputSchema: z.object({ subject: z.enum(["math", "polish", "english"]), topic: z.string().min(1).max(80), exam: z.enum(["e8", "matura"]).optional() }),
      execute: async ({ subject, topic, exam }) => {
        const guide = await deps.topicGuide(subject, topic, exam).catch(() => undefined);
        if (guide) return guide;
        if (guide === undefined) return { ok: false as const, problem: "Dane o temacie są chwilowo niedostępne. Wyjaśnij temat bez nich i nie podawaj faktów o egzaminie." };
        return { ok: false as const, problem: "Nie ma takiego tematu w programie. Nie podawaj o nim faktów o egzaminie.", near: nearTargets(subject, topic) };
      },
    }),
    request_history: tool({
      description: "Historia nauki ucznia (najsłabsze tematy, błędy do powtórki, ostatnie wyniki), tylko za jego zgodą. Gdy zgody jeszcze nie ma, aplikacja sama o nią zapyta; nic wtedy nie piszesz.",
      inputSchema: z.object({}),
      execute: async () => {
        const access = await deps.historyAccess();
        if (access === "allow") return { access: "granted" as const, history: await deps.history() };
        if (access === "deny") return { access: "denied" as const, note: "Uczeń nie udostępnia historii. Pomagaj bez niej i nie pytaj ponownie w tej rozmowie." };
        if (full("history")) return { access: "later" as const, note: ONE_OF_A_KIND };
        asked.add("history");
        options.onAsk({ type: "history" }, "pending");
        return { access: "asked" as const, note: "Uczeń widzi pytanie o zgodę." };
      },
    }),
    propose_training: tool({
      description: "Proponuje trening z zadań CKE. Aplikacja sama zapyta ucznia o zgodę i dopiero wtedy ułoży trening; nic nie rusza samo. topicKeys: klucze albo nazwy tematów (najwyżej 10).",
      inputSchema: proposalSchema,
      execute: async (proposal) => {
        const topics = topicKeysFor(proposal.topicKeys, proposal.subject);
        if ("unknown" in topics) return refuse("training", `Nie ma tematu „${topics.unknown}”. Weź klucz z near.`, { near: topics.near });
        const named = { ...proposal, topicKeys: topics.keys.slice(0, 10) };
        const problem = await proposalProblem(named, options.plan, deps);
        if (problem) {
          // Not one task on what was asked: nothing to repair. A length over the plan's, or one empty topic of several, is.
          const empty = !!named.topicKeys.length && (await Promise.all(named.topicKeys.map((key) => proposalProblem({ ...named, count: 1, topicKeys: [key] }, options.plan, deps)))).every(Boolean);
          return refuse("training", problem, empty ? { final: true, say: "W bazie nie ma jeszcze zadań CKE z tego tematu." } : {});
        }
        return request({ type: "create_practice", proposal: named }, { ask: "Trening jest na karcie, a aplikacja pyta ucznia o zgodę. Nie pytaj o nią w tekście.", done: "Uczeń zgodził się na to wcześniej: aplikacja układa trening. Uczeń rozpocznie go z karty." });
      },
    }),
    propose_course: tool({
      description: `Proponuje kurs z jednego tematu, gdy uczeń prosi o kurs, plan nauki tematu albo „pełny materiał”: 1–${MAX_STEPS - 1} kroki po kolei, każdy z tytułem i jednym zdaniem about (co wyjaśni). Examax sam dobiera do kroków zadania CKE i dodaje na końcu krok z zadaniami z całego tematu. topic to klucz albo nazwa; topic w kroku tylko wtedy, gdy krok ma własny klucz z concepts. Aplikacja sama zapyta ucznia o zgodę.`,
      inputSchema: courseSchema,
      execute: async (wanted) => {
        const planned = await deps.planCourse(wanted).catch(() => ({ problem: "Baza zadań jest chwilowo niedostępna. Powiedz, że kursu nie da się teraz ułożyć.", near: undefined, final: true, down: true }));
        if ("problem" in planned) return refuse("course", planned.problem, { final: planned.final, near: planned.near, say: "down" in planned ? "Kursu nie da się teraz ułożyć. Spróbuj za chwilę." : "W bazie jest za mało zadań CKE na kurs z tego tematu." });
        const { course, later } = planned;
        const result = await request({ type: "course", proposal: course }, { ask: "Kurs jest na karcie, a aplikacja pyta ucznia o zgodę. Nie pytaj o nią w tekście i nie przepisuj kroków.", done: "Kurs jest na karcie." });
        if (!result.ok) return result;
        const next = later?.map(({ name }) => `„${name}”`).join(", ");
        if (next) options.onResult?.("course", { settled: true, say: `Ten kurs jest z tematu „${course.topic.name}”. Następny może być: ${next}.` });
        return { ...result, steps: course.steps.map((step) => `${step.title}: ${step.tasks.length} zadań CKE`), ...(next ? { later: `Kurs jest z jednego tematu. Napisz jednym zdaniem, że następny może być: ${next}.` } : {}) };
      },
    }),
    propose_simulation: tool({
      description: "Proponuje symulację egzaminu: cały arkusz CKE z zegarem. Examax sam wybiera arkusz; paper podajesz tylko, gdy uczeń chce konkretny, kluczem z near. Aplikacja sama zapyta ucznia o zgodę; zegar włącza uczeń.",
      inputSchema: z.object({ subject: z.enum(["math", "polish", "english"]), paper: z.string().min(1).max(120).optional() }),
      execute: async ({ subject, paper }) => {
        const found = await deps.simulations().catch(() => null);
        if (!found) return refuse("simulation", "Arkusze są chwilowo niedostępne. Powiedz to jednym zdaniem.", { final: true, say: "Arkusze są chwilowo niedostępne. Spróbuj za chwilę." });
        if (found.spent) return refuse("simulation", `${found.spent} Powiedz to jednym zdaniem i nie proponuj symulacji.`, { final: true, say: found.spent });
        const papers = found.papers.filter((one) => one.subject === subject);
        if (!papers.length) return refuse("simulation", `${NO_PAPER} Powiedz to jednym zdaniem.`, { final: true, say: NO_PAPER });
        const picked = paper ? papers.find((one) => one.slug === paper || plainName(one.title) === plainName(paper)) : papers[0];
        if (!picked) return refuse("simulation", `Nie ma takiego arkusza do symulacji na egzaminie ucznia. Weź klucz z near.`, { near: papers.slice(0, 6).map(({ slug, title }) => ({ key: slug, name: title })) });
        return request({ type: "simulation", proposal: picked }, { ask: `Arkusz „${picked.title}” jest na karcie, a aplikacja pyta ucznia o zgodę. Nie pytaj o nią w tekście.`, done: "Arkusz jest na karcie." });
      },
    }),
    propose_roadmap_change: tool({
      description: "Proponuje jedną zmianę w roadmapie ucznia: mark_topic (opanowany), add_topic, remove_topic, remove_chapter albo prioritize (na początek, do 5 tematów po kolei). keys: klucze albo nazwy tematów (działu przy remove_chapter). Aplikacja sama zapyta ucznia o zgodę; nic nie zmienia się samo.",
      inputSchema: roadmapChangeSchema,
      execute: async (proposal) => {
        if (options.permissions !== null && !options.permissions.includes("plan")) return refuse("roadmap", "Ten korepetytor nie ma uprawnienia do planu nauki. Zmianę w roadmapie zaproponuje Korepetytor AI.", { final: true, say: "Zmianę w roadmapie zaproponuje Ci Korepetytor AI." });
        let keys = proposal.keys;
        if (proposal.change === "remove_chapter") keys = keys.map((key) => (CHAPTER_BY_ID[key] ? key : (Object.values(CHAPTER_BY_ID).find((chapter) => plainName(chapter.name) === plainName(key))?.id ?? key)));
        else {
          const topics = topicKeysFor(keys);
          if ("unknown" in topics) return refuse("roadmap", `Nie ma tematu „${topics.unknown}”. Weź klucz z near.`, { near: topics.near });
          keys = topics.keys.slice(0, 5);
        }
        const change = { ...proposal, keys };
        const problem = roadmapProblem(change);
        if (problem) return refuse("roadmap", problem);
        return request({ type: "roadmap", proposal: change }, { ask: "Zmiana jest na karcie, a aplikacja pyta ucznia o zgodę. Nie pytaj o nią w tekście.", done: "Uczeń zgodził się na to wcześniej: aplikacja zmienia roadmapę." });
      },
    }),
    save_memory: tool({
      description: "Zapisuje jedną krótką notatkę o uczniu do Pamięci Korepetytora (najwyżej 280 znaków), np. jak lubi się uczyć. Aplikacja sama zapyta ucznia o zgodę.",
      inputSchema: z.object({ text: z.string().min(1).max(280) }),
      execute: async ({ text }) => request({ type: "memory", text }, { ask: "Notatka jest na karcie, a aplikacja pyta ucznia o zgodę. Nie pytaj o nią w tekście.", done: "Notatka jest zapisana w Pamięci Korepetytora." }),
    }),
    get_task_help: tool({
      description: "Treść i klucz zadania z sesji ucznia, tylko gdy uczeń już na nie odpowiedział.",
      inputSchema: z.object({ sessionTaskId: z.string().uuid() }),
      execute: async ({ sessionTaskId }) => (await deps.taskHelp(sessionTaskId)) ?? { ok: false as const, problem: "To zadanie nie ma jeszcze odpowiedzi ucznia albo nie jest z jego sesji." },
    }),
  };
  return Object.fromEntries(Object.entries(tools).filter(([name]) => allowed[name as keyof typeof allowed])) as Partial<typeof tools>;
}
