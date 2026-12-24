"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { MeChat, MeChatAsk, MeCourse, MeChatPage, MeChatThread } from "@/lib/dashboard/data/me";
import type { RemoteAsk } from "@/lib/dashboard/ai/remote";
import { actionOf, applyServer, chatDeletions, chatInFlight, getState, openingsNamed } from "@/lib/dashboard/store";
import { changeCount, renameWaiting, useSyncStatus } from "@/lib/dashboard/sync";
import type { Chat, ChatMessage, ChatRequest, DashboardState } from "@/lib/dashboard/types";

/*
 * The student's conversations, the same on every device (CHATS part 2, 20 Dec 2026). The server writes them; this
 * browser keeps a copy. sync.ts reads the newest 100 after the core snapshot, without their messages, and the sidebar
 * the next 100 as its list reaches the end; a conversation's messages come when it is opened. The server wins: one
 * it no longer has leaves this browser, but only a page that covers its date says so. Conversations the local tutor
 * answered (no AI key) have no server copy and stay in this browser on purpose. Nothing is streamed across devices: an
 * answer being written elsewhere shows here once it is saved and the conversation is opened again.
 */

type Paging = { next: string | null; loading: boolean; total: number };
let paging: Paging = { next: null, loading: false, total: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<Paging>) => {
  paging = { ...paging, ...patch };
  for (const listener of listeners) listener();
};
const START: Paging = paging;

/** Whether older conversations are still on the server only, how many there are in all, and whether a page is on its way. */
export function useChatPaging() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => paging,
    () => START,
  );
}

/** How many conversations the student has: this browser's, and those on the server its list hasn't reached. */
export function useChatCount(chats: Chat[]) {
  const { next, total } = useChatPaging();
  return chats.length + (next ? Math.max(0, total - chats.filter((chat) => chat.remoteId).length) : 0);
}

/** The task a conversation is about, as this browser knows its practice (a restored one has the session's own id). */
function contextOf(draft: DashboardState, about: MeChat["about"]): Chat["context"] {
  if (!about) return undefined;
  return { practiceId: draft.practices.find((practice) => practice.bankSessionId === about.sessionId)?.id ?? about.sessionId, questionId: about.taskId };
}

/** The server's row over this browser's copy; the messages stay as they are. */
function applyRow(draft: DashboardState, chat: Chat, row: MeChat) {
  // Rows from before 20 Dec 2026 have no name there; a rename still on its way is newer than the server's.
  if (row.title && !renameWaiting(row.id)) chat.title = row.title;
  chat.profileId = row.profileId ?? "";
  if (row.agentId && draft.agents.some((agent) => agent.id === row.agentId)) chat.agentId = row.agentId;
  if (row.purpose) chat.purpose = row.purpose;
  chat.context ??= contextOf(draft, row.about);
  chat.createdAt = row.createdAt;
  chat.updatedAt = row.updatedAt ?? chat.updatedAt;
  // Left here ("Nowa rozmowa") stays left here, though the server still has it open.
  const closedAt = row.session?.closedAt ?? chat.session?.closedAt;
  if (row.session) chat.session = { startedAt: row.session.startedAt, used: row.session.used, ...(closedAt ? { closedAt } : {}), ...(row.session.guarded || chat.session?.guarded ? { guarded: true } : {}) };
}

/** A conversation the server no longer has, open on this page: the shell says so and a new one takes its place. */
function leave(ids: string[]) {
  for (const id of ids) if (window.location.pathname.endsWith(`/${id}`)) window.dispatchEvent(new CustomEvent("examax:chat-gone", { detail: id }));
}

/** One page into the store. `known`: the server ids this browser held when it asked; only those can be found missing. */
function applyPage(page: MeChatPage, before: string | null, known: Set<string>) {
  const rows = new Map(page.chats.map((row) => [row.id, row]));
  const covers = (at: string) => (page.next === null || Date.parse(at) >= Date.parse(page.next)) && (before === null || Date.parse(at) < Date.parse(before));
  const gone: string[] = [];
  applyServer((draft) => {
    const held = new Set<string>();
    draft.chats = draft.chats.filter((chat) => {
      if (!chat.remoteId) return true;
      held.add(chat.remoteId);
      if (chatInFlight(chat.id)) return true;
      const row = rows.get(chat.remoteId);
      if (row) applyRow(draft, chat, row);
      else if (known.has(chat.remoteId) && covers(chat.createdAt)) {
        gone.push(chat.id);
        return false;
      }
      return true;
    });
    for (const row of page.chats) {
      // Opened a moment ago and nothing saved in it yet: there is nothing to show.
      if (held.has(row.id) || !row.updatedAt) continue;
      const chat: Chat = { id: row.id, remoteId: row.id, profileId: "", agentId: "tutor", title: "Nowa rozmowa", messages: [], unread: true, createdAt: row.createdAt, updatedAt: row.updatedAt };
      applyRow(draft, chat, row);
      draft.chats.push(chat);
    }
  });
  leave(gone);
}

