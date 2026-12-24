"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { Spinner } from "@/components/dashboard/ui";
import { useOffline } from "@/lib/dashboard/connection";
import { OFFLINE_ROW } from "@/components/dashboard/OfflineBanner";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Maximize2, MessageSquarePlus, X } from "lucide-react";
import { FLOATING_GLASS, GlassSurface, Popover } from "@/components/dashboard/Floating";
import { NavIcon, type NavIconName } from "@/components/dashboard/NavIcon";
import { Frost, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { AgentFace, faceColor } from "@/components/dashboard/ai/faces";
import { Composer, MessageList, stopOf } from "@/components/dashboard/ai/Thread";
import { Kbd } from "@/components/ui/Kbd";
import { inProfile, recommendations, sessionsLeft, strengths, timeAgo } from "@/lib/dashboard/engine";
import { SUBJECT_SHORT, TOPICS, roadmapTopics, type CurriculumTopic } from "@/lib/dashboard/curriculum";
import { closeSession, createChat, sendMessage } from "@/lib/dashboard/store";
import { areaFor } from "@/lib/dashboard/nav";
import { useDevToolsShown } from "@/lib/dev/toolbar";
import type { Agent } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * The always-there assistant (fullPlatform.md §65): Korepetytor AI in the
 * bottom-right corner of every dashboard page except its own and the focus
 * pages. The launcher is the tutor itself — its face standing on the page
 * with a soft shadow under it, no button round it; its eyes follow a
 * pointer that comes near, and a click makes it hop as the panel opens.
 * Hovering it names it and its shortcut (⌘J / Ctrl J).
 *
 * The panel is set as Notion's AI panel: a tall, narrow sheet with one
 * quiet header — the tutor's face, the conversation's name and a chevron
 * that opens who answers and the recent conversations; new conversation,
 * full view and close on the right. Before a conversation, everything
 * stands at the foot of the sheet, left-aligned over the composer: the
 * face, one question, and four plain rows — what to do now, then questions
 * that fit the page it was opened from — each done in one click. The
 * composer is Notion's box: the text on top, its tools under it. The
 * conversation survives moving between pages, since the shell — and this
 * panel — stays mounted.
 */

type Starter = { icon: NavIconName; text: string };

/**
 * Questions that fit the page the panel was opened from, each under the
 * rail's own icon for what it is about — built from the student's own data
 * (the weakest topic, the next one on the roadmap, the last simulation), so
 * every topic named is one they have. None writes to memory or changes a
 * topic's status in one click: a roadmap move still waits for "Tak".
 */
function startersFor(area: string, study: ReturnType<typeof useStudy>): Starter[] {
  const { state, profile, stats } = study;
  const weak = TOPICS[strengths(stats).weak[0]?.topicId ?? ""];
  const ahead = roadmapTopics(profile, state.topicPrefs[profile.id] ?? {}).find((topic) => !stats[topic.id]?.answered);
  const simulated = state.simulations.some((attempt) => attempt.profileId === profile.id && attempt.status !== "in_progress");
  const subject = SUBJECT_SHORT[profile.subjects[0] ?? "math"].toLowerCase();
  const explain = (topic: CurriculumTopic | undefined): Starter[] => (topic ? [{ icon: "book", text: `Wytłumacz: ${topic.name}` }] : []);
  const rows: Record<string, Starter[]> = {
    home: [{ icon: "bars", text: "Jak mi idzie?" }, { icon: "pencil", text: "Mam 20 minut, ułóż trening" }, ...explain(weak ?? ahead)],
    training: [...(weak ? [{ icon: "target" as const, text: "Ułóż trening z najsłabszych tematów" }] : []), { icon: "pencil", text: "Mam 30 minut, ułóż trening" }, ...explain(weak ?? ahead)],
    roadmap: [...explain(ahead), ...(weak ? [{ icon: "route" as const, text: `Przesuń „${weak.name}” na początek` }] : []), { icon: "bars", text: "Jak mi idzie?" }],
    progress: [{ icon: "bars", text: "Jak mi idzie?" }, ...(weak ? [{ icon: "target" as const, text: `Dlaczego mylę się w: ${weak.name}` }] : []), { icon: "gauge", text: "Dlaczego idzie mi wolno?" }],
    simulations: [...(simulated ? [{ icon: "timer" as const, text: "Omów ostatnią symulację" }] : []), { icon: "file", text: `Ułóż test z przedmiotu ${subject}` }, { icon: "bars", text: "Jak mi idzie?" }],
    settings: [{ icon: "brain", text: "Co pamiętasz o mnie?" }, { icon: "bars", text: "Jak mi idzie?" }],
  };
  return rows[area] ?? rows.home;
}

/**
 * A dialog counts as open only when it isn't inside an inert ancestor: the
 * shared Sheet keeps its closed panel mounted (role="dialog",
 * aria-modal="true") in an inert, invisible wrapper.
 */
const OPEN_MODAL = "[aria-modal=true]:not([inert] *)";

function isModalOpen() {
  return [...document.querySelectorAll("[aria-modal=true]")].some((dialog) => !dialog.closest("[inert]"));
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function Assistant() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const { state } = useStudy();
  const [open, setOpen] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [agentId, setAgentId] = useState("tutor");
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const area = areaFor(pathname);
  const chat = chatId ? state.chats.find((candidate) => candidate.id === chatId) ?? null : null;
  const who = chat ? chat.agentId : state.agents.some((agent) => agent.id === agentId) ? agentId : "tutor";
  const agent = state.agents.find((candidate) => candidate.id === who) ?? null;

  // A click anywhere else closes it, as a popover closes. Its own menus render outside it
  // (data-popover), and a dialog may sit over it; neither counts as "anywhere else".
  const panel = useRef<HTMLElement>(null);
  const launcher = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || panel.current?.contains(target) || launcher.current?.contains(target) || target.closest(`[data-popover], ${OPEN_MODAL}`)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  // Escape closes it; ⌘J / Ctrl J opens and closes it from anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Chrome's password autofill sends keydowns with no key at all.
      if (event.key?.toLowerCase() === "j" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === "Escape" && open && !isModalOpen()) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // "Nowa rozmowa" leaves the open conversation's session (kept, read-only) for a fresh one.
  const startNew = () => {
    if (chat) closeSession(chat.id);
    setChatId(null);
    setDraft("");
  };

  const dev = useDevToolsShown();
  const full = chat ? `/dashboard/tutor/chat/${chat.id}` : who === "tutor" ? "/dashboard/tutor" : `/dashboard/tutor?agent=${who}`;

  return (
    <>
      {/* It steps aside while a dialog is open, so it never sits on the dialog's own action. */}
      <div ref={launcher} className={cn("group fixed right-4 z-[55] flex items-center gap-1 [body:has([role=dialog][aria-modal=true]:not([inert]_*))_&]:invisible", dev ? "bottom-[3.9rem]" : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))]")}>
        <span aria-hidden className={cn("pointer-events-none inline-flex h-8 items-center gap-2 rounded-full bg-white/85 pl-3 pr-1.5 [html[data-dashboard-theme=dark]_&]:bg-[rgb(28_28_30/0.85)] text-[13px] font-medium text-charcoal opacity-0 shadow-[0_4px_14px_-6px_rgba(0,0,0,0.18),inset_0_1px_0_rgb(255_255_255/0.9)] transition-[opacity,transform] duration-200 ease-out [html[data-dashboard-theme=dark]_&]:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.5),inset_0_1px_0_rgb(255_255_255/0.06)]", FLOATING_GLASS, open ? "translate-x-1" : "translate-x-1 group-hover:translate-x-0 group-hover:opacity-100 group-has-[:focus-visible]:translate-x-0 group-has-[:focus-visible]:opacity-100")}>
          Zapytaj Korepetytora
          <span className="flex gap-0.5">
            <Kbd>{IS_MAC ? "⌘" : "Ctrl"}</Kbd>
            <Kbd>J</Kbd>
          </span>
        </span>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-keyshortcuts={IS_MAC ? "Meta+J" : "Control+J"}
          aria-label={open ? "Zamknij Korepetytora AI" : "Otwórz Korepetytora AI"}
          className="relative grid size-14 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-black/40"
        >
          <span aria-hidden className={cn("absolute bottom-1 left-1/2 h-2 w-8 -translate-x-1/2 rounded-[50%] bg-black/25 blur-[3px] transition-[opacity,transform] duration-300 [html[data-dashboard-theme=dark]_&]:hidden", open ? "scale-90 opacity-60" : "group-hover:scale-110")} />
          <AgentFace agent={agent} size={44} interactive />
        </button>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.section
            key="assistant"
            ref={panel}
            aria-label="Korepetytor AI"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98, transition: { duration: 0.14 } }}
            transition={{ type: "spring", bounce: 0, duration: 0.38 }}
            style={{ transformOrigin: "bottom right" }}
            className={cn(
              "fixed right-5 z-[55] flex h-[min(720px,calc(100dvh-7.5rem))] w-[min(384px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-cards bg-white/80 [html[data-dashboard-theme=dark]_&]:bg-[rgb(28_28_30/0.78)] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.25),inset_0_1px_0_rgb(255_255_255/0.9)] [html[data-dashboard-theme=dark]_&]:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.7),inset_0_1px_0_rgb(255_255_255/0.06)]",
              FLOATING_GLASS,
              dev ? "bottom-[8.25rem]" : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
            )}
          >
            <GlassSurface.Provider value>
              <Frost tint={faceColor(agent)} />
              <header className={cn("relative flex h-12 shrink-0 items-center gap-0.5 pl-2 pr-2", chat && "border-b border-ash/70")}>
                <PanelMenu
                  title={chat?.title ?? "Nowa rozmowa"}
                  agent={agent}
                  who={who}
                  chatId={chat?.id ?? null}
                  onPickAgent={(id) => {
                    setAgentId(id);
                    // A conversation keeps its tutor; picking another starts a new one with it.
                    if (chat && chat.agentId !== id) setChatId(null);
                  }}
                  onOpenChat={setChatId}
                  onNew={startNew}
                />
                <span className="flex-1" />
                <HeaderButton
                  label="Nowa rozmowa"
                  onClick={startNew}
                  icon={<MessageSquarePlus className="size-4" strokeWidth={1.75} aria-hidden />}
                />
                <Link href={full} onClick={() => setOpen(false)} aria-label="Otwórz w pełnym widoku" title="Pełny widok" className={HEADER_BUTTON}>
                  <Maximize2 className="size-3.5" strokeWidth={1.75} aria-hidden />
                </Link>
                <HeaderButton label="Zamknij" onClick={() => setOpen(false)} icon={<X className="size-4" strokeWidth={1.75} aria-hidden />} />
              </header>

              <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
                {chat && (chat.unread || chat.messages.length) ? (
                  <MessageList chat={chat} compact scroller={scroller} onSuggest={(text) => (sendMessage(chat.id, text) || stopOf(chat, state) ? null : setDraft(text))} />
                ) : (
                  <Welcome
                    area={area}
                    agent={agent}
                    who={who}
                    onAsk={(text) => {
                      // A row asks at once; past the day's limit it waits in the composer, which says so.
                      if (sessionsLeft(state).left <= 0) return setDraft(text);
                      const id = createChat(who);
                      setChatId(id);
                      sendMessage(id, text);
                    }}
                    onStarted={() => setOpen(false)}
                  />
                )}
              </div>

              <div className="relative shrink-0 px-3 pb-3">
                <Composer chatId={chat?.id ?? null} agentId={who} onCreated={setChatId} onNewSession={startNew} value={draft} onValueChange={setDraft} compact stacked autoFocus placeholder={agent ? `Zapytaj: ${agent.name}` : "Zapytaj Korepetytora AI"} />
              </div>
            </GlassSurface.Provider>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </>
  );
}

