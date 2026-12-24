"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Ellipsis, CheckCheck, ChevronLeft } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { EVENT_ICON, eventSubject, useStudy } from "@/components/dashboard/pieces";
import { ButtonLink } from "@/components/dashboard/ui";
import { SUBJECT_DATA } from "@/lib/dashboard/curriculum";
import { timeAgo } from "@/lib/dashboard/engine";
import type { ActivityEvent } from "@/lib/dashboard/types";
import { useNotices } from "@/lib/dashboard/inbox";
import { cn } from "@/lib/cn";

/*
 * Powiadomienia: the rail bell's notification centre (moved out of views/HomeView.tsx on 2 Dec 2026, 2c, so the
 * sidebar on every page no longer pulls the whole Start page into its import graph). Unchanged otherwise.
 */

/** What Examax did or noticed by itself; the student's own work is Ostatnia praca's. */

/**
 * The notification centre on the greeting's frost: the three latest things
 * Examax did on its own — a routine's training, a topic's new status, a note
 * in memory. A blue dot marks each until it is opened or all are marked read;
 * a tiny "Wyczyść wszystkie" at the foot hides the lot until something new
 * comes. With the dev backend the list, what was read and what was cleared are the server's (public.notifications,
 * round E3); in the local preview they stay in this browser.
 *
 * A click opens the notice in place rather than leaving the page: the list
 * slides aside for its full text and one "Otwórz" that goes there. The body
 * keeps one height in both views, so the card under the greeting never
 * moves. Shown once the card itself is 48rem wide, so the greeting's lines
 * never wrap beside it.
 */
const NOTICE_ICON_BUTTON = "grid size-7 place-items-center rounded-md text-steel outline-none transition-colors hover:bg-white/80 hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]";

/**
 * `embedded` draws the list for the rail bell's popover, smaller: no card of
 * its own (the popover is the glass), 320px, up to five compact rows
 * scrolling inside 360px, "mark all read" as an icon and "Wyczyść wszystkie"
 * in a ⋯ menu, and "Zobacz wszystkie" at the foot.
 */