async function read(before: string | null): Promise<MeChatPage | null> {
  // A change or a deletion made here while the page was on its way is newer than the page: it is read again.
  for (let tries = 0; tries < 4; tries++) {
    const seen = `${changeCount()} ${chatDeletions()}`;
    const known = new Set(getState().chats.flatMap((chat) => (chat.remoteId ? [chat.remoteId] : [])));
    let page: MeChatPage;
    try {
      const response = await fetch(`/api/dashboard/me?parts=chats${before ? `&before=${encodeURIComponent(before)}` : ""}`, { cache: "no-store" });
      if (!response.ok) return null;
      page = (await response.json()) as MeChatPage;
    } catch {
      return null;
    }
    // One being opened here right now learns its server id first, so the list doesn't add it a second time.
    await openingsNamed();
    if (`${changeCount()} ${chatDeletions()}` !== seen) continue;
    applyPage(page, before, known);
    return page;
  }
  return null;
}

/** The newest page: once the core snapshot is in, on reconnect, after a refused change and after a clear. A failed read leaves this browser's copy. */
export async function refreshChats() {
  set({ loading: true });
  const page = await read(null);
  set({ loading: false, ...(page ? { next: page.next, total: page.total } : {}) });
}

/** The next older page (the sidebar, as its list reaches the end). */
export async function loadMoreChats() {
  if (paging.loading || !paging.next) return;
  set({ loading: true });
  const page = await read(paging.next);
  set({ loading: false, ...(page ? { next: page.next, total: page.total } : {}) });
}

/* ── One conversation's messages ─────────────────────────────────────────── */

type ServerMessage = MeChatThread["messages"][number];

/** The requests as the app's own actions; an answered one carries its answer, so it can't be given again. */
const requestsOf = (asks: MeChatAsk[] = []): ChatRequest[] =>
  asks.flatMap((ask) => {
    const action = actionOf(ask as unknown as RemoteAsk);
    return action ? [{ id: ask.item, action, state: ask.state }] : [];
  });

/** The server's answer over this browser's, with what only this browser knows about the action (the training it built). */
const mergeRequests = (mine: ChatRequest[] = [], theirs: ChatRequest[] = []): ChatRequest[] =>
  theirs.length ? theirs.map((request) => {
    const own = mine.find((candidate) => candidate.id === request.id);
    return own ? { ...own, state: request.state === "pending" ? own.state : request.state } : request;
  }) : mine;

function messageOf(message: ServerMessage): ChatMessage {
  const actions = requestsOf(message.asks);
  return {
    id: message.id,
    serverId: message.id,
    role: message.role,
    text: message.text,
    at: message.at,
    ...(message.attachments ? { attachments: message.attachments } : {}),
    ...(actions.length ? { actions } : {}),
    ...(message.feedback ? { feedback: message.feedback } : {}),
    ...(message.reported ? { reported: message.reported } : {}),
    ...(/„Dalej”/.test(message.text.slice(-120)) ? { suggestions: ["Dalej"] } : message.suggestions?.length ? { suggestions: message.suggestions } : {}),
  };
}

/**
 * The server's messages with what only this browser knows about them (the training a card built, the follow-ups), and
 * its own lines (an error, a refused question) where they stood.
 */
