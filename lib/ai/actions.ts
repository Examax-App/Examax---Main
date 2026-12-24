import type { AskState, TutorAsk } from "@/lib/ai/tools.server";

/*
 * What one reply of the tutor's asks for, as ai_messages.action keeps it (AI-core item 5, the approved shape):
 * `{ v: 2, items: [{ id, state, type, … }] }`, up to three items, one of each kind, each settled on its own by
 * `settle_ai_action`. `action_state` is the row's summary. A row from before has no `v` and reads as one item, "a0";
 * it is never rewritten.
 */

export type AskItem = { id: string; state: AskState; ask: TutorAsk };
/** The most one reply may ask for. */
export const MAX_ASKS = 3;
/** The database's own limit on the column, in bytes (ai_messages_action_check). */
export const ACTION_BYTES = 4096;

export function itemsOf(action: unknown, state: string | null | undefined): AskItem[] {
  if (!action || typeof action !== "object") return [];
  if ("v" in action) return ((action as unknown as { items?: Array<{ id: string; state: AskState } & TutorAsk> }).items ?? []).map(({ id, state: own, ...ask }) => ({ id, state: own, ask: ask as TutorAsk }));
  return [{ id: "a0", state: (state as AskState | null) ?? "pending", ask: action as TutorAsk }];
}

export const storedItems = (items: AskItem[]) => ({ v: 2 as const, items: items.map(({ id, state, ask }) => ({ id, state, ...ask })) });

/** The row's summary: waiting while any item waits. */
export const summaryState = (items: AskItem[]): AskState => (items.some((item) => item.state === "pending") ? "pending" : items.some((item) => item.state === "done") ? "done" : "declined");