const HEADER_BUTTON = "grid size-8 shrink-0 place-items-center rounded-lg text-steel outline-none transition-colors hover:bg-black/[0.05] hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50";

function HeaderButton({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={HEADER_BUTTON}>
      {icon}
    </button>
  );
}

const MENU_ROW = "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-ash/50 focus-visible:bg-ash/50 active:bg-ash/80";

/**
 * The header's title as Notion's "New AI chat ⌄": the tutor's face and the
 * conversation's name. It opens who answers (when there is more than
 * Korepetytor AI), the recent conversations, and a new one.
 */
function PanelMenu({ title, agent, who, chatId, onPickAgent, onOpenChat, onNew }: { title: string; agent: Agent | null; who: string; chatId: string | null; onPickAgent: (id: string) => void; onOpenChat: (id: string) => void; onNew: () => void }) {
  const { state, profile } = useStudy();
  const [open, setOpen] = useState(false);
  const team = [{ id: "tutor", name: "Korepetytor AI", agent: null as Agent | null }, ...state.agents.map((member) => ({ id: member.id, name: member.name, agent: member as Agent | null }))];
  // A practice's question chats live with the practice, not in the history.
  const recent = state.chats.filter((chat) => inProfile(chat, profile.id) && !chat.context && (chat.unread || chat.messages.length)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  const pick = (action: () => void) => {
    action();
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Rozmowy i korepetytorzy"
      className="w-72 p-1"
      trigger={(props) => (
        <button type="button" {...props} className={cn("flex h-8 min-w-0 items-center gap-2 rounded-lg pl-1.5 pr-2 outline-none transition-colors hover:bg-black/[0.05] focus-visible:ring-2 focus-visible:ring-black/50", open && "bg-black/[0.05]")}>
          <AgentFace agent={agent} size={22} />
          <span className="min-w-0 truncate text-[14px] font-medium text-charcoal">{title}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="menu">
        {team.length > 1 ? (
          <>
            <p className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-fog">Kto odpowiada</p>
            {team.map((member) => (
              <button key={member.id} type="button" role="menuitemradio" aria-checked={member.id === who} onClick={() => pick(() => onPickAgent(member.id))} className={MENU_ROW}>
                <AgentFace agent={member.agent} size={20} still />
                <span className="min-w-0 flex-1 truncate">{member.name}</span>
                {member.id === who ? <Check className="size-4 shrink-0 text-charcoal" strokeWidth={2} aria-hidden /> : null}
              </button>
            ))}
          </>
        ) : null}
        {recent.length ? (
          <>
            <p className={cn("px-2 pb-1 pt-1.5 text-[11px] font-medium text-fog", team.length > 1 && "mt-1 border-t border-ash pt-2.5")}>Ostatnie rozmowy</p>
            {recent.map((chat) => (
              <button key={chat.id} type="button" role="menuitemradio" aria-checked={chat.id === chatId} onClick={() => pick(() => onOpenChat(chat.id))} className={MENU_ROW}>
                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                <span className="shrink-0 text-[11px] text-fog">{timeAgo(chat.updatedAt).replace(" temu", "")}</span>
              </button>
            ))}
          </>
        ) : null}
        <div className={cn((team.length > 1 || recent.length > 0) && "mt-1 border-t border-ash pt-1")}>
          <button type="button" role="menuitem" onClick={() => pick(onNew)} className={MENU_ROW}>
            <MessageSquarePlus className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
            Nowa rozmowa
          </button>
        </div>
      </div>
    </Popover>
  );
}

/**
 * Before a conversation, as Notion's panel opens: everything at the foot of
 * the sheet, left-aligned — the tutor's face, one question, and four plain
 * rows: what to do now (it starts at once), then three questions that fit
 * the page, each asked in one click.
 */
function Welcome({ area, agent, who, onAsk, onStarted }: { area: string; agent: Agent | null; who: string; onAsk: (text: string) => void; onStarted: () => void }) {
  const study = useStudy();
  const { state, profile, stats, log } = study;
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const next = useMemo(() => recommendations(state, profile, stats, log)[0], [state, profile, stats, log]);
  const rows: Array<{ key: string; icon: NavIconName; label: string; onPick: () => void; starts?: boolean }> = [
    ...(next
      ? [
          {
            key: "next",
            icon: "play" as NavIconName,
            label: next.title,
            starts: true,
            // The panel stays, its row loading, until the training is on the screen.
            onPick: () => void press("next", () => start(next.config, "recommended", next.reason)).then((opened) => opened && onStarted()),
          },
        ]
      : []),
    // With no session left there is nothing to ask: the composer's line says so.
    ...(sessionsLeft(state).left <= 0 ? [] : startersFor(area, study)).map((starter) => ({ key: starter.text, icon: starter.icon, label: starter.text, onPick: () => onAsk(starter.text) })),
  ].slice(0, 4);

  return (
    <div className="flex min-h-full flex-col justify-end">
      <div className="px-2.5">
        <AgentFace key={who} agent={agent} size={48} interactive />
      </div>
      <h2 className="mt-4 px-2.5 text-[18px] font-semibold leading-7 tracking-[-0.01em] text-charcoal">W czym mogę dziś pomóc?</h2>
      <ul className="mt-2 flex flex-col">
        {rows.map((row) => (
          <li key={row.key}>
            <button type="button" aria-disabled={(row.starts && offline) || undefined} aria-busy={busy(row.key) || undefined} title={row.starts && offline ? "Wymaga połączenia" : undefined} onClick={row.starts && offline ? undefined : row.onPick} className={cn("flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left outline-none transition-colors duration-75 hover:bg-black/[0.04] focus-visible:bg-black/[0.04] active:bg-black/[0.07]", row.starts && offline && OFFLINE_ROW)}>
              {busy(row.key) ? <Spinner className="size-4 shrink-0 text-steel" /> : <NavIcon name={row.icon} hovered={false} className="size-4 shrink-0 text-steel" />}
              <span className="min-w-0 flex-1 truncate text-[14px] text-charcoal">{row.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