export function mergeMessages(local: ChatMessage[], server: ServerMessage[]): ChatMessage[] {
  const own = (message: ChatMessage) => !!(message.local || message.refused);
  const taken = new Set<ChatMessage>();
  // The local copy behind each merged message, to put this browser's own lines back after it.
  const placed = new Map<ChatMessage, ChatMessage>();
  const merged: ChatMessage[] = [];
  for (const row of server) {
    // A request with no words is the pane's, never a bubble.
    if (!row.text && (row.asks ?? []).every((ask) => ask.kind === "history")) continue;
    const theirs = messageOf(row);
    const mine = local.find((message) => !taken.has(message) && !own(message) && message.serverId === row.id) ?? local.find((message) => !taken.has(message) && !own(message) && !message.serverId && message.role === row.role && message.text.trim() === row.text);
    if (!mine) {
      merged.push(theirs);
      continue;
    }
    taken.add(mine);
    const actions = mergeRequests(mine.actions, theirs.actions);
    const message: ChatMessage = {
      ...theirs,
      ...mine,
      serverId: row.id,
      text: row.text,
      ...(actions.length ? { actions } : {}),
      ...((theirs.feedback ?? mine.feedback) ? { feedback: theirs.feedback ?? mine.feedback } : {}),
      ...((theirs.reported ?? mine.reported) ? { reported: theirs.reported ?? mine.reported } : {}),
    };
    merged.push(message);
    placed.set(mine, message);
  }
  let after: ChatMessage | null = null;
  for (const message of local) {
    if (!own(message)) {
      after = placed.get(message) ?? after;
      continue;
    }
    const at: number = after ? merged.indexOf(after) + 1 : 0;
    // "Spróbuj ponownie" under a question the server has answered since has nothing left to try.
    if (message.retry && after && !own(after) && at < merged.length) continue;
    merged.splice(at, 0, message);
    after = message;
  }
  return merged;
}

const answering = (chat: Chat) => chatInFlight(chat.id) || chat.messages.some((message) => message.streaming);

/** Reads a conversation's messages from the server; "skipped" when there is nothing to read or it is being written in right now. */
async function readThread(chatId: string): Promise<"read" | "skipped" | "failed"> {
  const held = getState().chats.find((chat) => chat.id === chatId);
  if (!held?.remoteId || answering(held)) return "skipped";
  const signature = (chat: Chat) => JSON.stringify(chat.messages);
  const seen = signature(held);
  let thread: MeChatThread | null;
  try {
    const response = await fetch(`/api/dashboard/me?parts=chat&id=${held.remoteId}`, { cache: "no-store" });
    // A signed-out 404 has no body; this one names the conversation.
    if (response.status === 404 && ((await response.json().catch(() => null)) as { message?: string } | null)?.message === "chat_not_found") thread = null;
    else if (!response.ok) return "failed";
    else thread = (await response.json()) as MeChatThread;
  } catch {
    return "failed";
  }
  const now = getState().chats.find((chat) => chat.id === chatId);
  // Asked, answered or rated here meanwhile: this browser's copy is the newer one.
  if (!now || answering(now) || signature(now) !== seen) return "skipped";
  applyServer((draft) => {
    if (!thread) {
      draft.chats = draft.chats.filter((chat) => chat.id !== chatId);
      return;
    }
    const chat = draft.chats.find((candidate) => candidate.id === chatId)!;
    applyRow(draft, chat, thread.chat);
    chat.messages = mergeMessages(chat.messages, thread.messages);
    const history = thread.messages.flatMap((message) => (message.asks ?? []).filter((ask) => ask.kind === "history").map((ask) => ({ id: message.id, ...ask }))).at(-1);
    if (history?.state === "pending") chat.ask = { id: history.id, item: history.item };
    else delete chat.ask;
    delete chat.unread;
    const first = thread.messages.find((message) => message.role === "user");
    if (chat.title === "Nowa rozmowa" && first) chat.title = first.text.slice(0, 60);
  });
  if (!thread) leave([chatId]);
  return "read";
}

/** Reads a conversation's messages as it is opened. `failed`: they couldn't be read; `retry` reads them again. */
export function useChatThread(chat: Chat) {
  const ready = useSyncStatus() === "server";
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  // Asked in before its messages came: they are read once the answer is in.
  const waiting = !!chat.unread && chat.messages.some((message) => message.streaming);
  useEffect(() => {
    if (!ready || waiting) return;
    let left = false;
    void readThread(chat.id).then((result) => {
      if (!left) setFailed(result === "failed");
    });
    return () => {
      left = true;
    };
  }, [chat.id, ready, waiting, tries]);
  return {
    failed,
    retry: () => {
      setFailed(false);
      setTries((count) => count + 1);
    },
  };
}

/**
 * The student's courses as the server has them, read when Materiały opens: a conversation's messages come only when it
 * is opened, so on a new device its course would be missing from the list until then.
 */
export function useServerCourses(): MeCourse[] {
  const ready = useSyncStatus() === "server";
  const [courses, setCourses] = useState<MeCourse[]>([]);
  useEffect(() => {
    if (!ready) return;
    let left = false;
    void fetch("/api/dashboard/me?parts=courses", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<MeCourse[]>) : []))
      .then((read) => {
        if (!left) setCourses(read);
      })
      .catch(() => {});
    return () => {
      left = true;
    };
  }, [ready]);
  return courses;
}
