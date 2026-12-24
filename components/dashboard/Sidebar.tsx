"use client";

import { BillingNotice } from "@/components/dashboard/BillingNotice";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ShortcutsDialog } from "@/components/dashboard/HelpDialogs";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { NavIcon, type NavIconName } from "@/components/dashboard/NavIcon";
import { RailTooltip } from "@/components/dashboard/Floating";
import { ExamSwitcher, UserMenu } from "@/components/dashboard/RailMenus";
import { GlassSurface, Popover } from "@/components/dashboard/Floating";
import { Notifications } from "@/components/dashboard/Notifications";
import { refreshInbox, useNotices } from "@/lib/dashboard/inbox";
import { aiPlan, sessionsLeft, simulationsUsed } from "@/lib/dashboard/engine";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { DiscoverFilters } from "@/components/dashboard/DiscoverFilters";
import { TutorConversations } from "@/components/dashboard/ai/AiShell";
import { AREAS, PRODUCTS, areaFor, isActive, productFor, type AreaId, type NavItem } from "@/lib/dashboard/nav";
import { PLAN_LIMITS, nextPlan } from "@/lib/dashboard/plans";
import { todayOf } from "@/lib/dashboard/limits";
import { refreshPracticeUsage, usePracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { useSimulationUsage } from "@/lib/dashboard/data/simulationUsage";
import { activeProfile, useDashboardState } from "@/lib/dashboard/store";
import { INK_DARK } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * The sidebar: 304px in all.
 *
 *   The rail (64px)   the exam-profile switcher on top (dub's workspace
 *                     switcher), then one button per section (§9); news,
 *                     help, settings and the student's menu at the foot.
 *                     The open section's button sits on a white tile.
 *   The panel (240px) a paper-mist card holding every section's navigation
 *                     at once (Trening's marketplace, Odkrywaj, swaps its
 *                     links for filters, as dub's does). Only the open one is
 *                     shown; moving to another glides the old one out and the
 *                     new one in from the side it sits on (AreasPanel). Its
 *                     overflow fades out at the bottom, and the plan's usage
 *                     stays pinned under it.
 */

const RAIL_BUTTON =
  "relative flex items-center justify-center rounded-lg text-graphite outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-black/50";

/** The path the sidebar shows as active: the one just clicked, while its page gets ready. */
const NavPath = createContext<{ path: string; go: (href: string) => void } | null>(null);

function Link({ href, ...props }: Omit<React.ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  const nav = useContext(NavPath);
  return (
    <NextLink
      {...props}
      href={href}
      onNavigate={(event) => {
        if (!nav || !href.startsWith("/dashboard")) return;
        event.preventDefault();
        nav.go(href);
      }}
    />
  );
}

/**
 * The path the sidebar shows: the real pathname, or — only while the page is still where a sidebar click left
 * it — the path just clicked, so the click answers at once. Any other way of moving (back and forward, a link
 * on the page, a deep link) drops it, and it never outlives 5s. (It was a `useOptimistic` value before
 * 2026-11-18, which held the clicked section until that click's own navigation settled: a link on the page
 * taken meanwhile left the panel on a section the student never reached.)
 */
function useShownPath() {
  const router = useDashboardRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState<{ href: string; from: string } | null>(null);
  useEffect(() => {
    if (!pending) return;
    const clear = () => setPending(null);
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (link && !link.closest("[data-sidebar-nav]")) clear();
    };
    window.addEventListener("popstate", clear);
    document.addEventListener("click", onClick, true);
    const timer = window.setTimeout(clear, 5000);
    return () => {
      window.removeEventListener("popstate", clear);
      document.removeEventListener("click", onClick, true);
      window.clearTimeout(timer);
    };
  }, [pending]);
  const path = pending && pending.from === pathname ? pending.href : pathname;
  const go = (href: string) => {
    setPending({ href: href.split("?")[0], from: pathname });
    router.push(href);
  };
  return { path, go };
}

export function Sidebar() {
  const { path: pathname, go } = useShownPath();
  const current = areaFor(pathname);

  return (
    <NavPath.Provider value={{ path: pathname, go }}>
    <div className="h-full w-[304px] overflow-hidden">
      <nav aria-label="Panel Examax" data-sidebar-nav="" className="grid h-full w-[304px] grid-cols-[64px_1fr]">
        {/* Rail */}
        <div data-arrow-area="rail" className="flex min-h-0 flex-col items-center justify-between">
          <div className="flex flex-col items-center gap-2 p-2 pt-3">
            <ExamSwitcher />
            <div className="mt-1 flex flex-col items-center gap-2">
              {PRODUCTS.map((product) => (
                <ProductButton key={product.id} {...product} active={productFor(current) === product.id} />
              ))}
            </div>
          </div>
          <div className="flex flex-col items-center gap-1.5 py-3">
            <NoticeBell />
            <RailLink href="/updates" label="Aktualności" icon="news" external />
            <RailLink href="/contact/support" label="Pomoc" icon="help" external />
            <ShortcutsKey />
            <RailLink href="/dashboard/settings" label="Ustawienia" icon="gear" active={current === "settings"} tour="settings" />
            <div className="flex size-12 items-center justify-center">
              <UserMenu />
            </div>
          </div>
        </div>

        {/* Panel */}
        <div data-arrow-area="panel" className="size-full overflow-hidden py-2 pr-2">
          <AreasPanel current={current} />
        </div>
      </nav>
    </div>
    </NavPath.Provider>
  );
}

/* ── Rail ────────────────────────────────────────────────────────────────── */

function ProductButton({ id, label, description, href, icon, active }: { id: string; label: string; description: string; href: string; icon: NavIconName; active: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <RailTooltip label={label} description={description}>
      <Link
        href={href}
        aria-label={label}
        aria-current={active ? "true" : undefined}
        data-tour={id}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        // Reached by the arrow keys, the icon moves as under the pointer (kit.tsx useArrowNavigation).
        onFocus={(event) => event.currentTarget.hasAttribute("data-arrow-focus") && setHovered(true)}
        onBlur={() => setHovered(false)}
        className={cn(RAIL_BUTTON, "size-9", active ? "bg-white shadow-subtle" : "hover:bg-black/5 active:bg-black/10")}
      >
        <NavIcon name={icon} hovered={hovered} className="size-[18px]" />
      </Link>
    </RailTooltip>
  );
}

function RailLink({ href, label, icon, active = false, tour, external = false }: { href: string; label: string; icon: NavIconName; active?: boolean; tour?: string; /** A page of the public site: opens in a new tab so the student keeps the app. */ external?: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <RailTooltip label={label}>
      <Link
        href={href}
        aria-label={label}
        aria-current={active ? "true" : undefined}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        data-tour={tour}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        // Reached by the arrow keys, the icon moves as under the pointer (kit.tsx useArrowNavigation).
        onFocus={(event) => event.currentTarget.hasAttribute("data-arrow-focus") && setHovered(true)}
        onBlur={() => setHovered(false)}
        className={cn(RAIL_BUTTON, "size-10", active ? "bg-white shadow-subtle" : "hover:bg-black/5 active:bg-black/10")}
      >
        <NavIcon name={icon} hovered={hovered} className="size-5" />
      </Link>
    </RailTooltip>
  );
}

/** "?" anywhere outside a field opens the keyboard shortcuts (the rail's Pomoc is a plain link to support). */
function ShortcutsKey() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "?" || event.metaKey || event.ctrlKey || target?.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return <ShortcutsDialog open={open} onClose={() => setOpen(false)} />;
}

