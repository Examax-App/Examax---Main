"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Ellipsis, LoaderCircle, PencilLine, Search, Share, Trash2 } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Popover } from "@/components/dashboard/Floating";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { MenuItem, useStudy } from "@/components/dashboard/pieces";
import { Button } from "@/components/dashboard/ui";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { Modal } from "@/components/ui/Modal";
import { plural } from "@/lib/dashboard/content";
import { inProfile, timeAgo } from "@/lib/dashboard/engine";
import { useOffline } from "@/lib/dashboard/connection";
import { loadMoreChats, useChatPaging } from "@/lib/dashboard/chats";
import { renameChat } from "@/lib/dashboard/store";
import { removeChat } from "@/lib/dashboard/sync";
import type { Agent, Chat } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Korepetytor AI in the dashboard's panel, set as every other section is
 * (lib/dashboard/nav.ts): the title, "Nowa rozmowa" and the section's pages,
 * then — this section's own group — the conversations: searched from the
 * glass beside "Rozmowy", filed by day as Claude files them, each renamed in
 * its row, shared or deleted from its "⋯". On a phone they travel in the
 * dashboard's drawer with the rest of the panel.
 */

/** The day groups folded shut in the panel, remembered per browser. */
const GROUPS_KEY = "examax:ai-groups";

/*
 * The conversation whose row is being renamed. The panel and the
 * conversation's own menu sit in different parts of the page, so the one
 * value they share lives here rather than in a provider around either.
 */
let renamingId: string | null = null;
const renameListeners = new Set<() => void>();

function setRenaming(chatId: string | null) {
  renamingId = chatId;
  renameListeners.forEach((listener) => listener());
}

function useRenaming() {
  return useSyncExternalStore(
    (listener) => {
      renameListeners.add(listener);
      return () => renameListeners.delete(listener);
    },
    () => renamingId,
    () => null,
  );
}

/**
 * Renaming a conversation, as Claude does it: no dialog — its row in the
 * panel turns into the field, the name already selected. Below 1024px the
 * panel lives in the drawer, so the drawer opens first.
 */
export function useRenameChat() {
  const { setSidebarOpen } = useDashboard();
  return (chatId: string) => {
    if (!window.matchMedia("(min-width: 1024px)").matches) setSidebarOpen(true);
    setRenaming(chatId);
  };
}

const DAY_MS = 86_400_000;

/** Conversations by when they were last touched, as Claude files them: today, yesterday, the last week, the last month, older. */
function groupByDay(chats: Chat[]) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  const groups: Array<{ label: string; chats: Chat[] }> = [
    { label: "Dziś", chats: [] },
    { label: "Wczoraj", chats: [] },
    { label: "Ostatnie 7 dni", chats: [] },
    { label: "Ostatnie 30 dni", chats: [] },
    { label: "Starsze", chats: [] },
  ];
  for (const chat of [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const at = new Date(chat.updatedAt).getTime();
    const index = at >= today ? 0 : at >= today - DAY_MS ? 1 : at >= today - 7 * DAY_MS ? 2 : at >= today - 30 * DAY_MS ? 3 : 4;
    groups[index].chats.push(chat);
  }
  return groups.filter((group) => group.chats.length);
}

/**
 * "Rozmowy" — the panel's group of conversations: its heading as every
 * panel heads a group, with the search folded into a glass beside it until
 * wanted (as ChatGPT keeps its own), then the conversations by day.
 */
