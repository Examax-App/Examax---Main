"use client";

import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useState } from "react";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { Composer, MessageList, stopOf } from "@/components/dashboard/ai/Thread";
import { useDashboardState } from "@/lib/dashboard/store";
import type { Question } from "@/lib/dashboard/bank";
import type { Answer, Chat, ChatMessage } from "@/lib/dashboard/types";

/*
 * Korepetytor AI inside the question (fullPlatform.md §19–24), in the one
 * language the tutor speaks everywhere: the workspace's thread
 * (`MessageList compact` — prose, the face beside the latest reply), its
 * suggestion chips and its `Composer compact`.
 *
 * A bonus, and silent (the user, 2026-11-13: "the agent shouldn't respond
 * to anything. It's just something there"). At rest it is one collapsed
 * row — the face and "Masz pytanie? Zapytaj Korepetytora" — and after the
 * check its chips. It never speaks first: no opener, no hints (they are
 * lines under the answer), no word after "Sprawdź" (the Explanation card
 * holds the mistake and the steps). It answers only what the student types,
 * or the chip they tap: "Wyjaśnij inaczej" is its one reply of its own.
 */

/** The thread's suggestion chip, as under a reply in the workspace. */
function Chip({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="rounded-full border border-ash bg-white px-3 py-1 text-[12.5px] text-slate outline-none transition-[border-color,background-color,color] duration-150 hover:border-smoke hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:text-silver disabled:hover:border-ash disabled:hover:bg-white [html[data-dashboard-theme=dark]_&]:bg-transparent">
      {children}
    </button>
  );
}

export function TutorCard({
  practiceId,
  question,
  answer,
  explained,
  talk = "on",
  onExplain,
  onSimilar,
  thread,
  chat,
  setChat,
  stamps,
}: {
  practiceId: string;
  question: Question;
  answer?: Answer;
  /** Whether "Wyjaśnij inaczej" was asked for; `onExplain` asks, or is absent when it is off. */
  explained: boolean;
  /** "Czat z AI" in the builder: `later` waits for the answer, `off` leaves only the stored explanation and a similar task. */
  talk?: "on" | "later" | "off";
  onExplain?: () => void;
  onSimilar?: () => void;
  thread?: Chat;
  chat: { id: string | null; draft: string };
  setChat: React.Dispatch<React.SetStateAction<{ id: string | null; draft: string }>>;
  /** When each of the tutor's replies was first given, kept for the whole practice: they keep their place, and arrive only once. */
  stamps: Map<string, string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const state = useDashboardState();
  const offline = useOffline();

  // Its one reply of its own, to the chip the student tapped.
  const lines: ChatMessage[] = [];
  if (answer && explained) {
    const id = `${question.id}:explain`;
    if (!stamps.has(id)) stamps.set(id, new Date().toISOString());
    lines.push({ id, role: "assistant", text: question.ai, at: stamps.get(id)!, local: true });
  }

  const messages = [...lines, ...(thread?.messages ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  const shown: Chat | null = messages.length || thread?.unread ? { ...(thread ?? { id: `${practiceId}:${question.id}`, profileId: "", agentId: "tutor", title: "", createdAt: messages[0].at, updatedAt: messages[0].at }), messages } : null;
  // "Pisze…" only once the student has sent something.
  const waiting = thread?.messages.at(-1)?.role === "user";
  const asked = new Set(thread?.messages.filter((message) => message.role === "user").map((message) => message.text.trim()));
  const ask = (text: string) => {
    setExpanded(true);
    // At a limit the composer's line says why; nothing is written into a field that can't send it.
    if (!stopOf(thread ?? null, state)) setChat((current) => ({ ...current, draft: text }));
  };
  const open = expanded || !!shown || !!chat.draft;

  // Chips only once the question is checked; before that the row alone. Each asks the server (Korepetytor AI, or the
  // bank's next task): offline they wait, with "Wymaga połączenia" (E8).
  const chips = answer ? (
    <>
      {/* The stored explanation: no AI session and no connection needed (E6). */}
      {onExplain && !explained ? <Chip onClick={onExplain}>Wyjaśnij inaczej</Chip> : null}
      {talk !== "on" || asked.has("Dlaczego tak?") ? null : (
        <NeedsConnection className="inline-flex rounded-full">
          <Chip onClick={() => ask("Dlaczego tak?")} disabled={offline}>
            Dlaczego tak?
          </Chip>
        </NeedsConnection>
      )}
      {onSimilar ? (
        <NeedsConnection className="inline-flex rounded-full">
          <Chip onClick={onSimilar} disabled={offline}>
            Podobne zadanie
          </Chip>
        </NeedsConnection>
      ) : null}
    </>
  ) : null;

  // No chat now: nothing at all before the answer, and after it only what is still on.
  if (talk !== "on" && !shown && !(answer && ((onExplain && !explained) || onSimilar))) return null;

  return (
    <section aria-label="Korepetytor AI" className="mt-10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {talk === "on" ? (
        <button type="button" onClick={() => setExpanded(true)} aria-expanded={open} disabled={open} className="mr-auto flex min-w-0 max-w-full items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-default">
          {/* No idle jump at this size: caught mid-spin it reads as an egg floating above its label. A click still hops. */}
          <AgentFace size={32} interactive jumpEvery={0} state={waiting ? "working" : "default"} />
          <span aria-live="polite" className="min-w-0 truncate text-sm text-steel">
            {waiting ? "Pisze…" : "Masz pytanie? Zapytaj Korepetytora"}
          </span>
        </button>
        ) : null}
        {open || !chips ? null : <div className="flex flex-wrap gap-1.5">{chips}</div>}
      </div>

      {open ? (
        <div className="mt-5 flex flex-col gap-4 motion-safe:animate-rise [--offset:6px] [animation-duration:250ms]">
          {shown ? <MessageList chat={shown} compact follow="new" dated={false} faces={false} onSuggest={ask} /> : null}
          {chips ? <div className="flex flex-wrap gap-1.5">{chips}</div> : null}
          {talk === "on" ? (
          <Composer
            chatId={chat.id}
            context={{ practiceId, questionId: question.id }}
            onCreated={(created) => setChat((current) => ({ ...current, id: created }))}
            value={chat.draft}
            onValueChange={(value) => setChat((current) => ({ ...current, draft: value }))}
            placeholder="Poproś o pomoc z tym zadaniem…"
            onNewSession={() => setChat({ id: null, draft: "" })}
            compact
          />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