/**
 * Powiadomienia on the rail: a bell with a blue dot while something is
 * unread, opening the notification list as glass beside the rail.
 */
function NoticeBell() {
  const state = useDashboardState();
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  // The same store as the list it opens (POL 25): reading or clearing there, or a new notice, moves the dot at once.
  const unread = useNotices(state.activeProfileId).unread > 0;
  return (
    <GlassSurface.Provider value>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) void refreshInbox();
        }}
        side="right"
        label="Powiadomienia"
        className="p-1.5"
        trigger={(props) => (
          <RailTooltip label="Powiadomienia" disabled={open}>
            <button type="button" {...props} aria-label={unread ? "Powiadomienia, nowe" : "Powiadomienia"} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)} className={cn(RAIL_BUTTON, "relative size-10", open ? "bg-white shadow-subtle" : "hover:bg-black/5 active:bg-black/10")}>
              <NavIcon name="bell" hovered={hovered} className="size-5" />
              {unread ? <span aria-hidden className="absolute right-2 top-2 size-2 rounded-full bg-electric-blue ring-2 ring-[var(--color-canvas-muted,#f5f5f5)]" /> : null}
            </button>
          </RailTooltip>
        )}
      >
        <Notifications embedded />
      </Popover>
    </GlassSurface.Provider>
  );
}

