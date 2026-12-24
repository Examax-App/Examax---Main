import type { SimulationProposal } from "@/lib/ai/simulation";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import type { Course } from "@/lib/ai/course";
import type { ChatAttachment } from "@/lib/dashboard/types";

/*
 * The app's side of the AI tutor route (app/api/dashboard/tutor/route.ts,
 * round 2026-11-21, B3). It asks once whether the route is available: without
 * an AI key it answers { available: false } and, in development only, the app stays on its local tutor
 * (lib/dashboard/tutor.ts). Only that plain
 * "no" does it: a probe or a message that fails never swaps the AI for the local
 * tutor behind the student's back (AI-core item 3), it says so. It sends only
 * the conversation's server id and the new message, with references the server resolves (an attached task or paper,
 * the conversation's purpose, a custom tutor's id), or the student's click in the permission pane (AI-core item 0).
 */

type RemoteState = "unknown" | "probing" | "on" | "off";
let state: RemoteState = BANK_MODE ? "unknown" : "off";
/** The longest a message waits for the probe (POL 4); after it, it goes to the route, whose own answer decides. */
const PROBE_WAIT_MS = 3_000;
let settled: Promise<void> | null = null;

/** Whether replies come from the AI route. The first call starts the one probe and answers "off" until it says otherwise. */
export function remoteTutor(): RemoteState {
  if (state === "unknown") {
    state = "probing";
    // 200 { available } (F2); a 204 is the older "on".
    const asked = fetch("/api/dashboard/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ probe: true }) })
      .then(async (response) => {
        const answer = response.status === 200 ? ((await response.json().catch(() => null)) as { available?: boolean } | null) : null;
        // Off only when the route says so, or isn't there at all. Any other failure is the message's to find out.
        // Never in production: a student must not get the local tutor's ready-made replies as if the AI had answered.
        // The route refuses the message there, which reads as "chwilowo niedostępny" and counts nothing.
        state = process.env.NODE_ENV === "development" && (answer?.available === false || response.status === 404) ? "off" : "on";
      })
      .catch(() => (state = "on"));
    settled = Promise.race([asked.then(() => {}), new Promise<void>((resolve) => setTimeout(resolve, PROBE_WAIT_MS))]);
  }
  return state;
}

/** Null when it is already known who answers; else resolves with the probe's answer, or after 3 s without one. */
export function tutorAnswering(): Promise<void> | null {
  return remoteTutor() === "probing" ? settled : null;
}

/** Asks the route again, now (the dev panel's "Tryb testowy AI" switch changes the answer). */
export function reprobeTutor() {
  if (!BANK_MODE || state === "probing") return;
  state = "unknown";
  remoteTutor();
}

/**
 * A question whose request never reached the server (C4) or met a limit, kept for the composer that shows its conversation: the
 * page may swap composers between the send and the failure, so the text waits here until one takes it.
 */
type LostDraft = { text: string; attachments: ChatAttachment[] };
const lostDrafts = new Map<string, LostDraft>();
/** The question "Nowa sesja" carries over: for the next composer with no conversation yet. */
export const NEXT_CHAT = "next";
export const keepLostDraft = (chatId: string, text: string, attachments: ChatAttachment[] = []) => void lostDrafts.set(chatId, { text, attachments });
/** The lost question of a conversation; `keep` leaves it for the composer that shows the conversation itself. */
export function takeLostDraft(chatId: string | null, keep = false) {
  if (!chatId) return null;
  const lost = lostDrafts.get(chatId) ?? null;
  if (!keep) lostDrafts.delete(chatId);
  return lost;
}

export type TrainingProposal = { subject: "math" | "polish" | "english"; exam: "e8" | "matura"; level: "basic" | "extended" | null; topicKeys: string[]; difficulty: "easy" | "medium" | "hard" | "mixed"; count: number; mode: "learning" | "test" };

/** A roadmap change the tutor proposed (propose_roadmap_change, E6): shown as a card, applied only after "Zezwól". */
export type RoadmapChange = { change: "mark_topic" | "add_topic" | "remove_topic" | "remove_chapter" | "prioritize" } & ({ keys: string[] } | { /** Saved before 20 Dec 2026. */ key: string });

/** What a message to the route carries: references only, never the prompt, the plan or anyone's data. */
export type RemoteRequest =
  | { chatId: string | null; message: string; attachment?: { kind: "task"; sessionTaskId: string } | { kind: "paper"; slug: string } | null; purpose?: "builder" | null; agentId?: string | null; /** Where a new conversation belongs: the exam profile, and the task it is about. */ profileId?: string | null; aboutTask?: string | null; /** Kept with the message, for the other devices. */ attachments?: ChatAttachment[] }
  | { chatId: string; consent: { /** The server message that asked. */ id: string; /** Which of its requests. */ item: string; allow: boolean; remember: boolean } }
  /** A course's step, opened: its explanation, written once (AI-TEACH item 3). `id`: the server message with the course. */
  | { chatId: string; step: { id: string; n: number } };

/** What the tutor asks permission for; "done" when the student's remembered choice already allows it. */
export type RemoteAsk = { item: string; state: "pending" | "done" } & ({ kind: "history" } | { kind: "training"; proposal: TrainingProposal } | { kind: "roadmap"; proposal: RoadmapChange } | { kind: "memory"; text: string } | { kind: "simulation"; proposal: SimulationProposal } | { kind: "course"; proposal: Course });

/** The server's verdict on a click: settled once. `first`: this click settled it; `memory`: whether the note was saved; `simulation`: the paper to open, null when it can't be started any more. */
export type Settled = { state: "done" | "declined"; first: boolean; memory?: boolean; simulation?: string | null };

export type RemoteReply =
  /** `id`: the reply on the server; `asks`: its requests for permission; `suggestions`: what fits it to tap next; `cut`: ended early, on its last whole sentence. */
  /** `memory`: a note was saved to Pamięć AI; `guard`: a refused message, `closed` after the third. */
  | { ok: true; chatId: string | null; id: string | null; text: string; asks: RemoteAsk[]; suggestions?: string[]; cut?: boolean; /** A course's step, written to its end. */ whole?: boolean; memory?: boolean; guard?: string; closed?: boolean }
  /**
   * A limit (EX429: the global ceiling), today's sessions ("day", EX429 ai_daily_limit), the month's AI budget ("month", EX429 ai_monthly_limit),
   * the session's messages used ("asked", EX410 message_limit) or its context ("full"); "network": the request never
   * reached the server; "gone": the conversation was deleted, here or on another device; "stopped": the student stopped it before a word; "sitting": a practice exam is running; "failed": anything else.
   */
  | { ok: false; refused: "limit" | "day" | "month" | "asked" | "full" | "network" | "gone" | "stopped" | "sitting" | "failed"; /** The session's context is spent (not merely closed). */ context?: boolean; /** Development only: the limit #limit shows. */ test?: "day" | "month" | "full"; resetsAt?: string; /** "failed" with nothing answered: the server counted neither the question nor the session. */ undone?: boolean }
  /** The route said there is no AI here: the caller answers with the local tutor. */
  | null;

/** One message to the AI tutor: the streamed reply read to its end. `onOpened`: the conversation's server id, before the first word. */
export async function askRemoteTutor(request: RemoteRequest, onDelta?: (text: string) => void, onSettled?: (settled: Settled) => void, onOpened?: (serverId: string) => void, /** A tool starts. */ onTool?: (name: string) => void): Promise<RemoteReply> {
  let response: Response;
  try {
    response = await fetch("/api/dashboard/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
  } catch {
    return { ok: false, refused: "network" };
  }
  if (response.status === 429 || response.status === 410) {
    const body = (await response.json().catch(() => ({}))) as { message?: string; resetsAt?: string; test?: boolean };
    // Test mode's #limit: the line in this conversation only (LIMIT, 19 Dec 2026).
    if (process.env.NODE_ENV === "development" && body.test) return { ok: false, refused: "full", test: body.message === "ai_daily_limit" ? "day" : body.message === "ai_monthly_limit" ? "month" : "full" };
    // Too many messages a minute isn't the day's limit: it reads as "chwilowo niedostępny".
    if (body.message === "rate_limited") return { ok: false, refused: "failed", undone: true };
    if (body.message === "ai_monthly_limit") return { ok: false, refused: "month", resetsAt: body.resetsAt };
    if (body.message === "message_limit") return { ok: false, refused: "asked" };
    if (body.message === "ai_daily_limit") return { ok: false, refused: "day", resetsAt: body.resetsAt };
    return { ok: false, refused: response.status === 429 ? "limit" : "full", context: body.message === "context_full", resetsAt: body.resetsAt };
  }
  // A signed-out 404 has no body; this one names the conversation.
  if (response.status === 404 && ((await response.json().catch(() => null)) as { message?: string } | null)?.message === "chat_not_found") return { ok: false, refused: "gone" };
  if (response.status === 409 && ((await response.json().catch(() => null)) as { message?: string } | null)?.message === "simulation_running") return { ok: false, refused: "sitting", undone: true };
  if (!response.ok || !response.body) return { ok: false, refused: "failed", undone: true };
  const serverId = response.headers.get("x-chat-id");
  if (serverId) onOpened?.(serverId);

  let text = "";
  type Done = { t: "done"; chatId: string | null; id?: string; asks?: RemoteAsk[]; suggestions?: string[]; end?: "cut"; whole?: boolean; text?: string; memory?: boolean; guard?: string; closed?: boolean };
  let done: Done | null = null;
  // A reply that breaks off keeps the words already shown (whole sentences: the route sends no half ones). The server
  // reads the model to its end either way, so the question stands and "Dalej" goes on from here.
  const broken = (): RemoteReply => (text.trim() ? { ok: true, chatId: serverId, id: null, text: text.trim(), asks: [], cut: true } : { ok: false, refused: "failed" });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<string>;
    try {
      chunk = await reader.read();
    } catch {
      return text.trim() ? broken() : { ok: false, refused: "network" };
    }
    const { value, done: end } = chunk;
    if (end) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as { t: "text"; v: string } | { t: "tool"; name: string } | ({ t: "settled" } & Settled) | Done | { t: "error"; code?: string; undone?: boolean; stopped?: boolean };
      if (event.t === "text") {
        text += event.v;
        onDelta?.(text);
      }
      else if (event.t === "tool") onTool?.(event.name);
      else if (event.t === "settled") onSettled?.(event);
      else if (event.t === "done") done = event;
      else if (event.stopped) return { ok: false, refused: "stopped", undone: event.undone === true };
      else if (event.code === "EX404") return { ok: false, refused: "gone" };
      else return text.trim() ? broken() : { ok: false, refused: "failed", undone: event.undone === true };
    }
  }
  return done ? { ok: true, chatId: done.chatId, id: done.id ?? null, text: (done.text ?? text).trim(), asks: done.asks ?? [], ...(done.suggestions?.length ? { suggestions: done.suggestions } : {}), ...(done.end === "cut" ? { cut: true } : {}), ...(done.whole ? { whole: true } : {}), ...(done.memory ? { memory: true } : {}), ...(done.guard ? { guard: done.guard } : {}), ...(done.closed ? { closed: true } : {}) } : broken();
}

/**
 * Asked once as the dashboard shell mounts (DashboardShell), so the first message of a session can already go to the
 * route. Never on import (F2): pages outside the panel (/login, the site's 404) load this module too.
 */
export function warmRemoteTutor() {
  remoteTutor();
}

/** "Zatrzymaj": ends the reply being written in a conversation. What was shown stays; the stream itself says how it ended. */
export async function stopRemote(serverId: string): Promise<boolean> {
  return fetch("/api/dashboard/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chatId: serverId, stop: true }) })
    .then(async (response) => response.ok && ((await response.json()) as { stopped?: boolean }).stopped === true)
    .catch(() => false);
}
