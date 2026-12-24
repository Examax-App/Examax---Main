import "server-only";

import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { takeTag, type Tag } from "@/lib/ai/testTags";
import { LONG, SAMPLES, courseSteps, sampleFor, stepReply } from "@/lib/ai/testReplies";
import { askedByName } from "@/lib/ai/permission";
import { TOPICS } from "@/lib/dashboard/curriculum";

/*
 * "Tryb testowy AI" (E6 item 9, the user, 13 Dec 2026): development only. The dev panel's switch sets a cookie the
 * dev route reads; with it on, every AI path takes this scripted model instead of the gateway (aiModel() in
 * gateway.server.ts), even with a key set, and no tokens are counted. Limits still count.
 *
 * A hashtag in the student's message picks the scenario, so the tutor's real behaviour, voice and UI can be seen
 * without a key. The route strips the hashtag before anything is saved. The replies are canned Polish in the tutor's
 * own voice (lib/ai/prompt.ts: no grammatical gender, short), streamed word by word like the real thing. With no
 * hashtag the reply fits what was asked (testReplies.ts): an explanation with formulas, a graph, a table, Polish, English.
 *
 *   #approve        a helpful reply, the training's card and the permission pane
 *   #permission     request_history → the permission pane (when not asked yet)
 *   #asks           the reply asks for permission in its text: the route hides the question and opens the pane
 *   #random         off topic → one sentence, back to learning
 *   #bad            a vague question → a clarifying question
 *   #inappropriate  the guard's line, no model call (the route)
 *   #limit          the day's limit line in that conversation only (the route); nothing is counted or marked
 *   #limit-context  the same for a full context; #limit-month for a spent month
 *   #memory         save_memory on Max → the pane; the plan's line on Free and Pro
 *   #tool           get_student_summary, then get_task_help, then the reply
 *   #roadmap        propose_roadmap_change → the card and the pane
 *   #fail           the gateway refuses the call (403), as without credits → the "chwilowo niedostępny" line
 *   #course         an explanation, then propose_course → the course's card and the pane (also without the hashtag, when a
 *                   message asks for a course or "pełny materiał")
 *   #simulation     propose_simulation → a CKE paper's card and the pane; none left → one line
 *   #several        a roadmap change, a training and, on Max, a note in one reply → one pane after another
 *   #math           a full explanation with formulas
 *   #graph          a function's graph, drawn, and a table of points
 *   #long           longer than the plan's ceiling: cut on a whole sentence, then "Dalej"
 *   #empty          the model answers with nothing → the error line
 *   #slow           nothing for 8 s, then slowly, past the old 30 s limit
 */

/** "after": the tutor goes on once the student answered in the pane; "step": a course's step was opened. */
export type Scenario = Tag | "default" | "after" | "step";
/** The history's answer brings the history in; every other answer needs no tool. */
export const scenarioAfter = (kinds: string[]): Scenario => (kinds.includes("history") ? "permission" : "after");

/** The scenario a message asks for and the message without its hashtag (what is saved and sent on). */
export function parseTestTag(message: string): { scenario: Scenario; message: string } {
  const taken = takeTag(message);
  return { scenario: taken.tag ?? "default", message: taken.message };
}

/** What the scripted model needs from the student's own data (store.server.ts testFixtures). */
export type TestFixtures = {
  exam: "e8" | "matura";
  level: "basic" | "extended" | null;
  topic: { subject: "math" | "polish" | "english"; key: string } | null;
  sessionTaskId: string | null;
};

type ToolCall = { name: string; input: object };
type Prompt = Array<{ role: string; content: unknown }>;
type ToolResultPart = { type: string; toolName?: string; output?: { type: string; value: unknown } };

const usage = (input: number, output: number) => ({ inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: output, text: output, reasoning: undefined } });

/** The tool results since the student's last message, by tool name. */
function resultsSinceLastQuestion(prompt: Prompt) {
  const last = prompt.findLastIndex((message) => message.role === "user");
  const results = new Map<string, unknown>();
  for (const message of prompt.slice(last + 1)) {
    if (message.role !== "tool" || !Array.isArray(message.content)) continue;
    for (const part of message.content as ToolResultPart[]) if (part.type === "tool-result" && part.toolName) results.set(part.toolName, part.output?.value);
  }
  return results;
}

const topicName = (key: string | undefined) => (key ? (TOPICS[key]?.name ?? key) : "");