/* ── Panel ───────────────────────────────────────────────────────────────── */

/** How far the panel has scrolled, 0–1; 1 when there is nothing to scroll. */
function useScrollProgress(ref: React.RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(1);
  const update = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const room = node.scrollHeight - node.clientHeight;
    setProgress(room <= 1 ? 1 : node.scrollTop / room);
  }, [ref]);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [ref, update]);
  return { progress, update };
}

/** The rail's order: an area further down arrives from the right, one further up from the left. */
const ORDER: AreaId[] = ["home", "training", "discover", "roadmap", "progress", "simulations", "tutor", "settings"];

/** Areas sharing a heading (Trening and its Odkrywaj) keep it in place and swap only what is under it. */
const headingOf = (id: AreaId) => `${AREAS[id].title}|${AREAS[id].backHref ?? ""}`;

/*
 * The swap: the outgoing panel drifts a short way towards the side it is
 * leaving by and fades, while the incoming one glides in from the other side
 * on a critically damped spring — no overshoot, most of the travel early and
 * a long, soft settle, so it reads as one calm movement rather than a cut.
 * The incoming fade waits for the outgoing one to be nearly gone, so the two
 * lists never show at once.
 * popLayout lifts the outgoing panel out of the flow, so the two overlap
 * without the column jumping. Reduced motion keeps only the crossfade.
 */
const SHIFT = 28;
const slide = (reduce: boolean): Variants => ({
  enter: (direction: number) => ({ x: reduce ? 0 : direction * SHIFT, opacity: 0, filter: reduce ? "none" : "blur(2px)" }),
  // The resting state is the same with or without reduced motion: it is what
  // the server renders, before the client knows the preference.
  center: {
    x: 0,
    opacity: 1,
    filter: "blur(0px)",
    transition: { x: { type: "spring", duration: 0.5, bounce: 0 }, opacity: { duration: 0.22, delay: 0.06, ease: "easeOut" }, filter: { duration: 0.22, delay: 0.06, ease: "easeOut" } },
  },
  exit: (direction: number) => ({
    x: reduce ? 0 : direction * -SHIFT * 0.6,
    opacity: 0,
    filter: reduce ? "none" : "blur(2px)",
    pointerEvents: "none",
    transition: { duration: 0.12, ease: [0.4, 0, 1, 1] },
  }),
});

function AreasPanel({ current }: { current: AreaId }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { progress, update } = useScrollProgress(scrollRef);
  const reduce = useReducedMotion() ?? false;
  const variants = slide(reduce);

  // Which way the last move went, settled during render so the incoming and outgoing panels agree on it.
  const [shown, setShown] = useState({ area: current, direction: 1 });
  if (shown.area !== current) setShown({ area: current, direction: ORDER.indexOf(current) > ORDER.indexOf(shown.area) ? 1 : -1 });
  const { direction } = shown;

  return (
    <div className="flex h-full w-[232px] flex-col rounded-cards bg-paper-mist">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={scrollRef} onScroll={update} className="scrollbar-hide h-full overflow-y-auto overflow-x-hidden overscroll-contain rounded-cards">
          <div className="relative flex flex-col p-3 text-fog">
            {/* Clipped sideways only, and the scroller above fills the panel: the leaving list may be taller than the arriving one and must not lose its foot. */}
            <div className="relative w-full overflow-x-clip">
              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <motion.div key={headingOf(current)} custom={direction} variants={variants} initial="enter" animate="center" exit="exit" className="relative flex w-full flex-col">
                  <AreaHeading id={current} />
                  <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                    <motion.div key={current} custom={direction} variants={variants} initial="enter" animate="center" exit="exit" className="w-full">
                      <AreaLinks id={current} />
                    </motion.div>
                  </AnimatePresence>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 rounded-b-cards bg-gradient-to-t from-paper-mist to-transparent transition-opacity duration-150"
          style={{ opacity: 1 - progress ** 2 }}
        />
      </div>
      <SidebarUsage />
    </div>
  );
}

