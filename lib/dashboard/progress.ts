"use client";

import { bankIdsOf } from "@/lib/dashboard/bank/cke";
import { connectionDown, onReconnect } from "@/lib/dashboard/connection";
import { applyServer, getState, onCommit } from "@/lib/dashboard/store";
import type { MeOp, MeResult } from "@/lib/dashboard/data/me";
import type { DashboardState, Practice, SimulationAttempt } from "@/lib/dashboard/types";

/*
 * A practice under way, saved at a calm pace (BE1-gaps item 6, 23 Dec 2026): what is typed but not checked yet
 * (session_tasks.draft_text) and the practice's clock (training_sessions.elapsed_ms). Only the newest value of each is
 * kept, sent together every few seconds at most, and at once when the practice ends or the page is left.
 *
 * Not in the outbox: an old draft sent again on the next visit could land over a newer one from another device. One that
 * didn't go stays in this browser's copy, and goes once that session has been read back (`sendUnsentDrafts`).
 */

const EVERY_MS = 5_000;
/** The op's own bound (me.schema.ts); a longer text stays whole in this browser. */
const DRAFT_MAX = 8_000;
const CLOCK_MAX = 86_400_000;

const waiting = new Map<string, MeOp>();
let timer: ReturnType<typeof setTimeout> | undefined;
let sending = false;

/**
 * A task's row in this session: a restored one says it; otherwise the registry's, only if it is this session's (a task in
 * two sessions is registered once, for the newer one).
 */
export function sessionTaskOf(owner: Practice | SimulationAttempt, questionId: string): string | null {
  const bank = bankIdsOf(questionId, owner.bankSessionId);
  return owner.sessionTasks?.[questionId] ?? (bank && (!owner.bankSessionId || bank.sessionId === owner.bankSessionId) ? bank.sessionTaskId : null);
}

const draftKey = (sessionTaskId: string) => `draft ${sessionTaskId}`;

function holdDraft(practice: Practice, questionId: string) {
  const sessionTaskId = sessionTaskOf(practice, questionId);
  if (!sessionTaskId) return;
  if (practice.answers[questionId]) waiting.delete(draftKey(sessionTaskId));
  else waiting.set(draftKey(sessionTaskId), { op: "task.patch", sessionTaskId, patch: { draft_text: (practice.drafts?.[questionId] ?? "").slice(0, DRAFT_MAX) || null } });
}

function collect(before: DashboardState, after: DashboardState) {
  const was = new Map(before.practices.map((practice) => [practice.id, practice]));
  let ended = false;
  for (const practice of after.practices) {
    const old = was.get(practice.id);
    if (!old || !practice.bankSessionId || old.status !== "in_progress") continue;
    if (practice.elapsedMs !== old.elapsedMs) waiting.set(`clock ${practice.id}`, { op: "session.meta", sessionId: practice.bankSessionId, patch: { elapsed_ms: Math.min(Math.round(practice.elapsedMs), CLOCK_MAX) } });
    for (const questionId of new Set([...Object.keys(old.drafts ?? {}), ...Object.keys(practice.drafts ?? {})])) {
      if ((old.drafts?.[questionId] ?? "") !== (practice.drafts?.[questionId] ?? "") || (practice.answers[questionId] && !old.answers[questionId])) holdDraft(practice, questionId);
    }
    if (practice.status !== "in_progress") ended = true;
  }
  if (ended) void sendNow();
  else plan();
}

function plan() {
  if (waiting.size && !connectionDown()) timer ??= setTimeout(() => void sendNow(), EVERY_MS);
}

/** Marks each draft the server took, so a later read can tell which side has changed since (store `restoreSessions`). */
function noteSent(ops: MeOp[]) {
  const drafts = new Map(ops.flatMap((op) => (op.op === "task.patch" && op.patch.draft_text !== undefined ? [[op.sessionTaskId, op.patch.draft_text ?? ""] as const] : [])));
  if (!drafts.size) return;
  applyServer((draft) => {
    for (const practice of draft.practices) {
      if (practice.status !== "in_progress" || !practice.bankSessionId) continue;
      for (const questionId of practice.questionIds) {
        const sessionTaskId = sessionTaskOf(practice, questionId);
        const sent = sessionTaskId ? drafts.get(sessionTaskId) : undefined;
        if (sent !== undefined) practice.draftsSent = { ...practice.draftsSent, [questionId]: sent };
      }
    }
  });
}

async function sendNow() {
  clearTimeout(timer);
  timer = undefined;
  if (sending || !waiting.size || connectionDown()) return;
  sending = true;
  // Under the route's 50 operations and 16 KB; a draft in Polish can take two bytes a letter.
  const batch: Array<[string, MeOp]> = [];
  let size = 0;
  const encoder = new TextEncoder();
  for (const [key, op] of waiting) {
    const bytes = encoder.encode(JSON.stringify(op)).length;
    if (batch.length && (batch.length >= 50 || size + bytes > 14_000)) break;
    batch.push([key, op]);
    size += bytes;
  }
  for (const [key] of batch) waiting.delete(key);
  let again = false;
  try {
    // `keepalive`: it arrives also when the page is being closed.
    const response = await fetch("/api/dashboard/me", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ ops: batch.map(([, op]) => op) }) });
    if (response.ok) {
      const { results } = (await response.json()) as MeResult;
      noteSent(batch.filter((_, index) => results[index]?.ok).map(([, op]) => op));
    } else again = response.status === 429 || response.status >= 500;
  } catch {
    again = true;
  }
  // Kept for the next round, unless something newer took its place.
  if (again) for (const [key, op] of batch) if (!waiting.has(key)) waiting.set(key, op);
  sending = false;
  plan();
}

/** Drafts written here that the server doesn't have (offline, or the page closed too soon), once their session was read back. */
export function sendUnsentDrafts() {
  if (!started) return;
  for (const practice of getState().practices) {
    if (practice.status !== "in_progress" || !practice.bankSessionId) continue;
    for (const [questionId, text] of Object.entries(practice.drafts ?? {})) if (text.slice(0, DRAFT_MAX) !== (practice.draftsSent?.[questionId] ?? "")) holdDraft(practice, questionId);
  }
  plan();
}

let started = false;

/** Called once the server's copy is in (sync.ts). `active`: false in the dev panel's local preview, where nothing is sent. */
export function startProgress(active: () => boolean) {
  if (started) return;
  started = true;
  onCommit((before, after) => active() && collect(before, after));
  onReconnect(() => void sendNow());
  const leaving = () => document.visibilityState === "hidden" && void sendNow();
  document.addEventListener("visibilitychange", leaving);
  window.addEventListener("pagehide", () => void sendNow());
}