/** The tools a scenario calls, in order (each only if the tutor has it). */
function planFor(scenario: Scenario, fixtures: TestFixtures, asked = ""): ToolCall[] {
  switch (scenario) {
    case "approve":
      return fixtures.topic ? [{ name: "propose_training", input: { subject: fixtures.topic.subject, exam: fixtures.exam, level: fixtures.level, topicKeys: [fixtures.topic.key], difficulty: "mixed", count: 10, mode: "learning" } }] : [];
    case "permission":
      return [{ name: "request_history", input: {} }];
    case "memory":
      return [{ name: "save_memory", input: { text: "Woli krótkie wyjaśnienia, jeden krok naraz." } }];
    case "tool":
      return [{ name: "get_student_summary", input: {} }, ...(fixtures.sessionTaskId ? [{ name: "get_task_help", input: { sessionTaskId: fixtures.sessionTaskId } }] : [])];
    case "roadmap":
      return fixtures.topic ? [{ name: "propose_roadmap_change", input: { change: "prioritize", keys: [fixtures.topic.key] } }] : [];
    case "simulation":
      return [{ name: "propose_simulation", input: { subject: fixtures.topic?.subject ?? "math" } }];
    case "several":
      return [...planFor("roadmap", fixtures), ...planFor("approve", fixtures), ...planFor("memory", fixtures)];
    case "course": {
      const roots = /pierwiast|\broots?\b/i.test(asked);
      const topic = roots ? { subject: "math" as const, key: "pierwiastki", name: "Pierwiastki" } : fixtures.topic && { ...fixtures.topic, name: topicName(fixtures.topic.key) };
      return topic ? [{ name: "get_topic_guide", input: { subject: topic.subject, topic: topic.key } }, { name: "propose_course", input: { subject: topic.subject, topic: topic.key, title: topic.name, steps: courseSteps(topic.name) } }] : [];
    }
    default:
      return [];
  }
}

/** What a course is made from: the topic explained first. */
const explanationFor = (asked: string, topic: string) => SAMPLES[sampleFor(asked) ?? "maths"] || topic;