export function TutorConversations() {
  const pathname = usePathname();
  const { state, profile } = useStudy();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const needle = query.trim().toLowerCase();
  const [folded, setFolded] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(GROUPS_KEY) ?? "[]");
      return Array.isArray(saved) ? saved.filter((label): label is string => typeof label === "string") : [];
    } catch {
      return [];
    }
  });
  const fold = (label: string) => {
    const next = folded.includes(label) ? folded.filter((entry) => entry !== label) : [...folded, label];
    setFolded(next);
    try {
      window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
    } catch {
      // Blocked storage: the fold holds for this visit.
    }
  };
  // A practice's question chats stay with the practice: they never fill the list or its search.
  const chats = state.chats.filter((chat) => inProfile(chat, profile.id) && !chat.context && (!needle || chat.title.toLowerCase().includes(needle) || chat.messages.some((message) => message.text.toLowerCase().includes(needle))));

  return (
    <section aria-labelledby="tutor-conversations" className="flex flex-col">
      <div className={cn("mb-1 flex h-8 items-center gap-1", !searching && "pl-3")}>
        {searching ? (
          <label className="flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-lg bg-black/[0.04] ring-1 ring-inset ring-black/10 pl-2 pr-2.5 text-sm transition-shadow focus-within:ring-black/25 motion-safe:animate-fade-in">
            <span aria-hidden className="grid size-5 shrink-0 place-items-center">
              <Search className="size-3.5 text-fog" strokeWidth={1.75} />
            </span>
            <span className="sr-only">Szukaj w rozmowach</span>
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onBlur={() => {
                if (!query.trim()) setSearching(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                setQuery("");
                setSearching(false);
              }}
              placeholder="Szukaj w rozmowach"
              className="min-w-0 flex-1 bg-transparent text-charcoal outline-none placeholder:text-silver"
            />
          </label>
        ) : (
          <>
            <h2 id="tutor-conversations" className="min-w-0 flex-1 text-sm font-normal text-fog">
              Rozmowy
            </h2>
            <button type="button" onClick={() => setSearching(true)} aria-label="Szukaj w rozmowach" className="mr-1 grid size-6 place-items-center rounded-md text-fog outline-none transition-colors hover:bg-black/5 hover:text-charcoal active:bg-black/10 focus-visible:ring-2 focus-visible:ring-black/50">
              <Search className="size-3.5" strokeWidth={1.75} aria-hidden />
            </button>
          </>
        )}
      </div>

      <nav aria-label="Rozmowy">
        {groupByDay(chats).map((group) => {
          // A search shows every match, folded group or not.
          const shut = !needle && folded.includes(group.label);
          return (
            <section key={group.label} className="mt-2 first:mt-0">
              <h3>
                <button type="button" aria-expanded={!shut} onClick={() => fold(group.label)} className="group/fold flex h-7 w-full select-none items-center gap-1 rounded-md px-2 text-xs text-silver outline-none transition-colors hover:text-steel focus-visible:ring-2 focus-visible:ring-black/50">
                  {group.label}
                  <ChevronDown className={cn("size-3 transition-[transform,opacity] duration-200 ease-out", shut ? "-rotate-90 opacity-100" : "opacity-0 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100")} strokeWidth={2} aria-hidden />
                </button>
              </h3>
              {/* Folding animates the row stack's height, as the rest of the shell moves: short, eased out, no bounce. */}
              <div inert={shut} className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", shut ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")}>
                <ul className="flex min-h-0 flex-col gap-0.5 overflow-hidden">
                  {group.chats.map((chat) => (
                    <ChatRow key={chat.id} chat={chat} selected={pathname === `/dashboard/tutor/chat/${chat.id}`} agent={state.agents.find((agent) => agent.id === chat.agentId) ?? null} />
                  ))}
                </ul>
              </div>
            </section>
          );
        })}
        {!chats.length ? (
          needle ? (
            <p className="px-2 py-6 text-center text-sm text-fog">Nic nie znaleziono.</p>
          ) : (
            <Link href="/dashboard/tutor" className="mt-1 flex flex-col gap-0.5 rounded-lg p-2 text-sm outline-none transition-colors duration-75 hover:bg-black/5 active:bg-black/10 focus-visible:ring-2 focus-visible:ring-black/50">
              <span className="text-graphite">Zacznij pierwszą rozmowę</span>
              <span className="text-xs text-fog">Zapytaj o temat, trening albo plan</span>
            </Link>
          )
        ) : null}
        <OlderChats />
      </nav>
    </section>
  );
}

/** The end of the list: while the server holds older conversations, reaching it reads the next page. Nothing is drawn. */
function OlderChats() {
  const { next, loading } = useChatPaging();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !next || loading) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreChats();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [next, loading]);
  return next ? <div ref={ref} aria-hidden className="h-px" /> : null;
}

/**
 * A conversation in the panel: its tutor's face as it really looks, shaded
 * but held still (it never animates here) — and its name; "⋯" on hover with what can be done to it.
 */
function ChatRow({ chat, selected, agent }: { chat: Chat; selected: boolean; agent: Agent | null }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const renaming = useRenaming();
  const [menu, setMenu] = useState(false);
  const [removing, setRemoving] = useState(false);
  if (renaming === chat.id) {
    return (
      <li>
        <RenameRow chat={chat} agent={agent} onDone={() => setRenaming(null)} />
      </li>
    );
  }
  return (
    <li className="group/row relative">
      <Link
        href={`/dashboard/tutor/chat/${chat.id}`}
        aria-current={selected ? "page" : undefined}
        onDoubleClick={(event) => {
          event.preventDefault();
          setRenaming(chat.id);
        }}
        className={cn(
          "flex h-8 items-center gap-2.5 rounded-lg pl-2 pr-8 text-sm outline-none transition-[background-color,color] duration-75 focus-visible:ring-2 focus-visible:ring-black/50",
          selected ? "bg-soft-blue/60 font-medium text-electric-blue hover:bg-soft-blue/90 active:bg-soft-blue" : menu ? "bg-black/5 text-graphite" : "text-graphite hover:bg-black/5 active:bg-black/10",
        )}
      >
        <AgentFace agent={agent} size={20} still />
        <span className="min-w-0 flex-1 truncate leading-5">{chat.title}</span>
      </Link>
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label={`Opcje rozmowy: ${chat.title}`}
        className="w-48 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label={`Opcje rozmowy: ${chat.title}`} className={cn("absolute right-1 top-1 grid size-6 place-items-center rounded-md outline-none transition-[opacity,background-color,color] hover:bg-black/5 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50", selected ? "text-electric-blue" : "text-steel hover:text-charcoal", menu ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover/row:opacity-100")}>
            <Ellipsis className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem icon={PencilLine} onClick={() => { setMenu(false); setRenaming(chat.id); }}>
            Zmień nazwę
          </MenuItem>
          <MenuItem icon={Share} onClick={() => { setMenu(false); notify("Udostępnianie rozmów ruszy razem z platformą.", "error"); }}>
            Udostępnij
          </MenuItem>
          <MenuItem icon={Trash2} danger onClick={() => { setMenu(false); setRemoving(true); }}>
            Usuń rozmowę
          </MenuItem>
        </div>
      </Popover>
      <DeleteChatDialog
        chat={chat}
        open={removing}
        onClose={() => setRemoving(false)}
        onDeleted={() => {
          notify("Usunięto rozmowę.");
          if (selected) router.push("/dashboard/tutor");
        }}
      />
    </li>
  );
}