export function Notifications({ embedded = false }: { embedded?: boolean }) {
  const { profile } = useStudy();
  // `shownId` outlives `openId`, so the notice stays drawn while it slides away.
  const [openId, setOpenId] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const rowsRef = useRef<HTMLUListElement>(null);
  // The server's inbox where it is the source (round E3), this browser's list otherwise: the same store the bell's dot reads (POL 25).
  const notices = useNotices(profile.id);
  const items = notices.events.slice(0, embedded ? 5 : 3);
  const readIds = notices.read;
  const unread = items.filter((event) => !readIds.includes(event.id));
  const shown = items.find((event) => event.id === shownId);
  const open = !!openId && shown?.id === openId;

  // Focus follows the view: the back button on opening, the notice's row on the way back.
  const opened = useRef(false);
  useEffect(() => {
    if (open) backRef.current?.focus({ preventScroll: true });
    else if (opened.current) rowsRef.current?.querySelector<HTMLElement>(`[data-notice="${shownId}"]`)?.focus({ preventScroll: true });
    opened.current = open;
  }, [open, shownId]);

  const markRead = notices.markRead;
  const clearAll = () => {
    notices.clearAll();
    setOpenId(null);
  };
  const show = (id: string) => {
    setShownId(id);
    setOpenId(id);
    markRead([id]);
  };

  return (
    <section
      aria-labelledby="home-notifications"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") setOpenId(null);
      }}
      className={embedded ? "relative w-[360px] max-w-[calc(100vw-2rem)]" : "hidden w-[22rem] shrink-0 rounded-largecards border border-white/80 bg-white/55 p-1.5 shadow-[0_12px_32px_-16px_rgb(30_64_175/0.35),inset_0_1px_0_rgb(255_255_255/0.6)] backdrop-blur-md @3xl:block [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.04)] [html[data-dashboard-theme=dark]_&]:shadow-none"}
    >
      <div className="flex h-8 items-center justify-between gap-2 pl-1 pr-1">
        {open ? (
          <button ref={backRef} type="button" onClick={() => setOpenId(null)} aria-label="Wróć do powiadomień" className={"flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-charcoal outline-none transition-colors hover:bg-white/80 focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]"}>
            <ChevronLeft className="size-3.5 text-steel" strokeWidth={1.75} aria-hidden />
            <span id="home-notifications">Powiadomienia</span>
          </button>
        ) : (
          <h3 id="home-notifications" className="flex h-7 items-center gap-1.5 px-1.5 text-[13px] font-medium text-charcoal">
            <Bell className="size-3.5 text-steel" strokeWidth={1.75} aria-hidden />
            Powiadomienia
          </h3>
        )}
        {embedded && !open ? (
          <span className="flex items-center gap-0.5">
            {unread.length ? (
              <Tooltip content="Oznacz wszystkie jako przeczytane">
                <button type="button" onClick={() => markRead(items.map((event) => event.id))} aria-label="Oznacz wszystkie jako przeczytane" className={NOTICE_ICON_BUTTON}>
                  <CheckCheck className="size-3.5" strokeWidth={1.75} aria-hidden />
                </button>
              </Tooltip>
            ) : null}
            {items.length ? (
              <button type="button" onClick={() => setMenu((current) => !current)} aria-label="Więcej" aria-expanded={menu} className={NOTICE_ICON_BUTTON}>
                <Ellipsis className="size-3.5" strokeWidth={1.75} aria-hidden />
              </button>
            ) : null}
            {menu ? (
              <span className="absolute right-1.5 top-9 z-10 rounded-lg border border-ash bg-white p-1 shadow-[0_10px_30px_-8px_rgba(0,0,0,0.16)]">
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    clearAll();
                  }}
                  className="flex h-7 items-center whitespace-nowrap rounded-md px-2 text-xs text-charcoal outline-none transition-colors hover:bg-paper-mist focus-visible:bg-paper-mist"
                >
                  Wyczyść wszystkie
                </button>
              </span>
            ) : null}
          </span>
        ) : !open && unread.length ? (
          <button type="button" onClick={() => markRead(items.map((event) => event.id))} className={"flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-steel outline-none transition-colors hover:bg-white/80 hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]"}>
            <CheckCheck className="size-3.5" strokeWidth={1.75} aria-hidden />
            Oznacz jako przeczytane
          </button>
        ) : null}
      </div>

      <div className={embedded ? "max-h-[296px] overflow-y-auto overflow-x-hidden" : "h-[8.25rem] overflow-hidden"}>
        <div className={cn("flex h-full w-[200%] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none", open && "-translate-x-1/2")}>
          <div inert={open} className="h-full w-1/2">
            {items.length ? (
              <ul ref={rowsRef} className="flex flex-col">
                {items.map((event) => (
                  <NoticeRow key={event.id} event={event} unread={!readIds.includes(event.id)} compact={embedded} onOpen={() => show(event.id)} />
                ))}
              </ul>
            ) : (
              <div className={cn("flex h-full flex-col items-center justify-center gap-2", embedded && "py-8")}>
                <Bell className="size-4 text-fog" strokeWidth={1.75} aria-hidden />
                <p className="text-[13px] text-fog">Nic nowego</p>
              </div>
            )}
          </div>
          <div inert={!open} className="h-full w-1/2">
            {shown ? <NoticeDetail event={shown} /> : null}
          </div>
        </div>
      </div>
      <div className={cn("mt-1 flex h-7 items-center justify-center border-t", items.length && !open ? "border-black/[0.05]" : "border-transparent")}>
        {embedded ? (
          items.length && !open ? (
            <Link href="/dashboard/recent" className="rounded-md px-2 py-0.5 text-[11.5px] text-fog outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              Zobacz wszystkie
            </Link>
          ) : null
        ) : items.length && !open ? (
          <button type="button" onClick={clearAll} className="rounded-md px-2 py-0.5 text-[11.5px] text-fog outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            Wyczyść wszystkie
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The notice's glyph on a small round of glass — round, where Polecane's
 * rows sit on square tiles, so the two lists never read as one. An unread
 * notice wears a blue dot on the rim. Shared by the row and the open view.
 */
function NoticeGlyph({ kind, unread = false }: { kind: ActivityEvent["kind"]; unread?: boolean }) {
  const Icon = EVENT_ICON[kind];
  return (
    <span aria-hidden className={"relative grid size-7 shrink-0 place-items-center rounded-full bg-white/85 shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-[rgb(0_0_0/0.06)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.07)] [html[data-dashboard-theme=dark]_&]:ring-[rgb(255_255_255/0.1)]"}>
      <Icon className="size-3.5 text-steel" strokeWidth={1.75} />
      <span className={cn("absolute -right-0.5 -top-0.5 size-2 rounded-full bg-electric-blue ring-2 ring-white transition-[opacity,transform] duration-300", unread ? "opacity-100" : "scale-50 opacity-0")} />
    </span>
  );
}

/** The subject and the notice's age, e.g. "Matematyka · 2 godz. temu". */
function noticeMeta(event: ActivityEvent) {
  const subject = eventSubject(event);
  return [subject ? SUBJECT_DATA[subject].name : undefined, timeAgo(event.at)].filter(Boolean).join(" · ");
}

/**
 * One notice in the list, as a notification centre sets it: the glyph, the
 * title with its age on the right where Polecane keeps a chevron, then its
 * detail or subject. Read notices fall back to grey. A click opens it in place.
 */
function NoticeRow({ event, unread, compact = false, onOpen }: { event: ActivityEvent; unread: boolean; compact?: boolean; onOpen: () => void }) {
  const subject = eventSubject(event);
  const sub = event.detail ?? (subject ? SUBJECT_DATA[subject].name : null);
  // The bell's compact row (B4, 2026-11-20): the whole title, up to two lines, then the subject and age on their own line.
  if (compact)
    return (
      <li>
        <button type="button" data-notice={event.id} onClick={onOpen} className={"flex w-full items-start gap-2.5 rounded-[10px] p-2 text-left outline-none transition-colors duration-75 hover:bg-white/80 focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.05)]"}>
          <NoticeGlyph kind={event.kind} unread={unread} />
          <span className="min-w-0 flex-1">
            <span className={cn("line-clamp-2 text-[13px] leading-[18px] transition-colors duration-300", unread ? "font-medium text-charcoal" : "text-steel")}>{event.title}</span>
            <span className="mt-0.5 block truncate text-xs tabular-nums text-fog">{noticeMeta(event)}</span>
          </span>
          {unread ? <span className="sr-only">, nieprzeczytane</span> : null}
        </button>
      </li>
    );
  return (
    <li>
      <button type="button" data-notice={event.id} onClick={onOpen} className={"flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left outline-none transition-colors duration-75 hover:bg-white/80 focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.05)]"}>
        <NoticeGlyph kind={event.kind} unread={unread} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-[13px] transition-colors duration-300", unread ? "font-medium text-charcoal" : "text-steel")}>{event.title}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-fog">{timeAgo(event.at).replace(/ temu$/, "")}</span>
          </span>
          {sub ? <span className="block truncate text-xs text-fog">{sub}</span> : null}
        </span>
        {unread ? <span className="sr-only">, nieprzeczytane</span> : null}
      </button>
    </li>
  );
}

/** Where a notice's link leads, as its button says it. */
function openLabel(href: string) {
  if (href.startsWith("/dashboard/training/session")) return "Otwórz trening";
  if (href.startsWith("/dashboard/roadmap/topics")) return "Otwórz temat";
  if (href.startsWith("/dashboard/roadmap")) return "Otwórz roadmapę";
  return "Otwórz";
}

/** An opened notice: its full title, subject and age, any detail, and the one way to go there. */
function NoticeDetail({ event }: { event: ActivityEvent }) {
  return (
    <div className="flex gap-2.5 px-2.5 pt-1.5">
      <NoticeGlyph kind={event.kind} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[13px] font-medium leading-snug text-charcoal">{event.title}</p>
        <p className="mt-0.5 truncate text-xs text-fog">{noticeMeta(event)}</p>
        {event.detail ? <p className="mt-1.5 truncate text-xs text-steel">{event.detail}</p> : null}
        {event.href ? (
          <ButtonLink href={event.href} variant="secondary" size="xs" className="mt-3">
            {openLabel(event.href)}
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}