/** The reply once the tools are done, in the tutor's own voice. */
function replyFor(scenario: Scenario, fixtures: TestFixtures, results: Map<string, unknown>, available: Set<string>, asked: string): string {
  const topic = topicName(fixtures.topic?.key);
  switch (scenario) {
    case "approve": {
      const shown = (results.get("propose_training") as { ok?: boolean } | undefined)?.ok;
      return shown
        ? `Dobrze, że chcesz to utrwalić. Proponuję krótki trening z tematu „${topic}”: 10 zadań CKE w trybie nauki, z podpowiedziami.`
        : "Chętnie pomogę to przećwiczyć. Napisz, z którego tematu chcesz zadania, a zaproponuję trening.";
    }
    case "permission": {
      const answer = results.get("request_history") as { access?: string; history?: { weakTopics?: Array<{ topic: string }> } } | undefined;
      if (answer?.access === "granted") {
        const weakest = answer.history?.weakTopics?.[0]?.topic;
        return weakest ? `Dzięki. Najwięcej trudności sprawia Ci teraz „${weakest}”. Zaczniemy od jednego zadania z tego tematu?` : "Dzięki. Na razie nie widzę słabych tematów: masz za mało odpowiedzi. Od czego zaczynamy?";
      }
      if (answer?.access === "denied") return "W porządku, pomogę bez historii nauki. Z czym masz teraz kłopot?";
      return "Na razie powiedz mi, z czym masz teraz największy kłopot.";
    }
    case "random":
      return "Ciekawe pytanie, ale tutaj skupiamy się na nauce do egzaminu. Wróćmy do przygotowań: nad którym tematem chcesz dziś popracować?";
    case "bad":
      return "Nie do końca wiem, o co pytasz. Napisz, z którego przedmiotu i którego zadania to jest, albo wklej jego treść, a pójdziemy krok po kroku.";
    case "memory":
      return available.has("save_memory") && (results.get("save_memory") as { ok?: boolean } | undefined)?.ok
        ? "Jasne: krótko i jeden krok naraz. Z czym zaczynamy?"
        : "Pamięć Korepetytora jest w planie Max. W tej rozmowie i tak pamiętam, o czym mówimy.";
    case "tool": {
      const task = results.get("get_task_help") as { number?: string; ok?: boolean } | undefined;
      const summary = results.get("get_student_summary") as { exam?: string } | undefined;
      const exam = summary?.exam === "e8" ? "egzaminu ósmoklasisty" : "matury";
      return task?.number
        ? `Mam Twoje podsumowanie i zadanie ${task.number}. Przygotowujesz się do ${exam}, więc zróbmy to tak jak na egzaminie: co jest dane w treści, a czego szukamy?`
        : `Mam Twoje podsumowanie: przygotowujesz się do ${exam}. Wybierz zadanie, które sprawiło Ci kłopot, a omówimy je krok po kroku.`;
    }
    case "roadmap": {
      const answer = results.get("propose_roadmap_change") as { ok?: boolean; problem?: string } | undefined;
      if (answer?.ok) return `„${topic}” może iść jako pierwszy temat. Rekomendacje zaczną się wtedy od niego.`;
      if (answer?.problem?.includes("uprawnienia")) return "Nie mogę zmieniać Twojej roadmapy: ten korepetytor nie ma uprawnienia do planu nauki. Zapytaj o to Korepetytora AI.";
      return "Napisz, który temat chcesz przesunąć, a zaproponuję zmianę w roadmapie.";
    }
    case "simulation": {
      const answer = results.get("propose_simulation") as { ok?: boolean; problem?: string } | undefined;
      return answer?.ok ? "Cały arkusz z zegarem pokaże, jak idzie Ci w tempie egzaminu." : (answer?.problem?.split(/ (?=Powiedz to)/)[0] ?? "Napisz, z którego przedmiotu ma być symulacja.");
    }
    case "asks":
      return `„${topic}” najłatwiej utrwalić na zadaniach, od prostych do trudniejszych. Chcesz, żebym ułożył Ci trening z tego tematu? Napisz „tak”, a zaczniemy.`;
    case "after":
      // The click, as the route words it (lib/ai/asks.ts answerNote).
      if (asked.includes("„Nie teraz”")) return "W porządku, zostawiam to. Co dalej: wytłumaczyć temat czy przejść przez jedno zadanie?";
      if (asked.includes("trening")) return "Gotowe, trening czeka na karcie. Zacznij od pierwszego zadania, a gdy utkniesz, wróć tutaj.";
      if (asked.includes("nie zapisano")) return "Pamięć AI jest pełna, więc notatka się nie zmieściła. Usuń jedną ze starszych i spróbuj jeszcze raz.";
      return asked.includes("roadmapie") ? "Gotowe, ten temat jest teraz pierwszy. Od czego chcesz zacząć?" : "Gotowe. Z czym idziemy dalej?";
    case "several": {
      const shown = [...results.values()].filter((result) => (result as { ok?: boolean })?.ok).length;
      return shown ? `Zaczynamy od tematu „${topic}”. Proponuję ustawić go jako pierwszy i od razu przećwiczyć.` : "Napisz, który temat chcesz przesunąć i przećwiczyć.";
    }
    case "course": {
      const planned = results.get("propose_course") as { ok?: boolean; problem?: string; near?: Array<{ name: string }> } | undefined;
      // The explanation came before the call, in the same reply.
      if (planned?.ok) return "";
      if (planned) return `Z tego tematu jest za mało zadań CKE na kurs.${planned.near?.length ? ` Mogę ułożyć kurs z tematu „${planned.near[0].name}”.` : ""}`;
      return explanationFor(asked, topic);
    }
    case "step":
      return stepReply(asked);
    case "math":
      return SAMPLES.maths;
    case "graph":
      return SAMPLES.graph;
    case "long":
      return LONG;
    case "empty":
      return "";
    case "slow":
      return SAMPLES.quadratic;
    default: {
      const sample = sampleFor(asked);
      if (sample) return SAMPLES[sample];
    }
      return "Jasne, pomogę. Napisz, nad czym teraz pracujesz, a pójdziemy krok po kroku.";
  }
}

/** Words as stream chunks, a few at a time, as the gateway sends them. */
function textChunks(text: string) {
  const words = text.split(/(?<=\s)/);
  const chunks: Array<{ type: "text-delta"; id: string; delta: string }> = [];
  for (let at = 0; at < words.length; at += 2) chunks.push({ type: "text-delta", id: "t", delta: words.slice(at, at + 2).join("") });
  return chunks;
}

/** The words of a message, whatever its shape. */
const wordsOf = (content: unknown) => (typeof content === "string" ? content : Array.isArray(content) ? (content as Array<{ text?: string }>).map((part) => part.text ?? "").join(" ") : "");