function AreaHeading({ id }: { id: AreaId }) {
  const area = AREAS[id];
  return area.backHref ? (
    <Link href={area.backHref} className="group mb-2 flex items-center gap-3 rounded-lg px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-black/50">
      <span className="flex size-6 items-center justify-center rounded-lg bg-ash/70 text-fog transition-[transform,background-color,color] duration-150 group-hover:-translate-x-0.5 group-hover:bg-black/10 group-hover:text-steel">
        <ChevronLeft className="size-3.5" strokeWidth={2.25} aria-hidden />
      </span>
      <span className="text-lg font-semibold text-charcoal">{area.title}</span>
      <span className="sr-only">— wróć do panelu</span>
    </Link>
  ) : (
    <p className="mb-2 px-3 py-2 text-lg font-semibold text-charcoal">{area.title}</p>
  );
}

function AreaLinks({ id }: { id: AreaId }) {
  const area = AREAS[id];
  const state = useDashboardState();
  const profile = activeProfile(state);
  return (
    <>
      {area.filters ? <DiscoverFilters /> : null}
      <div className="flex flex-col gap-8">
        {area.groups.map((group, index) => {
          const items = group.items.filter((item) => !item.subject || profile.subjects.includes(item.subject));
          if (!items.length) return null;
          return (
            <div key={group.heading || index} className="flex flex-col gap-0.5">
              {group.heading ? <p className="mb-2 pl-3 text-sm text-[#6b6b6b] [html[data-dashboard-theme=dark]_&]:text-fog">{group.heading}</p> : null}
              {items.map((item) => (
                <SidebarItem key={item.href} item={item} />
              ))}
            </div>
          );
        })}
        {area.conversations ? <TutorConversations /> : null}
      </div>
    </>
  );
}

