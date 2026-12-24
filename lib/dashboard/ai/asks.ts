import type { AskKind } from "@/lib/ai/permission";
import { stepsCount, tasks } from "@/lib/dashboard/content";
import { CHAPTER_BY_ID, TOPICS } from "@/lib/dashboard/curriculum";
import type { Chat, ChatMessage, ChatRequest, TutorAction } from "@/lib/dashboard/types";

/*
 * What waits for the student's permission in a conversation (AI-core item 0): the one pane over the composer reads it
 * from here (components/dashboard/ai/Thread.tsx), and its click settles it (lib/dashboard/store.ts `answerAsk`).
 */

/** The kinds the server knows, and the exam profile switch, which only the local tutor offers and is asked every time. */
export type PaneKind = AskKind | "profile";

/** `message` and `request`: the reply and which of its requests; the history's has neither here. `serverId`, `item`: the same on the server, when the AI tutor asked. */
export type PendingAsk = { kind: PaneKind; message: ChatMessage | null; request: ChatRequest | null; serverId: string | null; item: string };

export const kindOf = (action: TutorAction): PaneKind => (action.type === "create_practice" ? "training" : action.type === "remember" ? "memory" : action.type === "switch_profile" ? "profile" : action.type === "course" || action.type === "simulation" ? action.type : "roadmap");

/** The request the pane shows now: the oldest one waiting, so several come one after another. Nothing while a reply is arriving. */
export function pendingAsk(chat: Chat | null | undefined): PendingAsk | null {
  if (!chat || chat.messages.some((message) => message.streaming)) return null;
  if (chat.ask) return { kind: "history", message: null, request: null, serverId: chat.ask.id, item: chat.ask.item };
  const waiting = chat.messages.flatMap((message) => (message.actions ?? []).filter((request) => request.state === "pending").map((request) => ({ message, request })));
  // In the builder each proposal refines the last one, so only the newest is asked about.
  const next = chat.purpose === "builder" ? waiting.at(-1) : waiting[0];
  return next ? { kind: kindOf(next.request.action), ...next, serverId: next.message.serverId ?? null, item: next.request.id } : null;
}

/** The pane's one line: what the tutor wants to do. */
export function askTitle(ask: PendingAsk): string {
  const action = ask.request?.action;
  const name = (topicId: string) => `„${TOPICS[topicId]?.name ?? topicId}”`;
  switch (action?.type) {
    case undefined:
      return "Korepetytor chce zobaczyć Twoją historię nauki";
    case "create_practice":
      return `Korepetytor chce ułożyć trening „${action.config.title}”: ${tasks(action.config.count)}`;
    case "remember":
      return "Korepetytor chce zapisać notatkę w Pamięci AI";
    case "mark_topic":
      return `Korepetytor chce oznaczyć ${name(action.topicId)} jako opanowany temat`;
    case "add_topic":
      return `Korepetytor chce dodać ${name(action.topicId)} do roadmapy`;
    case "remove_topic":
      return `Korepetytor chce usunąć ${name(action.topicId)} z roadmapy`;
    case "remove_chapter":
      return `Korepetytor chce usunąć dział „${CHAPTER_BY_ID[action.chapterId]?.name ?? ""}” z roadmapy`;
    case "prioritize":
      return `Korepetytor chce przesunąć ${action.topicIds.map(name).join(", ")} na początek roadmapy`;
    case "course":
      return `Korepetytor chce ułożyć kurs „${action.course.title}”: ${stepsCount(action.course.steps.length)}`;
    case "simulation":
      return `Korepetytor proponuje symulację: ${action.paper.title}`;
    case "switch_profile":
      return "Korepetytor chce przełączyć profil egzaminu";
  }
}