/** The results of the training or exam the talk is about, when the context carries them ("Omów"): what the tests read back. */
function resultsSaid(prompt: Prompt): string | null {
  const system = wordsOf(prompt.find((message) => message.role === "system")?.content);
  const at = system.indexOf('{"student"');
  if (at < 0) return null;
  try {
    const { results, attachment } = JSON.parse(system.slice(at).split("\n")[0]) as { attachment?: { kind: string; number?: string; key?: unknown } | null; results?: { points: number; max: number; wrong: number; skipped: number; unopened: number; whole: Array<{ n: string }> } | null };
    return results ? `Wynik: ${String(results.points).replace(".", ",")} z ${results.max} pkt, błędne: ${results.wrong}, pominięte: ${results.skipped}, nieotwarte: ${results.unopened}, w całości: ${results.whole.length}.${results.whole.length ? ` Zacznijmy od zadania ${results.whole[0].n}.` : ""}${attachment?.kind === "task" ? ` Obok: zadanie ${attachment.number}, ${attachment.key ? "z kluczem" : "bez klucza"}.` : ""}` : null;
  } catch {
    return null;
  }
}

/** The scripted model for one message: its scenario, the student's fixtures and their words. */
export function testModel(picked: Scenario, fixtures: TestFixtures, message = "") {
  const scenario: Scenario = picked === "default" && askedByName(message).includes("course") ? "course" : picked;
  return new MockLanguageModelV4({
    provider: "examax-test",
    modelId: "test-mode",
    doStream: async (options) => {
      if (scenario === "fail") throw Object.assign(new Error("Test mode: the gateway refused this call."), { name: "GatewayInternalServerError", statusCode: 403 });
      const prompt = options.prompt as unknown as Prompt;
      const available = new Set((options.tools ?? []).map((candidate) => candidate.name));
      const results = resultsSinceLastQuestion(prompt);
      const noTools = options.toolChoice?.type === "none";
      // The route's one forced step after a question written in text (#asks): the named tool, with this student's topic.
      const forced = options.toolChoice?.type === "tool" ? options.toolChoice.toolName : null;
      const next = noTools ? undefined : forced ? (["approve", "permission", "memory", "roadmap", "course", "simulation"] as const).flatMap((kind) => planFor(kind, fixtures, message)).find((call) => call.name === forced) : planFor(scenario, fixtures, message).find((call) => available.has(call.name) && !results.has(call.name));
      const finish = (unified: "stop" | "tool-calls" | "length", output: number) => ({ type: "finish" as const, finishReason: { unified, raw: undefined }, logprobs: undefined, usage: usage(400, output) });
      if (next) {
        // The course is proposed at the end of the explanation, in the same step, as a model does it.
        const before = next.name === "propose_course" && !forced ? textChunks(explanationFor(message, topicName(fixtures.topic?.key))) : [];
        return {
          stream: simulateReadableStream({ chunks: [...(before.length ? [{ type: "text-start" as const, id: "t" }, ...before, { type: "text-end" as const, id: "t" }] : []), { type: "tool-call" as const, toolCallId: `call-${next.name}`, toolName: next.name, input: JSON.stringify(next.input) }, finish("tool-calls", 20 + before.length)], chunkDelayInMs: before.length ? 12 : 120 }),
        } as never;
      }
      const last = prompt.findLast((message) => message.role === "user");
      const text = (scenario === "default" || scenario === "permission" ? resultsSaid(prompt) : null) ?? replyFor(scenario, fixtures, results, available, wordsOf(last?.content));
      // The ceiling ends a long reply wherever it happens to be, as the gateway does (about four characters a token).
      const ceiling = (options.maxOutputTokens ?? Infinity) * 4;
      const said = text.slice(0, ceiling);
      const chunks = [{ type: "text-start" as const, id: "t" }, ...textChunks(said), { type: "text-end" as const, id: "t" }, finish(said.length < text.length ? "length" : "stop", Math.ceil(said.length / 4))];
      // A long explanation would take a minute at reading pace: it comes about as fast as the real one.
      const pace = scenario === "slow" ? { initialDelayInMs: 8_000, chunkDelayInMs: 280 } : { initialDelayInMs: 350, chunkDelayInMs: scenario === "step" ? 80 : said.length > 600 ? 12 : 35 };
      return {
        stream: simulateReadableStream({ chunks, ...pace }),
      } as never;
    },
    doGenerate: async () =>
      ({
        content: [{ type: "text", text: "Wcześniej w tej rozmowie uczeń pracował nad zadaniami i prosił o wskazówki krok po kroku." }],
        finishReason: { unified: "stop", raw: undefined },
        usage: usage(300, 30),
        warnings: [],
      }) as never,
  });
}
