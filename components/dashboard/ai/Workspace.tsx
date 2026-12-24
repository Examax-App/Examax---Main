"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, EllipsisVertical, PencilLine, Plus, Share, SquarePen, Trash2 } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Popover } from "@/components/dashboard/Floating";
import { NavIcon, type NavIconName } from "@/components/dashboard/NavIcon";
import { Frost, MenuItem, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { Button, PageContent, buttonClass, Spinner } from "@/components/dashboard/ui";
import { DeleteChatDialog, useRenameChat } from "@/components/dashboard/ai/AiShell";
import { askTutor, clearWaitingQuestion, waitingQuestion } from "@/components/dashboard/ai/ask";
import { AgentFace, GroundShadow, faceColor } from "@/components/dashboard/ai/faces";
import { Composer, MessageList, stopOf, useAttachables } from "@/components/dashboard/ai/Thread";
import { TOPICS } from "@/lib/dashboard/curriculum";
import { helloFor, recommendations, sessionsLeft } from "@/lib/dashboard/engine";
import { useChatPaging } from "@/lib/dashboard/chats";
import { useSyncStatus } from "@/lib/dashboard/sync";
import { closeSession, sendMessage } from "@/lib/dashboard/store";
import { useDevToolsShown } from "@/lib/dev/toolbar";
import type { Agent, AgentPermission, ChatAttachment } from "@/lib/dashboard/types";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { cn } from "@/lib/cn";

/*
 * Korepetytor AI › Czat — one clean white pane, as Claude and ChatGPT keep
 * theirs. The conversations live in the dashboard's panel, under the
 * section's pages (AiShell). At the top, a rounded menu picks the tutor; in the
 * pane, the thread and the composer — or, with none open, the tutor's
 * face, the greeting, the composer and a few small starter bars.
 *
 * In a conversation the composer sits in a white dock at the foot of the
 * pane; the thread scrolls under it, masked out above it, and keeps room
 * at its end for the dock's height, so the last line is never hidden.
 */

/**
 * The start page (round 15, then round 31): 1 is the plain white landing —
 * the user's pick — 2 the frost stage, kept one flag away. Either way, at
 * most three starters and no exam line.
 */
const LANDING_V: 1 | 2 = 1;


export function TutorWorkspace({ chatId, q, agent: agentParam }: { chatId?: string; q?: string; agent?: string }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const { state } = useStudy();
  // "Omów" that couldn't be sent leaves its words and attachment here (ask.ts); else a link's ?q=, which only fills the composer.
  const [draft, setDraft] = useState(() => (chatId ? undefined : waitingQuestion()?.text) ?? q ?? "");
  const rename = useRenameChat();
  const [confirm, setConfirm] = useState(false);
  const [agentId, setAgentId] = useState(state.agents.some((agent) => agent.id === agentParam) ? agentParam! : "tutor");
  const scroller = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(120);
  const tools = useDevToolsShown();

  const chat = chatId ? state.chats.find((candidate) => candidate.id === chatId) ?? null : null;
  // Deleted on another device while it was open here: what follows is a new conversation, not a missing page.
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    const left = (event: Event) => setGone((event as CustomEvent<string>).detail);
    window.addEventListener("examax:chat-gone", left);
    return () => window.removeEventListener("examax:chat-gone", left);
  }, []);
  // Not missing until the server's list is in: another device's conversation may still be on its way here.
  const syncing = useSyncStatus() === "loading";
  const listing = useChatPaging().loading || syncing;
  const current = chat ? chat.agentId : agentId;
  const agent = state.agents.find((candidate) => candidate.id === current) ?? null;

  // The thread keeps room at its end for the dock, which grows with the question and its attachments.
  const docked = !!chat;
  useEffect(() => {
    const node = dock.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setDockHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, [docked]);

  // "Nowa rozmowa" leaves this conversation's session (kept, read-only) and opens a fresh one with the same tutor.
  const startNew = (leaving: string) => {
    closeSession(leaving);
    router.push(current === "tutor" ? "/dashboard/tutor" : `/dashboard/tutor?agent=${current}`);
  };

  // A conversation keeps its tutor; picking another one starts a new conversation with it.
  const pick = (id: string) => {
    if (chat) router.push(id === "tutor" ? "/dashboard/tutor" : `/dashboard/tutor?agent=${id}`);
    else setAgentId(id);
  };

  return (
    <PageContent
      fill
      leading={<TutorPicker current={current} onPick={pick} />}
      title={<span className="sr-only">{chat ? chat.title : (agent?.name ?? "Korepetytor AI")}</span>}
      controls={
        chat ? (
          <>
            <ChatMenu onRename={() => rename(chat.id)} onShare={() => notify("Udostępnianie rozmów ruszy razem z platformą.", "error")} onDelete={() => setConfirm(true)} />
            <Button variant="secondary" size="sm" icon={SquarePen} onClick={() => startNew(chat.id)}>
              <span className="sr-only sm:not-sr-only">Nowa rozmowa</span>
            </Button>
          </>
        ) : null
      }
    >
      <section aria-label="Rozmowa" className="flex h-full min-w-0 flex-col">
        {chat ? (
          <div className="relative min-h-0 flex-1">
            {/* The thread is masked out above the dock — clipped under a 32px fade, not covered — so nothing in it (the tutor's face included) ever paints over the composer. */}
            <div ref={scroller} className="h-full overflow-y-auto overscroll-contain" style={{ maskImage: `linear-gradient(to bottom, #000 calc(100% - ${dockHeight + 32}px), transparent calc(100% - ${dockHeight}px))` }}>
              <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6" style={{ paddingBottom: dockHeight + 24 }}>
                <MessageList chat={chat} onSuggest={(text) => (sendMessage(chat.id, text) || stopOf(chat, state) ? null : setDraft(text))} scroller={scroller} />
              </div>
            </div>
            <div ref={dock} className="pointer-events-none absolute inset-x-0 bottom-0">
              <div className={cn("pointer-events-auto bg-white", tools ? "pb-20" : "pb-6")}>
                <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
                  <Composer chatId={chat.id} agentId={chat.agentId} value={draft} onValueChange={setDraft} autoFocus placeholder="Zapytaj o cokolwiek" onNewSession={() => startNew(chat.id)} />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <NewConversation missing={!!chatId && gone !== chatId && !listing} agentId={agentId} agent={agent} draft={draft} onDraft={setDraft} onCreated={(id) => router.replace(`/dashboard/tutor/chat/${id}`)} />
        )}
      </section>

      {chat ? (
        <DeleteChatDialog
          chat={chat}
          open={confirm}
          onClose={() => setConfirm(false)}
          onDeleted={() => {
            notify("Usunięto rozmowę.");
            router.push("/dashboard/tutor");
          }}
        />
      ) : null}
    </PageContent>
  );
}

