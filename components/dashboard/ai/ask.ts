"use client";

import { useCallback, useRef } from "react";
import { rowOf } from "@/lib/dashboard/bank/cke";
import type { Question } from "@/lib/dashboard/bank";
import { connectionDown } from "@/lib/dashboard/connection";
import { runningSitting, scoreAnswers, sessionsLeft } from "@/lib/dashboard/engine";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { PAPER_BY_ID, paperTitle } from "@/lib/dashboard/papers";
import { createChat, getState, sendMessage } from "@/lib/dashboard/store";
import type { ChatAttachment, Practice, SimulationAttempt } from "@/lib/dashboard/types";

/*
 * A question asked for the student by one click: a new conversation's starters (Workspace.tsx) and "Omów" on a finished
 * training or exam (23 Dec 2026). Only a click sends: what an address carries (?q=) never does.
 */

export const practiceAttachment = (practice: Practice): ChatAttachment => ({ kind: "practice", ref: practice.id, label: practice.title, detail: practice.status === "completed" ? `${scoreAnswers(practice.questionIds, practice.answers).percent}%` : "W toku", ...(practice.status === "completed" && practice.bankSessionId ? { bank: practice.bankSessionId } : {}) });

export function sittingAttachment(attempt: SimulationAttempt): ChatAttachment {
  const paper = PAPER_BY_ID[attempt.paperId];
  return { kind: "simulation", ref: attempt.id, label: paper ? paperTitle(paper) : "Symulacja", detail: `${scoreAnswers(attempt.questionIds, attempt.answers).percent}%`, ...(attempt.bankSessionId ? { bank: attempt.bankSessionId } : {}) };
}

/** One task of a handed-in exam, beside the exam itself; a sample paper's task has nothing the server could look up. */
export const sittingTaskAttachments = (attempt: SimulationAttempt, question: Question, number: number): ChatAttachment[] => [
  ...[rowOf(attempt, question.id)?.sessionTaskId].flatMap((bank) => (bank ? [{ kind: "task" as const, ref: question.id, label: `Zadanie ${number}`, bank }] : [])),
  sittingAttachment(attempt),
];

/** Opens a conversation with the question sent; null when it can't be now (no sessions left, an exam running, no connection). */
export function askTutor(text: string, attachments: ChatAttachment[] = [], agentId = "tutor"): string | null {
  const state = getState();
  if (sessionsLeft(state).left <= 0 || runningSitting(state) || connectionDown()) return null;
  const id = createChat(agentId);
  sendMessage(id, text, attachments);
  return id;
}

type Waiting = { text: string; attachments: ChatAttachment[] };
/** A question that couldn't be sent, on its way to the composer; in memory only, so no address or reload brings it back. */
let waiting: Waiting | null = null;
export const waitingQuestion = () => waiting;
export const clearWaitingQuestion = () => void (waiting = null);

/** "Omów": asks Korepetytor AI and opens the conversation; when it can't, the question waits in the composer, which says why. */
export function useDiscuss() {
  const router = useDashboardRouter();
  const asked = useRef(false);
  return useCallback(
    (text: string, attachments: ChatAttachment[]) => {
      // One click, one conversation: the page is on its way.
      if (asked.current) return;
      asked.current = true;
      const id = askTutor(text, attachments);
      if (!id) waiting = { text, attachments };
      router.push(id ? `/dashboard/tutor/chat/${id}` : "/dashboard/tutor");
    },
    [router],
  );
}