/** A panel link; Korepetytor AI's conversation rows (components/dashboard/ai/AiShell.tsx) share its height, type and states. */
export function SidebarItem({ item }: { item: NavItem }) {
  const realPathname = usePathname();
  const pathname = useContext(NavPath)?.path ?? realPathname;
  const [hovered, setHovered] = useState(false);
  const active = isActive(item, pathname);

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      data-active={active}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className={cn(
        "group flex h-8 items-center justify-between rounded-lg p-2 text-sm leading-none outline-none transition-[background-color,color] duration-75 focus-visible:ring-2 focus-visible:ring-black/50",
        active ? "bg-soft-blue/60 font-medium text-[#1d4ed8] hover:bg-soft-blue/90 active:bg-soft-blue [html[data-dashboard-theme=dark]_&]:text-electric-blue" : "text-graphite hover:bg-black/5 active:bg-black/10",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <NavIcon name={item.icon} hovered={hovered} className={cn("size-4 shrink-0", active && "text-electric-blue")} />
        <span className="truncate leading-5">{item.label}</span>
      </span>
    </Link>
  );
}

/* ── Usage ───────────────────────────────────────────────────────────────── */

/**
 * The plan's limits: a row per limit with a
 * hairline meter, and "Ulepsz plan" under them. Hovering the button
 * previews the next plan: each current limit is struck through and the next
 * plan's slides in beside it. On Max there is nothing to upgrade to.
 */
function SidebarUsage() {
  const state = useDashboardState();
  const [preview, setPreview] = useState(false);
  const limits = PLAN_LIMITS[state.plan];
  const upgrade = nextPlan(state.plan);
  const next = upgrade ? PLAN_LIMITS[upgrade] : null;
  const ai = sessionsLeft(state);
  // Arkusze as the bank counts them (simulation_usage, the read Symulacje shares); the local sittings where it isn't the source.
  const usage = useSimulationUsage().data;
  // Zadania dziś as the bank counts it (practice_usage), read again on each page: a task counts once it is delivered.
  const practice = usePracticeUsage().data;
  const pathname = usePathname();
  useEffect(() => {
    void refreshPracticeUsage();
  }, [pathname]);
  const rows: Array<{ key: string; label: string; icon: NavIconName; used: number; limit: number | null; next: string | null }> = [
    { key: "ai", label: "Sesje nauki dziś", icon: "brain", used: ai.used, limit: ai.limit, next: upgrade ? String(aiPlan(state, upgrade).sessionsDaily) : null },
    // Questions served today, as the server counts them (L2, 2026-11-20): a review of mistakes doesn't use them.
    { key: "questions", label: "Zadania dziś", icon: "pencil", used: todayOf(state, practice).questions, limit: limits.questionsDaily, next: next ? String(next.questionsDaily) : null },
    {
      key: "simulations",
      label: "Arkusze",
      icon: "timer",
      used: usage ? usage.used : simulationsUsed(state),
      limit: usage ? usage.limit : limits.simulations,
      next: next ? (next.simulations === null ? "∞" : String(next.simulations)) : null,
    },
  ];

  // The plan's limits only once the plan is known (the server's read, or a preview's): a fresh store's default would show
  // Free's limits for a moment, and a failed read must never show a lower plan (E5). The space is kept, so nothing moves.
  const known = !BANK_MODE || !!state.planKnown;

  return (
    <div className={cn("shrink-0 border-t border-black/[0.08] p-3", !known && "invisible")} aria-hidden={!known || undefined}>
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/dashboard/settings/billing"
          className="group inline-flex items-center gap-0.5 rounded-sm text-sm text-[#6b6b6b] outline-none transition-colors hover:text-slate [html[data-dashboard-theme=dark]_&]:text-fog focus-visible:ring-2 focus-visible:ring-black/50"
        >
          Wykorzystanie
          <ChevronRight className="size-3 text-silver transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-fog" aria-hidden />
        </Link>
      </div>
      {/* A failed renewal or a cancellation at the period's end, one line under the plan's heading (PAY, 13 Dec 2026). */}
      <BillingNotice size="sm" className="mt-2" />

      <div className="mt-4 flex flex-col gap-4">
        {rows.map((row) => (
          <div key={row.key}>
            <div className="flex items-center justify-between gap-2">
              {/* One line each: a short label that truncates before it wraps, and a value that never breaks. */}
              <span className="flex min-w-0 items-center gap-2">
                <NavIcon name={row.icon} className="size-3.5 shrink-0 text-steel" strokeWidth={2} />
                <span className="truncate whitespace-nowrap text-xs font-medium text-slate">{row.label}</span>
              </span>
              <span className="flex shrink-0 items-center whitespace-nowrap text-xs font-medium tabular-nums text-steel">
                {row.limit === null ? (
                  "bez limitu"
                ) : (
                  <>
                    {/* Shown no higher than the limit ("3 z 3"), whatever the count says. */}
                    {Math.min(row.used, row.limit)} z{" "}
                    <span className={cn("relative ml-1 transition-colors duration-150", preview && row.next ? "text-silver" : "text-steel")}>
                      {row.limit}
                      <span aria-hidden className={cn("absolute inset-x-0 top-[55%] h-px origin-left bg-silver transition-transform duration-250 ease-in-out", preview && row.next ? "scale-x-100" : "scale-x-0")} />
                    </span>
                    <span aria-hidden={!preview} className={cn("grid transition-[grid-template-columns,opacity] duration-250 ease-[cubic-bezier(0.4,0,0.2,1)]", preview && row.next ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0")}>
                      <span className="overflow-hidden">
                        <span className="ml-1 whitespace-nowrap text-electric-blue">{row.next}</span>
                      </span>
                    </span>
                  </>
                )}
              </span>
            </div>
            <div className="mt-1.5 h-0.5 w-full overflow-hidden rounded-full bg-charcoal/10" aria-hidden>
              <div
                className="size-full rounded-full bg-gradient-to-r from-transparent to-electric-blue transition-transform duration-250 ease-in-out"
                style={{ transform: `translateX(-${row.limit === null ? 100 : 100 - Math.min(100, Math.round((row.used / row.limit) * 100))}%)` }}
              />
            </div>
          </div>
        ))}
      </div>

      {upgrade ? (
        <Link
          href="/dashboard/settings/upgrade"
          onPointerEnter={() => setPreview(true)}
          onPointerLeave={() => setPreview(false)}
          onFocus={() => setPreview(true)}
          onBlur={() => setPreview(false)}
          className={cn("mt-4 flex h-8 w-full items-center justify-center rounded-lg border border-midnight-ink bg-midnight-ink text-sm font-medium text-white shadow-subtle outline-none transition-[box-shadow,background-color] duration-150 hover:bg-graphite hover:ring-4 hover:ring-black/10 focus-visible:ring-4 focus-visible:ring-black/20", INK_DARK)}
        >
          Ulepsz plan
        </Link>
      ) : null}
    </div>
  );
}