/**
 * The row while its name is edited: the same height, face and type as the
 * link it stands in for, in the row's own tint with a hairline inside — not a
 * white card laid over the panel. The whole name is selected, so
 * typing replaces it; Enter or a click anywhere else keeps it, Escape (or
 * an empty name) leaves it as it was.
 */
function RenameRow({ chat, agent, onDone }: { chat: Chat; agent: Agent | null; onDone: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(chat.title);
  const finished = useRef(false);
  const [shownAt] = useState(() => Date.now());
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    // After the drawer has started to open (on a phone), so the focus does not scroll it sideways.
    const frame = window.requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const title = value.trim();
    if (save && title && title !== chat.title) renameChat(chat.id, title);
    onDone();
  };
  return (
    <div className="flex h-8 items-center gap-2.5 rounded-lg bg-black/[0.04] ring-1 ring-inset ring-black/10 pl-2 pr-2 focus-within:ring-black/25">
      <AgentFace agent={agent} size={20} still />
      <label htmlFor={`rename-${chat.id}`} className="sr-only">
        Nazwa rozmowy
      </label>
      <input
        ref={field}
        id={`rename-${chat.id}`}
        value={value}
        maxLength={80}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          // A double-click on another conversation opens it with its first click; the page change that
          // follows takes the focus for a moment. Within that moment, hand the focus back instead of ending.
          if (Date.now() - shownAt < 600) {
            window.requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
            return;
          }
          finish(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
          }
        }}
        className="h-full min-w-0 flex-1 bg-transparent text-sm leading-5 text-charcoal outline-none"
      />
    </div>
  );
}

/**
 * "Usunąć rozmowę?" — from the panel's "⋯" and from the conversation's own
 * menu. One quiet card: the question, the conversation it is about as the
 * panel shows it (face, name, how much is in it), what stays, and two
 * equal buttons. Anuluj holds the focus, so a stray Enter deletes nothing.
 * The server's copy goes first; on a refusal the conversation stays.
 */
export function DeleteChatDialog({ chat, open, onClose, onDeleted }: { chat: Chat; open: boolean; onClose: () => void; onDeleted: () => void }) {
  const id = useId();
  const { state } = useStudy();
  const agent = state.agents.find((candidate) => candidate.id === chat.agentId) ?? null;
  const count = chat.messages.length;
  const { notify } = useDashboard();
  const offline = useOffline();
  const [busy, setBusy] = useState(false);
  // One that never reached the server needs no connection to go; one being answered is on its way there.
  const onServer = !!chat.remoteId || chat.messages.some((message) => message.streaming);
  const remove = async () => {
    setBusy(true);
    const removed = await removeChat(chat.id);
    setBusy(false);
    onClose();
    if (removed) onDeleted();
    else notify("Nie udało się usunąć rozmowy. Spróbuj ponownie.", "error");
  };
  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} labelledBy={`${id}-title`} className="max-w-[400px]">
      <div className="p-5">
        <h2 id={`${id}-title`} className="text-base font-semibold text-charcoal">
          Usunąć rozmowę?
        </h2>
        <p id={`${id}-text`} className="mt-1 text-pretty text-sm text-steel">
          Zniknie z{"\u00a0"}listy razem z{"\u00a0"}wiadomościami. Treningi i{"\u00a0"}zmiany w{"\u00a0"}roadmapie, które z{"\u00a0"}niej powstały, zostają.
        </p>
        <div className="mt-4 flex cursor-default select-none items-center gap-3 rounded-lg border border-ash bg-canvas-muted px-3 py-2.5">
          <AgentFace agent={agent} size={28} still />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-charcoal">{chat.title}</span>
            <span className="block truncate text-xs text-fog">
              {count ? `${plural(count, "wiadomość", "wiadomości", "wiadomości")} · ${timeAgo(chat.updatedAt)}` : chat.unread ? timeAgo(chat.updatedAt) : "Pusta rozmowa"}
            </span>
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="secondary" autoFocus disabled={busy} onClick={onClose}>
            Anuluj
          </Button>
          <NeedsConnection needed={onServer} className="grid rounded-lg">
            <Button variant="danger" aria-describedby={`${id}-text`} disabled={busy || (onServer && offline)} aria-busy={busy} onClick={remove}>
              {busy ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              Usuń rozmowę
            </Button>
          </NeedsConnection>
        </div>
      </div>
    </Modal>
  );
}