/**
 * The menu at the top that picks who answers: the tutor's living face and
 * name, the arrow — on the dashboard's own secondary button, the box every
 * other switcher in the toolbar wears. In it, every tutor with its job,
 * and — while the team is small — a way to add one.
 */
export function TutorPicker({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const { state } = useStudy();
  const [open, setOpen] = useState(false);
  const team: Array<{ id: string; name: string; detail: string; agent: Agent | null }> = [
    { id: "tutor", name: "Korepetytor AI", detail: "Tłumaczy, układa treningi i pilnuje planu", agent: null },
    ...state.agents.map((agent) => ({ id: agent.id, name: agent.name, detail: agent.purpose, agent })),
  ];
  const selected = team.find((member) => member.id === current) ?? team[0];

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Wybierz korepetytora"
      className="w-72 p-1.5"
      trigger={(props) => (
        <button type="button" {...props} aria-label={`Korepetytor: ${selected.name}`} className={buttonClass("secondary", "md", "max-w-[16rem] gap-2 pl-2 pr-2.5 font-medium")}>
          <AgentFace agent={selected.agent} size={20} />
          <span className="truncate text-charcoal">{selected.name}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu" aria-label="Korepetytorzy">
        {team.map((member, index) => (
          <button
            key={member.id}
            type="button"
            role="menuitemradio"
            aria-checked={member.id === current}
            onClick={() => {
              onPick(member.id);
              setOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-ash/50 focus-visible:bg-ash/50"
          >
            <AgentFace agent={member.agent} size={30} seed={index / 7} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-charcoal">{member.name}</span>
              <span className="block truncate text-xs text-fog">{member.detail}</span>
            </span>
            {member.id === current ? <Check className="size-4 shrink-0 text-charcoal" strokeWidth={2} aria-hidden /> : null}
          </button>
        ))}
        {state.agents.length <= 1 ? (
          <Link href="/dashboard/tutor/agents?new=1" onClick={() => setOpen(false)} className="mt-1 flex items-center gap-3 rounded-lg border-t border-ash px-2 py-2.5 text-sm text-steel outline-none transition-colors hover:bg-ash/50 hover:text-charcoal focus-visible:bg-ash/50">
            <span aria-hidden className="grid size-[30px] place-items-center rounded-full border border-dashed border-smoke">
              <Plus className="size-4" strokeWidth={1.75} />
            </span>
            Dodaj korepetytora
          </Link>
        ) : null}
      </div>
    </Popover>
  );
}

function ChatMenu({ onRename, onShare, onDelete }: { onRename: () => void; onShare: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Opcje rozmowy"
      className="w-48 p-1"
      trigger={(props) => (
        <button type="button" {...props} aria-label="Opcje rozmowy" className="grid size-8 place-items-center rounded-lg text-steel outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          <EllipsisVertical className="size-4" aria-hidden />
        </button>
      )}
    >
      <div role="menu">
        <MenuItem icon={PencilLine} onClick={() => { setOpen(false); onRename(); }}>
          Zmień nazwę
        </MenuItem>
        <MenuItem icon={Share} onClick={() => { setOpen(false); onShare(); }}>
          Udostępnij
        </MenuItem>
        <MenuItem icon={Trash2} danger onClick={() => { setOpen(false); onDelete(); }}>
          Usuń rozmowę
        </MenuItem>
      </div>
    </Popover>
  );
}

/**
 * A suggested next step under the composer: its section's mark in a hairline
 * tile, what it does, and the fact behind it in grey ("4 z 10 zadań ·
 * wczoraj"). One click does it — opens the practice, or asks the question.
 * Hover only tints the row; nothing in it moves.
 */
export function Suggestion({ icon, label, detail, onPick }: { icon: NavIconName; label: string; detail: string; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none transition-colors duration-150 hover:bg-paper-mist focus-visible:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-ash bg-white shadow-[0_1px_1px_rgba(0,0,0,0.03)]">
        <NavIcon name={icon} hovered={false} className="size-4 text-graphite" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-charcoal">{label}</span>
        <span className="block truncate text-xs text-fog">{detail}</span>
      </span>
    </button>
  );
}

export const RISE = "motion-safe:animate-rise [--offset:6px]";

/**
 * One row, never two: the bars that would wrap are left out, last first —
 * the list is in priority order. Put `row` on the list and hide items at
 * `index >= fits`.
 */
export function useOneRow(length: number) {
  const row = useRef<HTMLUListElement>(null);
  const [fits, setFits] = useState(length);
  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const measure = () => {
      const items = [...list.children] as HTMLElement[];
      items.forEach((item) => (item.hidden = false));
      const top = items[0]?.offsetTop ?? 0;
      const count = items.filter((item) => item.offsetTop === top).length;
      items.forEach((item, index) => (item.hidden = index >= count));
      setFits(count);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [length]);
  return { row, fits };
}

/** What a tutor must be allowed to do for a starter (tutor.ts asks the same). */
const EXPLAIN: AgentPermission[] = ["explain", "check"];
export const PRACTISE: AgentPermission[] = ["test", "pick", "review"];

/**
 * A starter under the composer: a small one-line chip with its section's
 * rail icon in plain grey and a few words beside it. One click asks it;
 * hover only tints the chip. Always three under a new conversation.
 */
export function Starter({ icon, label, onPick, chip = false, disabled = false, busy = false }: { icon: NavIconName; label: string; onPick: () => void; /** The new conversation's smaller one-line chip. */ chip?: boolean; disabled?: boolean; busy?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onPick}
      disabled={disabled}
      aria-busy={busy || undefined}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 600, damping: 30 }}
      className={cn("inline-flex items-center whitespace-nowrap border border-ash bg-white font-medium text-charcoal shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none transition-[background-color,border-color] duration-150 hover:border-smoke hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver disabled:hover:border-ash", chip ? "h-8 gap-1.5 rounded-full pl-2.5 pr-3 text-[12.5px]" : "h-9 gap-2 rounded-lg pl-2.5 pr-3 text-[13px]")}
    >
      {busy ? <Spinner className={cn("text-fog", chip ? "size-3.5" : "size-4")} /> : <NavIcon name={icon} hovered={false} className={cn("text-fog", chip ? "size-3.5" : "size-4")} />}
      <span className={cn("truncate", chip ? "max-w-[13rem]" : "max-w-[16rem]")}>{label}</span>
    </motion.button>
  );
}

/**
 * No conversation open — the face, the greeting, the composer and three or
 * four small starter bars under it.
 */
function NewConversation({ missing, agentId, agent, draft, onDraft, onCreated }: { missing: boolean; agentId: string; agent: Agent | null; draft: string; onDraft: (text: string) => void; onCreated: (id: string) => void }) {
  const { state, profile, log, stats } = useStudy();
  const tools = useDevToolsShown();
  const lists = useAttachables();
  const still = useReducedMotion();
  const recs = useMemo(() => recommendations(state, profile, stats, log), [state, profile, stats, log]);
  const [attachments, setAttachments] = useState<ChatAttachment[]>(() => waitingQuestion()?.attachments ?? []);
  useEffect(() => clearWaitingQuestion(), []);
  const [now] = useState(() => new Date());
  const startPractice = useStartPractice();
  const { press, busy } = useStartPress();
  const name = state.profile.firstName.trim();

  // A starter asks at once; past the day's limit it waits in the composer, which says so.
  // It goes to the chosen tutor when that tutor may do it, otherwise to Korepetytor AI, so no starter ends in a refusal.
  const ask = (text: string, attach?: ChatAttachment, needs?: AgentPermission[]) => {
    const id = askTutor(text, attach ? [attach] : [], agent && needs && !needs.some((permission) => agent.permissions.includes(permission)) ? "tutor" : agentId);
    if (id) return onCreated(id);
    onDraft(text);
    setAttachments(attach ? [attach] : []);
  };

  const first = recs.find((rec) => rec.source !== "diagnostic");
  const weak = lists.topics[0];
  const next = recs.find((rec) => rec.topicId && TOPICS[rec.topicId]);
  const simulation = lists.simulations[0];

  // Free's "Trening z moich najsłabszych tematów": up to three of the weakest topics, in the weakest one's subject, a learning practice of the plan's length.
  const startWeakest = () => {
    const weakest = lists.topics.map((entry) => TOPICS[entry.ref]).filter(Boolean);
    const subject = weakest[0]?.subject ?? first?.config.subject ?? profile.subjects[0] ?? "math";
    const topicIds = weakest.filter((topic) => topic.subject === subject).slice(0, 3).map((topic) => topic.id);
    return startPractice({ title: "Najsłabsze tematy", subject, topicIds, difficulty: state.settings.difficulty, mode: "learning", count: PLAN_LIMITS[state.plan].perQuiz }, "recommended", "Trzy tematy z najniższym wynikiem.");
  };

  // The bars name the student's own things (P5), in a fixed order (C3, 2026-11-21): explain a topic, discuss the
  // last sitting or practice, then a training from the weakest topics — on Free a plain practice started at once
  // (AI-built trainings are Pro; no AI call, no session), on Pro and Max asked of the tutor. No history yet: the diagnostic.
  const starters: Array<{ icon: NavIconName; label: string; busy?: boolean; onPick: () => void }> = [];
  if (weak) starters.push({ icon: "book", label: `Wytłumacz: ${weak.label}`, onPick: () => ask(`Wytłumacz mi krok po kroku: ${weak.label}`, weak, EXPLAIN) });
  else if (next?.topicId) starters.push({ icon: "book", label: `Wytłumacz: ${TOPICS[next.topicId!].name}`, onPick: () => ask(`Wytłumacz mi krok po kroku: ${TOPICS[next.topicId!].name}`, undefined, EXPLAIN) });
  const lastPractice = lists.practices[0];
  if (simulation) starters.push({ icon: "timer", label: `Omów: ${simulation.label}`, onPick: () => ask("Omów moją ostatnią symulację — gdzie tracę punkty?", simulation) });
  else if (lastPractice) starters.push({ icon: "timer", label: "Omów mój ostatni trening", onPick: () => ask("Omów mój ostatni trening", lastPractice) });
  const diagnostic = recs.find((rec) => rec.source === "diagnostic");
  if (!log.length && diagnostic) starters.push({ icon: "pencil", label: "Trening diagnostyczny", busy: busy("training"), onPick: () => void press("training", () => startPractice(diagnostic.config, "diagnostic", diagnostic.reason)) });
  else if (log.length && PLAN_LIMITS[state.plan].aiTrainings === 0) starters.push({ icon: "pencil", label: "Trening z moich najsłabszych tematów", busy: busy("training"), onPick: () => void press("training", startWeakest) });
  else if (log.length) starters.push({ icon: "pencil", label: "Trening z moich najsłabszych tematów", onPick: () => ask("Ułóż mi trening z moich najsłabszych tematów", undefined, PRACTISE) });
  const progressStarter = { icon: "bars" as NavIconName, label: "Moje postępy", onPick: () => ask("Jak mi idzie i co poprawić w tym tygodniu?", lists.progress) };
  const startStarter = { icon: "route" as NavIconName, label: "Od czego zacząć?", onPick: () => ask("Od czego zacząć naukę do egzaminu?") };
  if (starters.length < 3) starters.push(log.length ? progressStarter : startStarter);
  // Always three: short of that (no topic to explain, nothing to discuss), the other of the same starters fills in.
  if (starters.length < 3) starters.push(log.length ? startStarter : progressStarter);
  // With the day's sessions spent, the composer is off under the limit's line: no starters.
  const out = sessionsLeft(state).left <= 0;
  const shown = out ? [] : starters.slice(0, 3);

  const { row, fits } = useOneRow(shown.length);

  const greeting = missing ? (
    "Tej rozmowy już nie ma"
  ) : (
    <>
      {helloFor(now)}
      {name ? `, ${name}` : ""}. W czym mogę pomóc?
    </>
  );
  const starterRow = (
    <ul ref={row} aria-label="Na początek" className="flex flex-wrap justify-center gap-2">
      {shown.map((starter, index) => (
        <motion.li key={starter.label} hidden={index >= fits} initial={{ opacity: 0, y: still ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 + index * 0.04, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
          <Starter {...starter} chip />
        </motion.li>
      ))}
    </ul>
  );

  if (LANDING_V === 2) {
    const rise = (delay: number) => ({ initial: { opacity: 0, y: still ? 0 : 6 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } });
    return (
      <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto">
        <div className={cn("flex min-h-full flex-col p-2", tools && "pb-24")}>
          {/* The page's one frost: the Korepetytorzy stage's material, in the tutor's colour, with the face standing on it. */}
          <div className="relative isolate flex min-h-[max(300px,42dvh)] shrink-0 flex-col items-center justify-end overflow-hidden rounded-2xl bg-canvas-muted px-4 pb-16 pt-12 text-center">
            <Frost tint={faceColor(agent)} from="below" />
            <motion.span className="relative grid place-items-center" initial={{ scale: still ? 1 : 0.96, opacity: still ? 1 : 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}>
              <AgentFace key={agentId} agent={agent} size={72} interactive />
              <GroundShadow />
            </motion.span>
            <motion.h2 {...rise(0.06)} className="relative mt-7 text-balance text-[26px] font-medium leading-8 tracking-[-0.02em] text-charcoal sm:text-[32px] sm:leading-10">
              {greeting}
            </motion.h2>
          </div>
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-2 sm:px-4">
            {/* Half on the frost, half on the white: the depth is the layering. */}
            <div className="relative z-10 -mt-9">
              <Composer chatId={null} agentId={agentId} value={draft} onValueChange={onDraft} attachments={attachments} onAttachmentsChange={setAttachments} autoFocus onCreated={onCreated} placeholder="Zapytaj o cokolwiek" beam />
            </div>
            {shown.length ? <div className="mt-4">{starterRow}</div> : null}
            <div aria-hidden className="flex-1" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto">
      <div className={cn("mx-auto flex min-h-full max-w-3xl flex-col px-4 py-10 sm:px-6", tools && "pb-24")}>
        {/* The block's optical centre at about 40% of the pane, as Claude and ChatGPT set theirs: one part above to two below. */}
        <div aria-hidden className="flex-1" />
        {/* One axis, spaced by gaps alone: face 16px heading, 32px to the composer (or the limit block), then the starters — 16px under the bar, 24px under the limit block. */}
        <div className="flex flex-col gap-8">
          <div className="flex flex-col items-center gap-4 text-center">
            <AgentFace key={agentId} agent={agent} size={64} interactive />
            <h2 className="text-balance text-[28px] font-medium leading-9 tracking-[-0.02em] text-charcoal [@media(min-height:1200px)]:text-[32px] [@media(min-height:1200px)]:leading-10">{greeting}</h2>
          </div>
          <div className={cn("flex flex-col", out ? "gap-6" : "gap-4")}>
            <Composer chatId={null} agentId={agentId} value={draft} onValueChange={onDraft} attachments={attachments} onAttachmentsChange={setAttachments} autoFocus onCreated={onCreated} placeholder="Zapytaj o cokolwiek" beam />
            {shown.length ? starterRow : null}
          </div>
        </div>
        <div aria-hidden className="flex-[2]" />
      </div>
    </div>
  );
}
