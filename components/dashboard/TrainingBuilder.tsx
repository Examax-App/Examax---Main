"use client";

import { MINUTES_PER_TASK } from "@/lib/dashboard/tutor";
import { typesOfKinds } from "@/lib/dashboard/data/map";
import { MAX_PAPERS, readSetup } from "@/lib/dashboard/setup";
import { lacks } from "@/lib/dashboard/plans";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { whenDrawn } from "@/lib/dashboard/drawn";
import { startUnderWay } from "@/lib/dashboard/starting";
import { useShareLink, type ShareLink } from "@/components/dashboard/useShareLink";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { encode } from "uqr";
import { BookOpen, GraduationCap, Library, CalendarClock, ChartPie, Check, ChevronDown, ChevronRight, ChevronsUpDown, CircleCheck, Clock, CornerDownLeft, Link2, Download, Ellipsis, Gauge, History, Layers, Lightbulb, ListChecks, ListFilter, LoaderCircle, MessageCircle, PencilLine, RefreshCcw, ScanSearch, Search, Settings, Share2, Shuffle, Sparkles, Tag, Timer, WandSparkles, X } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Composer, MessageList, ProposalContext, stopOf } from "@/components/dashboard/ai/Thread";
import { Starter } from "@/components/dashboard/ai/Workspace";
import { Popover } from "@/components/dashboard/Floating";
import { Callout, Chip, Select } from "@/components/dashboard/kit";
import { SubjectMark, useStartPractice, useStartProposal, useStudy } from "@/components/dashboard/pieces";
import { Button, InfoTip, buttonClass } from "@/components/dashboard/ui";
import { Toggle } from "@/components/ui/Toggle";
import { Tooltip } from "@/components/ui/Tooltip";
import { BRAND_MARK_PATHS } from "@/components/ui/BrandMark";
import { pluralWord, tasks } from "@/lib/dashboard/content";
import { SUBJECT_DATA, TOPICS, roadmapTopics, subjectLevel } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_DETAIL, MODE_LABEL, TRAINING_LEVELS, trainingLevel, sessionsLeftText, diagnosticIds, diagnosticTitle, nextDiagnostic, practiceAutoTitle, encodeSharedTraining, practiceLimit, recommendations, sessionsLeft, timeAgo, type Recommendation, trainingLength } from "@/lib/dashboard/engine";
import { dailyLimitReached, practiceRefusal, todayOf } from "@/lib/dashboard/limits";
import { NO_MISTAKES, mistakesOf } from "@/lib/dashboard/mistakes";
import { useReviewMistakes } from "@/lib/dashboard/data/reviewMistakes";
import { usePracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { PlanBadge } from "@/components/dashboard/PlanBadge";
import { LimitLine, PlanLimitsTip } from "@/components/dashboard/PracticeLimit";
import type { QuestionKind } from "@/lib/dashboard/bank/types";
import { PAPER_BY_ID, paperName, type Paper } from "@/lib/dashboard/papers";
import { useData } from "@/lib/dashboard/data/useData";
import { bankExamOf, dataSource } from "@/lib/dashboard/data/source";
import { plannedNext, plannedTime, type PlannedRepeat } from "@/lib/planned";
import { TEMPLATES_MAX, createChat, planTemplate, saveTemplate, sendMessage, tutorNote, updateTemplate, useHydrated } from "@/lib/dashboard/store";
import type { AiAssist, Difficulty, Level, Planned, PlanTier, PracticeConfig, PracticeMode, SubjectId, TrainingSetup } from "@/lib/dashboard/types";
import { useMediaQuery } from "@/lib/hooks";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * Nowy trening (fullPlatform.md §13), laid out after dub's link builder
 * (screenshot: Design/platform/dashboardScreens/newTraining/addPractice.png). It opens over whatever page
 * the student is on, the page blurred behind it, and never leaves it until
 * the practice starts.
 *
 *   Header        Trening › Nowy trening, the draft status, the close.
 *   Left          Nazwa (dub's destination URL), Tematy (its tags), Poziom
 *                 trudności (its preview tabs; "Mieszany" by default), Liczba
 *                 zadań (the A/B popup's traffic split) with the time it
 *                 should take, Polecany trening in one click (its .link
 *                 offer; the diagnostic quiz instead for a student with no
 *                 answers yet), Zapisz jako własny (its conversion toggle).
 *   Right         Przedmiot (its folder), Podgląd (its QR box, holding the
 *                 summary), Tryb (its link preview: the tabs, then a QR code
 *                 that opens the same practice on a phone, then the lines).
 *   Bottom bar    five buttons, each a dialog laid out after one of dub's:
 *                   Pomoc AI     UTM Builder (addPopup1)
 *                   Zadania      Targeting (addPopup2)
 *                   Proporcje    A/B Testing, with its split (addPopup3)
 *                   Zaplanuj     Link Expiration (addPopup5)
 *                   Udostępnij   Link Password (addPopup4)
 *                 then "⋯" (addPracticeMore): Korepetytor AI, Polecane,
 *                 Quiz diagnostyczny and Ustawienia zaawansowane (dub's
 *                 Advanced Options). Buttons that do not fit a narrower bar
 *                 move into "⋯", as dub's do. "Rozpocznij trening ↵" right.
 *
 * Of the dialogs, Pomoc AI's three switches reach the session
 * (PracticeConfig.assist) and Proporcje edits the topics; the rest of their
 * settings are kept in the form and the draft for the platform to use.
 *
 * Every pane is a `BuilderModal`: an overlay that fades in with a blur, a
 * panel that scales up from 95% (dub's scale-in), Escape and the backdrop to
 * close, focus kept inside (on open it goes to a `data-autofocus` field, or
 * the panel itself). The builder is opened from anywhere through
 * `useTrainingBuilder()`; /dashboard/training/new opens it too, so old links
 * and the "N" shortcut still work. Edits to a saved practice (`template`)
 * use the same form, without drafts or the tutor.
 *
 * While a new practice is being set up it is kept as a draft in this browser
 * ("Szkic zapisany"); opening the builder again offers it back ("Szkic ▾").
 */

/* ── Opening it ──────────────────────────────────────────────────────────── */

/**
 * What the builder starts from: a subject or topic to preselect, a saved
 * practice to edit, the save toggle on — or, from the QR code's link, the
 * whole setup (topics, length, level, mode).
 */
export type BuilderPrefill = {
  subject?: string;
  topic?: string;
  template?: string;
  save?: boolean;
  topics?: string[];
  count?: number;
  difficulty?: Difficulty;
  mode?: PracticeMode;
  title?: string;
  /** From a share link (engine `decodeSharedTraining`, already checked): the split and question kinds. */
  split?: SplitOptions;
  kinds?: QuestionKind[];
  setup?: TrainingSetup;
  /** A share link that could not be read: the builder opens empty and says so. */
  invalidLink?: boolean;
};

export { OpenTrainingBuilder, TrainingBuilderProvider, useTrainingBuilder } from "@/components/dashboard/TrainingBuilderProvider";

/**
 * The builder's pane, loaded on its own (2c, 2 Dec 2026): TrainingBuilderProvider (on every dashboard page) renders it
 * through next/dynamic once the builder is first opened, so this file stays out of the shell's import graph.
 */
export function BuilderPane({ open, prefill, sessionKey, titleId, onClose }: { open: boolean; prefill: BuilderPrefill; sessionKey: number; titleId: string; onClose: () => void }) {
  // The session whose training is being started: Escape and a click outside wait with it (see `begin`).
  const [held, setHeld] = useState<number | null>(null);
  return (
    <BuilderModal open={open} onClose={() => (held === sessionKey ? undefined : onClose())} labelledBy={titleId} className="max-w-screen-lg">
      <BuilderForm key={sessionKey} prefill={prefill} titleId={titleId} onClose={onClose} onHold={(on) => setHeld(on ? sessionKey : null)} />
    </BuilderModal>
  );
}

/* ── The modal ───────────────────────────────────────────────────────────── */

/** Open builder panes, innermost last — only the top one answers Escape and Tab. */
const stack: string[] = [];

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function trapFocus(event: KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === root)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

/** Whether a key press came from somewhere typing happens. */
function typing(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return !!element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName));
}

/** A dashboard menu (components/dashboard/Floating.tsx) is open on top. */
const menuOpen = () => !!document.querySelector("[data-popover]");

/** A pane shut, open and on its way out: the veil over the page, and the panel. */
const VEIL = { shut: { opacity: 0 }, open: { opacity: 1 }, gone: { opacity: 0 } };
const PANEL = { shut: { opacity: 0, scale: 0.95 }, open: { opacity: 1, scale: 1 }, gone: { opacity: 0, scale: 0.97 } };

/**
 * dub's Modal: a pale overlay with a medium blur over everything, and a white
 * panel with 16px corners, a hairline and a large shadow, scaled in over a
 * fifth of a second. `top` is a pane opened from another one.
 */
export function BuilderModal({ open, onClose, labelledBy, className, top = false, children }: { open: boolean; onClose: () => void; labelledBy: string; className?: string; top?: boolean; children: React.ReactNode }) {
  const id = useId();
  const hydrated = useHydrated();
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    stack.push(id);
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => (panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus({ preventScroll: true }));
    const onKey = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (event.key === "Escape" && !menuOpen()) {
        event.preventDefault();
        onCloseRef.current();
      }
      if (event.key === "Tab") trapFocus(event, panel.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      stack.splice(stack.indexOf(id), 1);
      document.removeEventListener("keydown", onKey);
      previous?.focus({ preventScroll: true });
    };
  }, [open, id]);

  if (!hydrated) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div key="modal" initial="shut" animate="open" exit="gone" className={cn("fixed inset-0", top ? "z-[58]" : "z-[57]")}>
          <motion.div aria-hidden variants={VEIL} transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }} className="absolute inset-0 bg-paper-mist/50 backdrop-blur-md" />
          <div
            className="scrollbar-hide absolute inset-0 grid grid-cols-[minmax(0,1fr)] place-items-center overflow-y-auto p-4"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          >
            <motion.div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              tabIndex={-1}
              data-builder-modal=""
              variants={PANEL}
              transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={cn("relative w-full overflow-hidden rounded-largecards border border-ash bg-white shadow-xl outline-none", className)}
            >
              {children}
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/* ── Drafts ──────────────────────────────────────────────────────────────── */

/** "Pomoc AI" (the UTM rows): what the session may offer and how. */
type AiOptions = { explain: "steps" | "short" | "examples" | "off"; hints: "3" | "2" | "1" | "off"; similar: "on" | "off"; chat: "during" | "after" | "off"; memory: "on" | "off"; model: "standard" | "strong" };

/** "Zadania" (the targeting sections): which kinds of questions, which papers, which years. */
type TaskOptions = { kinds: QuestionKind[]; papers: string[]; /** Exam years picked as chips (B6, 2026-11-20); none = every year. */ years: number[] };

/** "Proporcje" (the A/B split): each topic's share, in topic order, and how they alternate. */
type SplitOptions = { shares: number[]; order: "mixed" | "sequence" };

/** "Ustawienia zaawansowane" (dub's Advanced Options). */
type Advanced = { order: "easiest" | "random" | "paper"; formulas: "shown" | "hidden"; points: "shown" | "hidden"; solved: "first" | "only" };

type Form = { subject: SubjectId; examLevel: Level | null; topicIds: string[]; difficulty: Difficulty; count: number; mode: PracticeMode; title: string; keep: boolean; ai: AiOptions; tasks: TaskOptions; split: SplitOptions; /** "Zaplanuj"; null = the training starts now. */ schedule: Planned | null; advanced: Advanced };

type Draft = Form & { profileId: string; savedAt: string; version?: number };

const TASKS_DEFAULT: TaskOptions = { kinds: [], papers: [], years: [] };
const SPLIT_DEFAULT: SplitOptions = { shares: [], order: "mixed" };
const ADVANCED_DEFAULT: Advanced = { order: "easiest", formulas: "shown", points: "shown", solved: "first" };

/** Advanced settings of a draft kept before 23 Dec 2026: its "Losowa" was the default and never shuffled, and "skip"/"allow" both read as "Nowe najpierw". */
function advancedOf(draft: { advanced?: { order?: string; formulas?: string; points?: string; solved?: string }; version?: number }): Advanced {
  const kept = draft.advanced;
  const current = draft.version === DRAFT_VERSION;
  return {
    order: kept?.order === "paper" || (current && kept?.order === "random") ? (kept.order as Advanced["order"]) : "easiest",
    formulas: kept?.formulas === "hidden" ? "hidden" : "shown",
    points: kept?.points === "hidden" ? "hidden" : "shown",
    solved: kept?.solved === "only" ? "only" : "first",
  };
}
const DRAFT_VERSION = 2;

/** The student's own settings (Ustawienia › Nauka) as the starting point for "Pomoc AI". */
function aiDefaults(settings: { explanationStyle: "short" | "steps" | "examples"; hintLevel: 1 | 2 | 3 }, assist?: AiAssist, help?: TrainingSetup["help"]): AiOptions {
  if (help) return { ...help, memory: "off", model: "standard" };
  return {
    explain: assist && !assist.explain ? "off" : settings.explanationStyle,
    hints: assist && !assist.hints ? "off" : (String(settings.hintLevel) as AiOptions["hints"]),
    similar: assist && !assist.similar ? "off" : "on",
    chat: "during",
    memory: "off",
    model: "standard",
  };
}

/** Which help the session offers at all (PracticeConfig.assist); how, and the chat, is in the setup. */
const assistOf = (ai: AiOptions): AiAssist => ({ explain: ai.explain !== "off", hints: ai.hints !== "off", similar: ai.similar === "on" });

/** Equal shares that add up to 100, the remainder on the first ones. */
function equalShares(count: number) {
  if (count < 1) return [];
  const base = Math.floor(100 / count);
  return Array.from({ length: count }, (_, index) => base + (index < 100 - base * count ? 1 : 0));
}

const DRAFT_KEY = "examax:dashboard:training-draft";
const BANNER_KEY = "examax:dashboard:diagnostic-banner";

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

function writeDraft(draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage blocked (a private window): the builder works, it just keeps no draft.
  }
}

/** The form as a "Powtórka" uses it: the settings that pick tasks at their defaults. */
const asReview = (form: Form): Form => ({
  ...form,
  examLevel: null,
  difficulty: "mixed",
  tasks: TASKS_DEFAULT,
  split: { ...SPLIT_DEFAULT, shares: equalShares(form.topicIds.length) },
  advanced: { ...form.advanced, order: ADVANCED_DEFAULT.order, solved: ADVANCED_DEFAULT.solved },
});

/** Whether two values hold the same settings. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameForm = (a: Form, b: Form) => same(a, b);

/** Whether a plan lacks a feature that needs `needs`: such a control is shown with its plan pill and disabled. */

/**
 * A form brought in from outside (a saved draft, a share link) with everything the plan lacks put back to the
 * defaults, so a Free student never starts a practice with Pro settings they cannot change.
 */
function withinPlan(form: Form, plan: PlanTier, ai: AiOptions): Form {
  const pro = !lacks(plan, "pro");
  const max = !lacks(plan, "max");
  return {
    ...form,
    ai: !pro ? ai : max ? form.ai : { ...form.ai, memory: ai.memory, model: ai.model },
    tasks: pro ? form.tasks : { ...form.tasks, papers: [], years: [] },
    split: pro ? form.split : { ...SPLIT_DEFAULT, shares: equalShares(form.topicIds.length) },
    schedule: pro ? form.schedule : null,
  };
}

/* ── Shared bits ─────────────────────────────────────────────────────────── */

/** dub's input: 38px, a #d4d4d4 hairline, darker and ringed in focus. */
export const INPUT = "block h-[38px] w-full rounded-inputs border border-smoke bg-white px-3 text-sm text-charcoal shadow-subtle outline-none transition-[border-color,box-shadow] placeholder:text-silver focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel";

/** A field's label row: the name, its help bubble, and anything on the right. */
export function Label({ htmlFor, children, info, end }: { htmlFor?: string; children: React.ReactNode; info?: React.ReactNode; end?: React.ReactNode }) {
  const Tag = htmlFor ? "label" : "h2";
  return (
    <div className="mb-2 flex min-h-5 items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Tag htmlFor={htmlFor} className="text-sm font-medium text-slate">
          {children}
        </Tag>
        {info ? <InfoTip>{info}</InfoTip> : null}
      </div>
      {end}
    </div>
  );
}

/** dub's "Manage" beside a label: grey text that underlines on hover. */
function LabelLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded text-sm text-silver underline-offset-2 outline-none transition-colors hover:text-steel hover:underline focus-visible:ring-2 focus-visible:ring-black/50">
      {children}
    </button>
  );
}

/** The fine dotted texture inside dub's QR code and preview boxes, clear in the middle. */
export function Dots() {
  return <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--color-silver)_0.75px,transparent_0.75px)] [background-size:5px_5px] opacity-60 [mask-image:radial-gradient(40%_80%,transparent_50%,black)]" />;
}

/** What a preview shows, softened for a moment whenever `of`, what it is drawn from, changes; not when it first appears. */
function Refreshed({ of, className, children }: { of: string; className?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(of);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (shown.current === of) return;
    shown.current = of;
    if (!reduce) box.current?.animate({ opacity: [0.4, 1], filter: ["blur(2px)", "blur(0)"] }, { duration: 160, easing: "ease-out" });
  }, [of, reduce]);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}

/** The square shortcut chip in a dialog's corner, with dub's "Press U to open this quickly". */
function ShortcutHint({ letter }: { letter: string }) {
  return (
    <span className="max-md:hidden">
      <Tooltip
        content={
          <span className="text-xs">
            Naciśnij <strong className="font-medium text-charcoal">{letter}</strong>, aby otworzyć
          </span>
        }
        className="block rounded-md"
      >
        <kbd className="flex size-6 cursor-default items-center justify-center rounded-md border border-ash font-inter text-xs text-midnight-ink">{letter}</kbd>
      </Tooltip>
    </span>
  );
}

/** A row of a dub menu: icon, label, and its shortcut on the right. */
function MenuAction({ icon: Icon, shortcut, active = false, onClick, children }: { icon: IconComponent; shortcut?: string; /** Set: the icon turns blue, as dub's do. */ active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm text-slate outline-none transition-colors duration-75 hover:bg-paper-mist focus-visible:bg-paper-mist active:bg-ash/70">
      <span className="flex min-w-0 items-center gap-2">
        <Icon className={cn("size-4 shrink-0", active ? "text-electric-blue" : "text-midnight-ink")} strokeWidth={1.75} aria-hidden />
        <span className="truncate">{children}</span>
      </span>
      {shortcut ? <kbd className="hidden size-6 shrink-0 items-center justify-center rounded-md border border-ash font-inter text-xs text-charcoal sm:flex">{shortcut}</kbd> : null}
    </button>
  );
}

/** A checkable row of a dub combobox. */
function OptionRow({ selected, disabled, onClick, children, end }: { selected: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm text-charcoal outline-none transition-colors duration-75 hover:bg-paper-mist focus-visible:bg-paper-mist disabled:cursor-not-allowed disabled:text-silver disabled:hover:bg-transparent"
    >
      <span className="flex min-w-0 items-center gap-2.5">{children}</span>
      {end ?? <Check className={cn("size-4 shrink-0 text-charcoal transition-opacity", selected ? "opacity-100" : "opacity-0")} strokeWidth={2} aria-hidden />}
    </button>
  );
}

/**
 * The mode and the level as the dashboard's toggle:
 * 28px options on one grey tray, the chosen one a white tile with its
 * hairline and a breath of shadow.
 */
function TabRow<T extends string>({ label, value, onChange, options, disabled }: { disabled?: boolean; label: string; value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string; icon?: IconComponent }> }) {
  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className="grid gap-0.5 rounded-lg border border-smoke bg-paper-mist p-0.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => {
        const Icon = option.icon;
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex h-7 min-w-0 items-center justify-center gap-1 rounded-md border px-1.5 text-xs font-medium outline-none transition-[background-color,border-color,box-shadow,color] duration-150 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:text-silver",
              selected ? "border-ash bg-white text-charcoal shadow-subtle" : "border-transparent text-steel enabled:hover:text-charcoal",
            )}
          >
            {Icon ? <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden /> : null}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** dub's conversion-tracking row: a label, its help bubble, and the switch on the right. */
function SwitchRow({ label, info, checked, onChange, disabled, strong = false }: { label: string; info?: React.ReactNode; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <span className={cn("select-none text-sm text-slate", strong && "font-medium", disabled && "text-silver")}>{label}</span>
        {info ? <InfoTip>{info}</InfoTip> : null}
      </div>
      <Toggle label={label} size="sm" checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}

/** Nauka, Powtórka, Test — the order the student meets them in. */
const MODES: PracticeMode[] = ["learning", "review", "test"];

const MODE_ICON: Record<PracticeMode, IconComponent> = { learning: BookOpen, review: RefreshCcw, test: Timer };
/** "Poziom egzaminu" (D2): the onboarding's level marks. */
const EXAM_LEVELS: Array<{ value: Level; label: string; icon: IconComponent }> = [
  { value: "basic", label: "Podstawowy", icon: Library },
  { value: "extended", label: "Rozszerzony", icon: GraduationCap },
];

/** The four levels of the selector (engine `TRAINING_LEVELS`); "Mieszany" is the default, as in an exam. */
const LEVELS = TRAINING_LEVELS;

const MIN_COUNT = 1;


/** "około 20 minut", "około 1 minuty". */
const aboutMinutes = (minutes: number) => `około ${minutes === 1 ? "1 minuty" : `${minutes} minut`}`;

/* ── The form ────────────────────────────────────────────────────────────── */

type DialogName = "ai" | "tasks" | "split" | "schedule" | "share" | "tutor" | "advanced";

/** The bottom bar's buttons, in dub's order (UTM, Targeting, A/B Test, Password, Expiration), with their shortcuts. */
const FEATURES: Array<{ name: Exclude<DialogName, "tutor" | "advanced">; label: string; icon: IconComponent; key: string }> = [
  { name: "ai", label: "Pomoc AI", icon: Sparkles, key: "A" },
  { name: "tasks", label: "Zadania", icon: ListFilter, key: "Z" },
  { name: "split", label: "Proporcje", icon: ChartPie, key: "O" },
  { name: "schedule", label: "Zaplanuj", icon: CalendarClock, key: "T" },
  { name: "share", label: "Udostępnij", icon: Share2, key: "U" },
];

function BuilderForm({ prefill, titleId, onClose, onHold }: { prefill: BuilderPrefill; titleId: string; onClose: () => void; /** A start is under way (true), or was refused (false). */ onHold: (on: boolean) => void }) {
  const id = useId();
  const router = useDashboardRouter();
  const { notify, notifyLimit } = useDashboard();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const offline = useOffline();
  const limit = practiceLimit(state);
  const template = prefill.template ? state.templates.find((candidate) => candidate.id === prefill.template) : undefined;

  const [initial] = useState<Form>(() => {
    // A saved training or a share link brings its settings (lib/dashboard/setup.ts).
    const setup = template?.setup ?? prefill.setup;
    const ai = aiDefaults(state.settings, template?.assist, setup?.help);
    const kinds = template?.kinds ?? prefill.kinds ?? [];
    const split = setup?.split ?? prefill.split;
    const subject = (template?.subject ?? (profile.subjects.includes(prefill.subject as SubjectId) ? prefill.subject : profile.subjects[0]) ?? "math") as SubjectId;
    const linked = (prefill.topics ?? (prefill.topic ? [prefill.topic] : [])).filter((topicId) => TOPICS[topicId]?.subject === subject);
    const topicIds = template?.topicIds ?? linked;
    const form: Form = {
      subject,
      // "Poziom egzaminu" (D2): null follows the subject's own level; a saved practice keeps the one it was built at.
      examLevel: template?.level ?? null,
      topicIds,
      // An explicit level (a saved practice, a link) wins; otherwise the student's default from Ustawienia › Domyślny trening, as the count reads its length.
      difficulty: trainingLevel(template?.difficulty) ?? (prefill.difficulty && LEVELS.includes(trainingLevel(prefill.difficulty)!) ? trainingLevel(prefill.difficulty)! : LEVELS.includes(state.settings.difficulty) ? state.settings.difficulty : "mixed"),
      count: Math.max(MIN_COUNT, Math.min(template?.count ?? prefill.count ?? trainingLength(state), limit)),
      mode: template?.mode ?? (prefill.mode && MODES.includes(prefill.mode) ? prefill.mode : "learning"),
      title: template?.title ?? prefill.title ?? "",
      keep: !!prefill.save || !!template,
      ai,
      tasks: { kinds, papers: setup?.papers ?? [], years: setup?.years ?? [] },
      split: split && split.shares.length === topicIds.length ? split : { ...SPLIT_DEFAULT, shares: equalShares(topicIds.length) },
      schedule: null,
      advanced: { order: setup?.order ?? "easiest", formulas: setup?.formulas ?? "shown", points: setup?.points ?? "shown", solved: setup?.onlyNew ? "only" : "first" },
    };
    // A share link's split is Pro: on Free the practice opens with equal shares.
    // A saved training's own time stays as it is on any plan: planned on Pro, it can still be started or taken off.
    return { ...withinPlan(form, state.plan, setup?.help ? aiDefaults(state.settings, template?.assist) : ai), schedule: template?.planned ?? null };
  });
  const [chosen, setForm] = useState<Form>(initial);
  // "Powtórka" holds the student's own mistakes, so what picks tasks stands at its default there, and is back with another mode.
  const review = chosen.mode === "review";
  const form = useMemo(() => (review ? asReview(chosen) : chosen), [review, chosen]);
  const dirty = !sameForm(chosen, initial);

  // Drafts: only for a new practice; one per browser, offered back while the form is untouched.
  const drafts = !template;
  const [stored, setStored] = useState<Draft | null>(() => {
    const draft = drafts ? readDraft() : null;
    return draft && draft.profileId === profile.id ? draft : null;
  });
  const [saving, setSaving] = useState<"idle" | "pending" | "saved">("idle");
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  // The start under way, and from which button. The ref answers a second click in the same frame.
  const [starting, setStarting] = useState<"form" | "quiz" | "tutor" | null>(null);
  const startingRef = useRef(false);

  const update = (patch: Partial<Form>) => {
    if (startingRef.current) return;
    const next = { ...chosen, ...patch };
    // A new set of topics starts the split again from equal shares.
    if (patch.topicIds && !patch.split) next.split = { ...next.split, shares: equalShares(patch.topicIds.length) };
    setForm(next);
    if (!drafts) return;
    window.clearTimeout(saveTimer.current);
    if (sameForm(next, initial)) {
      setSaving("idle");
      return;
    }
    setSaving("pending");
    saveTimer.current = window.setTimeout(() => {
      const draft = { ...next, version: DRAFT_VERSION, profileId: profile.id, savedAt: new Date().toISOString() };
      writeDraft(draft);
      setStored(draft);
      setSaving("saved");
    }, 600);
  };

  const restore = (draft: Draft) => {
    const subject = profile.subjects.includes(draft.subject) ? draft.subject : initial.subject;
    const topicIds = subject === draft.subject ? draft.topicIds : [];
    // Drafts from before a field existed take its default; what the plan lacks goes back to its default too.
    setForm(withinPlan({
      ...initial,
      subject,
      examLevel: subject === draft.subject ? (draft.examLevel ?? null) : null,
      topicIds,
      difficulty: trainingLevel(draft.difficulty) ?? "mixed",
      count: Math.min(draft.count, limit),
      mode: draft.mode,
      title: draft.title,
      keep: draft.keep,
      ai: draft.ai ?? initial.ai,
      // A draft saved before the year chips held the years as free text: read as no years picked.
      tasks: draft.tasks ? { ...draft.tasks, years: Array.isArray(draft.tasks.years) ? draft.tasks.years : [] } : TASKS_DEFAULT,
      split: draft.split?.shares.length === topicIds.length ? draft.split : { ...SPLIT_DEFAULT, shares: equalShares(topicIds.length) },
      // A draft from before 23 Dec 2026 held the time in words; one whose time has passed is read as not planned.
      schedule: draft.schedule?.at && canPlan(draft.schedule.at) ? { at: draft.schedule.at, repeat: draft.schedule.repeat ?? null } : null,
      advanced: advancedOf(draft),
    }, state.plan, aiDefaults(state.settings)));
    setSaving("saved");
  };

  const discardDraft = () => {
    writeDraft(null);
    setStored(null);
  };

  /* Derived */
  // "Poziom egzaminu" (D2, Matura only): the subject's own level unless the student picked the other one here. The builder
  // reads the profile as if this subject were sat at that level; the profile itself changes only in Settings.
  const matura = profile.exam === "matura";
  const examLevel: Level = form.examLevel ?? subjectLevel(profile, form.subject);
  const scope = useMemo(() => (matura ? { ...profile, level: examLevel, extendedSubject: examLevel === "extended" ? form.subject : null } : profile), [matura, profile, examLevel, form.subject]);
  const topics = useMemo(() => roadmapTopics(scope, state.topicPrefs[profile.id] ?? {}, form.subject).filter((topic) => !topic.exams.every((tag) => tag === "mu")), [scope, profile.id, state.topicPrefs, form.subject]);
  // What the bank holds for this exam (B4a): a topic with no task is "Brak zadań", and the length caps at what a practice
  // on the chosen topics can draw from. Both are kept for the visit; until they arrive nothing is greyed or capped.
  const bankExam = bankExamOf(scope, form.subject);
  // Both at the chosen difficulty (20261125160000): "Brak zadań" and "Dostępne" say what the practice can actually hold.
  const topicCounts = useData(() => dataSource.getTopicCounts({ subject: form.subject, ...bankExam, difficulty: form.difficulty }), [form.subject, bankExam.exam, bankExam.level, form.difficulty], "topic-counts");
  const covered = useMemo(() => {
    if (!topicCounts.data) return new Set(topics.map((topic) => topic.id));
    const published = new Map(topicCounts.data.map((row) => [row.key, row.published]));
    return new Set(topics.filter((topic) => (published.get(topic.id) ?? 0) > 0).map((topic) => topic.id));
  }, [topicCounts.data, topics]);
  // Zadania and "Tylko nowe" narrow both counts, as they narrow the pick (20261223200000_builder_filters).
  const picks = { ...(form.tasks.papers.length ? { papers: form.tasks.papers } : {}), ...(form.tasks.years.length ? { years: form.tasks.years } : {}), ...(form.advanced.solved === "only" ? { onlyNew: true as const } : {}) };
  const picksKey = JSON.stringify(picks);
  const taskTotal = useData(() => dataSource.getTaskTotal({ subject: form.subject, ...bankExam, topicKeys: form.topicIds, difficulty: form.difficulty, ...picks, ...(form.tasks.kinds.length ? { types: typesOfKinds(form.tasks.kinds) } : {}) }), [form.subject, bankExam.exam, bankExam.level, form.topicIds.join(","), form.difficulty, picksKey, form.tasks.kinds.join(",")], "task-total");
  const [dialog, setDialog] = useState<DialogName | null>(null);
  // Every opening starts the dialog from the form's current values.
  const [dialogKey, setDialogKey] = useState(0);
  // The "Zadania" chips: the same count per kind (topic_task_kinds), read while that dialog is open.
  const kindsWanted = dialog === "tasks";
  const kindCounts = useData(() => (kindsWanted ? dataSource.getTaskKinds({ subject: form.subject, ...bankExam, topicKeys: form.topicIds, difficulty: form.difficulty, ...picks }) : Promise.resolve(null)), [kindsWanted, form.subject, bankExam.exam, bankExam.level, form.topicIds.join(","), form.difficulty, picksKey], "task-kinds");
  const verified = useReviewMistakes(review ? form.subject : null).data;
  const available = review ? (verified === undefined ? undefined : mistakesOf(state, verified, form)?.length) : taskTotal.data;
  // The slider runs from 1 to what this level holds. One task: it sits at 1. None: it sits at 0 and nothing starts.
  // form.count keeps the student's pick, so a fuller level lets the count move up again.
  const empty = available === 0;
  const maxCount = available === undefined ? limit : Math.min(limit, available);
  const minCount = Math.min(MIN_COUNT, maxCount);
  const count = Math.max(minCount, Math.min(form.count, maxCount));
  // A shared training can hold a topic of the other exam, which this student's list doesn't have: its name all the same, never its key.
  const names = useMemo(() => new Map([...form.topicIds.map((id) => [id, TOPICS[id]?.name ?? "Temat"] as const), ...topics.map((topic) => [topic.id, topic.name] as const)]), [topics, form.topicIds]);
  const autoTitle = practiceAutoTitle(form.subject, form.topicIds, (topicId) => names.get(topicId));
  const test = form.mode === "test";
  const assist = assistOf(form.ai);
  // The builder's other settings, only those that differ from the default (lib/dashboard/setup.ts).
  const splitSet = form.split.shares.length > 1 && (form.split.order !== "mixed" || form.split.shares.some((share, index) => share !== equalShares(form.split.shares.length)[index]));
  const { memory: _memory, model: _model, ...help } = form.ai;
  void [_memory, _model];
  const { memory: _ownMemory, model: _ownModel, ...ownHelp } = aiDefaults(state.settings);
  void [_ownMemory, _ownModel];
  const setup = readSetup(
    { papers: form.tasks.papers, years: form.tasks.years, split: splitSet ? form.split : undefined, order: form.advanced.order, onlyNew: form.advanced.solved === "only", formulas: form.advanced.formulas, points: form.advanced.points, help: same(help, ownHelp) ? undefined : help },
    form.topicIds.length,
  );
  const config: PracticeConfig = { title: form.title.trim() || autoTitle, subject: form.subject, topicIds: form.topicIds, difficulty: form.difficulty, mode: form.mode, count: Math.max(MIN_COUNT, count), assist, ...(matura ? { level: examLevel } : {}), ...(form.tasks.kinds.length ? { kinds: form.tasks.kinds } : {}), setup };
  // Saved or planned, a "Powtórka" takes that day's mistakes: the count kept is the one chosen, not today's.
  const kept: PracticeConfig = review ? { ...config, count: Math.min(form.count, limit) } : config;
  // The same time a task as the tutor and the scheduled trainings count: the tasks themselves are the bank's to pick.
  const minutes = Math.round(count * MINUTES_PER_TASK);
  const aiOn = !test && (assist.explain || assist.hints || assist.similar);
  // The subject's papers from the data source (the bank's while it is on; never the sample papers then).
  const paperExam = profile.exam === "exploring" ? undefined : profile.exam;
  const paperLevel = subjectLevel(scope, form.subject);
  const paperRows = useData(() => dataSource.getPapers({ exam: paperExam, subject: form.subject, level: paperLevel }), [paperExam, form.subject, paperLevel], "papers");
  const papers = useMemo(() => (paperRows.data ?? []).map((row) => PAPER_BY_ID[row.slug]).filter((paper): paper is Paper => !!paper), [paperRows.data]);

  // Polecany trening: what the engine would pick from the student's mistakes, roadmap and results, in that order.
  const recommended = useMemo(() => {
    if (!log.length) return null;
    const order: Recommendation["source"][] = ["mistakes", "roadmap", "analytics"];
    return (
      recommendations(state, profile, stats, log)
        .filter((item) => item.source !== "diagnostic" && profile.subjects.includes(item.config.subject))
        .sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source))[0] ?? null
    );
  }, [state, profile, stats, log]);

  /* Dialogs, menus and banners */
  // A feature the plan lacks still opens, with its plan pill and every control in it disabled.
  const openDialog = (name: DialogName) => {
    setDialogKey((key) => key + 1);
    setDialog(name);
  };
  const closeDialog = () => setDialog(null);
  const [more, setMore] = useState(false);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [recommendationUsed, setRecommendationUsed] = useState(false);
  const [diagnosticShown, setDiagnosticShown] = useState(() => {
    try {
      return localStorage.getItem(BANNER_KEY) !== "hidden";
    } catch {
      return true;
    }
  });
  const isPhone = useMediaQuery("(max-width: 639px)");
  const isWide = useMediaQuery("(min-width: 1024px)");
  const nameRef = useRef<HTMLInputElement>(null);

  // Today's practice limits (lib/dashboard/limits.ts): used up, the limit line takes the start button's place.
  // Counted by the bank where it is the source (practice_usage, read again when the builder opens).
  const today = todayOf(state, usePracticeUsage({ fresh: true }).data);
  const dailyRefusal = template || review ? null : dailyLimitReached(state, undefined, today);
  // "Zaplanuj" is set on a new training: the button plans it instead of starting it.
  const planning = !template && !!form.schedule;
  // A planned training is a saved one, and the server keeps TEMPLATES_MAX of them.
  const full = !template && state.templates.length >= TEMPLATES_MAX;
  /**
   * Starts a training once: the form stays as it is, its button loading, until the training's first question is on the
   * screen behind it, and only then goes. Refused or failed (already said), it is a form again with everything in it.
   * It can't be closed meanwhile: a training that started counts, so the student always lands in it.
   */
  const begin = async (from: "form" | "quiz" | "tutor", run: () => Promise<string | null>, onStarted?: () => void) => {
    if (startingRef.current || startUnderWay()) return;
    const focused = document.activeElement as HTMLElement | null;
    startingRef.current = true;
    setStarting(from);
    onHold(true);
    setMore(false);
    setTopicsOpen(false);
    const practiceId = await run().catch(() => {
      notify("Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
      return null;
    });
    if (practiceId) {
      window.clearTimeout(saveTimer.current);
      onStarted?.();
      await whenDrawn(practiceId);
      onClose();
      return;
    }
    startingRef.current = false;
    setStarting(null);
    onHold(false);
    // Back where the student was, once the form takes focus again.
    requestAnimationFrame(() => focused?.focus({ preventScroll: true }));
  };

  const submit = (event?: React.FormEvent) => {
    event?.preventDefault();
    // No task at this level: nothing to start or save (the button is disabled; this covers Enter and ⌘↵).
    if ((empty && !(review && template)) || startingRef.current) return;
    // More questions than today has left: said once, and the builder stays open to lower the count.
    // Planned, not started: nothing counts today, so today's limits don't matter.
    if (planning && form.schedule) {
      if (!canPlan(form.schedule.at)) return openDialog("schedule");
      window.clearTimeout(saveTimer.current);
      if (full) return notify(`Masz już ${TEMPLATES_MAX} zapisanych treningów. Usuń jeden, aby zaplanować nowy.`, "error");
      saveTemplate(kept, form.schedule);
      writeDraft(null);
      notify(`Zaplanowano: ${plannedLabel(form.schedule)}.`);
      onClose();
      return;
    }
    const refusal = template ? null : practiceRefusal(state, { count: config.count, mistakeReview: review }, undefined, today);
    if (refusal) {
      if (!dailyRefusal) notifyLimit(refusal);
      return;
    }
    if (template) {
      // What the form no longer holds is cleared, not left as it was.
      updateTemplate(template.id, { kinds: undefined, level: undefined, ...kept });
      if (!same(form.schedule, initial.schedule)) planTemplate(template.id, form.schedule);
      notify("Zapisano zmiany w treningu.");
      onClose();
      return;
    }
    void begin("form", () => start(config, "custom"), () => {
      if (form.keep) saveTemplate(kept);
      writeDraft(null);
    });
  };

  const startDiagnostic = () => {
    const diagnostic = diagnosticIds(profile, state, Math.min(12, limit));
    void begin("quiz", () => start({ title: diagnosticTitle(diagnostic.subject), subject: diagnostic.subject, topicIds: [], difficulty: "medium", mode: "test", count: Math.min(12, limit) }, "diagnostic", "Przekrój materiału na start."));
  };

  const openRecommended = () => {
    onClose();
    router.push("/dashboard/training/recommended");
  };

  const applyRecommended = () => {
    if (!recommended) return;
    const { config: picked } = recommended;
    update({ subject: picked.subject, topicIds: picked.topicIds, difficulty: picked.difficulty, count: Math.max(MIN_COUNT, Math.min(picked.count, limit)), mode: picked.mode, title: picked.title });
    setRecommendationUsed(true);
  };

  // A training the tutor proposed in its chat, accepted: it starts with the bank's fallbacks (pieces `useStartProposal`).
  // With no task for it at all, everything stays open and the tutor says so in the thread.
  const startProposal = useStartProposal();
  const startFromTutor = (picked: PracticeConfig, chatId: string) =>
    begin("tutor", async () => {
      const built = await startProposal({ ...picked, count: Math.max(MIN_COUNT, Math.min(picked.count, limit)), assist, ...(setup?.help ? { setup: { help: setup.help } } : {}) }, "custom");
      if (built.outcome === "started") return built.id;
      if (built.outcome === "no_tasks") tutorNote(chatId, "Nie mam jeszcze zadań dla tych ustawień. Spróbuj innego tematu.");
      else if (built.outcome === "no_mistakes") tutorNote(chatId, NO_MISTAKES);
      else if (built.outcome === "error") notify("Nie udało się wczytać zadań. Spróbuj ponownie.", "error");
      return null;
    }, () => writeDraft(null));

  // dub's shortcuts: single letters while nothing is being typed and no other pane or menu is open, ⌘↵ to submit.
  const keys = useRef({ submit, startDiagnostic, openRecommended, openDialog, template });
  useEffect(() => {
    keys.current = { submit, startDiagnostic, openRecommended, openDialog, template };
  });
  useEffect(() => {
    const letters: Record<string, DialogName> = { a: "ai", z: "tasks", o: "split", t: "schedule", u: "share", k: "tutor", v: "advanced" };
    const onKey = (event: KeyboardEvent) => {
      if (startingRef.current) return;
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        if (document.querySelectorAll("[data-builder-modal]").length !== 1) return;
        event.preventDefault();
        keys.current.submit();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || menuOpen() || document.querySelectorAll("[data-builder-modal]").length !== 1) return;
      // A browser's autofill sends a keydown with no key.
      const key = event.key?.toLowerCase();
      if (!key) return;
      const name = letters[key];
      const action = name && !(name === "tutor" && keys.current.template) ? () => keys.current.openDialog(name) : key === "r" ? keys.current.openRecommended : key === "d" ? keys.current.startDiagnostic : null;
      if (!action) return;
      event.preventDefault();
      setMore(false);
      action();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const ai = sessionsLeft(state);
  const banner = template ? null : nextDiagnostic(state, profile) ? (diagnosticShown ? "diagnostic" : null) : recommended && !recommendationUsed ? "recommended" : null;

  // A button shows what is set, as dub's do ("Nov 2, 8:09 PM"), and its icon turns blue.
  const set: Record<(typeof FEATURES)[number]["name"], boolean> = {
    ai: !!setup?.help,
    tasks: !!(form.tasks.kinds.length || form.tasks.papers.length || form.tasks.years.length),
    split: splitSet,
    schedule: !!form.schedule,
    // Sharing is a link to the current settings: nothing to set, so never blue.
    share: false,
  };
  const featureLabel = (name: (typeof FEATURES)[number]["name"], label: string) => (name === "schedule" && form.schedule ? plannedLabel(form.schedule) : label);
  // The share link, and what the QR code holds: a short address (/t/<code>) for this training's settings only, which opens for anyone. It follows the form until someone uses it.
  const share = useShareLink(encodeSharedTraining({
    subject: form.subject,
    topicIds: form.topicIds,
    difficulty: form.difficulty,
    mode: form.mode,
    count,
    ...(profile.exam === "exploring" ? {} : { exam: profile.exam, level: subjectLevel(scope, form.subject) }),
    ...(set.split ? { split: form.split } : {}),
    ...(form.tasks.kinds.length ? { kinds: form.tasks.kinds } : {}),
    // The split has its own field in the link.
    ...(setup ? { setup: { ...setup, split: undefined } } : {}),
  }));
  // Which buttons fit the bar: all five from 1024px, three on a tablet, one on a phone; the rest move into "⋯", as dub's do.
  const visible = FEATURES.filter((_, index) => (isWide ? true : isPhone ? index < 1 : index < 3));
  const folded = FEATURES.filter((feature) => !visible.includes(feature));

  // The quiz started from "⋯" or the D key has no button of its own on screen: the form's one shows it.
  const loading = starting === "form" || (starting === "quiz" && banner !== "diagnostic");

  return (
    <form onSubmit={submit}>
      <span role="status" className="sr-only">
        {starting ? "Wczytywanie" : null}
      </span>
      {/* Header. While a training starts, everything but its button is inert. */}
      <div inert={!!starting} className="flex flex-col items-start gap-2 px-6 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 max-w-full items-center gap-1 max-sm:h-9">
          <Link href="/dashboard/training" onClick={onClose} className="flex min-w-0 items-center gap-2 rounded-md py-1 pl-1 pr-2 max-sm:hidden text-sm font-semibold text-charcoal outline-none transition-colors hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50">
            Trening
          </Link>
          <ChevronRight className="hidden size-4 shrink-0 text-fog md:block" aria-hidden />
          <div className="flex min-w-0 items-center gap-2 px-1">
            <SubjectMark subject={form.subject} size="xs" />
            <h2 id={titleId} className="max-w-sm truncate text-sm font-medium text-charcoal">
              {template ? "Edytuj trening" : "Nowy trening"}
            </h2>
          </div>
        </div>
        <div className="flex items-center gap-4 max-md:absolute max-md:right-4 max-md:top-3 max-sm:gap-1">
          {drafts ? <DraftStatus saving={dirty ? saving : "idle"} draft={!dirty ? stored : null} onRestore={restore} onDiscard={discardDraft} /> : null}
          <button type="button" onClick={onClose} aria-label="Zamknij" className={CLOSE}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      {/* Body */}
      <div
        inert={!!starting}
        style={{ "--room": "calc(100dvh - 200px)" } as React.CSSProperties}
        // One scrolling column on a phone; from 768px two, each scrolling by itself.
        className="grid gap-y-6 max-md:max-h-(--room) max-md:min-h-[min(566px,var(--room))] max-md:overflow-auto md:grid-cols-[2fr_1fr] md:*:max-h-(--room) md:*:min-h-[min(566px,var(--room))]"
      >
        <div className="scrollbar-hide md:overflow-auto">
          <div className="grid grid-cols-1 content-start gap-6 px-6 py-4">
            {prefill.invalidLink ? (
              <div role="alert">
                <Callout variant="error" size={1}>
                  Ten link jest nieprawidłowy.
                </Callout>
              </div>
            ) : null}
            <div>
              <Label htmlFor={`${id}-title`}>Nazwa</Label>
              <input ref={nameRef} id={`${id}-title`} value={form.title} onChange={(event) => update({ title: event.target.value })} placeholder={autoTitle} autoComplete="off" spellCheck={false} maxLength={80} className={INPUT} />
            </div>

            <div>
              <Label info="Bez wyboru trening miesza wszystkie tematy przedmiotu." end={form.topicIds.length ? <LabelLink onClick={() => update({ topicIds: [] })}>Wyczyść</LabelLink> : <LabelLink onClick={() => setTopicsOpen(true)}>Wybierz tematy</LabelLink>}>
                Tematy
              </Label>
              <TopicSelect key={form.subject} open={topicsOpen} onOpenChange={setTopicsOpen} topics={topics} covered={covered} names={names} value={form.topicIds} onChange={(topicIds) => update({ topicIds })} />
            </div>

            <div>
              <Label info="Mieszany jest polecany: na egzaminie zadania mają różny poziom.">Poziom trudności</Label>
              <TabRow<Difficulty> label="Poziom trudności" disabled={review} value={form.difficulty} onChange={(difficulty) => update({ difficulty })} options={LEVELS.map((level) => ({ value: level, label: DIFFICULTY_LABEL[level] }))} />
            </div>

            <div>
              <Label info={<PlanLimitsTip />}>Liczba zadań</Label>
              <CountSlider value={count} min={minCount} max={maxCount} onChange={(next) => update({ count: next })} />
              <p className="mt-1 text-xs text-fog">
                {empty ? (
                  review ? NO_MISTAKES : "Brak zadań na tym poziomie."
                ) : (
                  <>
                    {available === 1 && !review ? "Na tym poziomie jest tylko 1 zadanie. · " : available !== undefined && available < limit ? `Dostępne: ${available} · ` : ""}
                    {aboutMinutes(minutes)}
                  </>
                )}
              </p>
            </div>

            {banner === "recommended" ? (
              <OfferBanner icon={Lightbulb} action="Użyj" onAction={applyRecommended} onHide={() => setRecommendationUsed(true)}>
                <span className="font-semibold">Polecany trening</span> z Twojej roadmapy i ostatnich wyników.
              </OfferBanner>
            ) : banner === "diagnostic" ? (
              <OfferBanner
                icon={ScanSearch}
                action="Rozpocznij quiz"
                busy={starting === "quiz"}
                onAction={startDiagnostic}
                onHide={() => {
                  setDiagnosticShown(false);
                  try {
                    localStorage.setItem(BANNER_KEY, "hidden");
                  } catch {
                    // Without storage it simply comes back next time.
                  }
                }}
              >
                Nie wiesz, od czego zacząć? Zrób <span className="font-semibold">quiz diagnostyczny</span>.
              </OfferBanner>
            ) : null}

            {/* A planned training is always saved. */}
            {template || planning ? null : <SwitchRow strong label="Zapisz jako własny" info="Wrócisz do niego w Trening › Zapisane." checked={form.keep} onChange={(keep) => update({ keep })} />}

            {/* dub's options list: what the bottom bar's dialogs have set, each with its ✕ back to the default. */}
            <div className="flex grow flex-col justify-end">
              <OptionsList
                items={[
                  { key: "ai", on: set.ai, icon: Sparkles, label: "Pomoc AI", reset: () => update({ ai: initial.ai }) },
                  { key: "tasks", on: set.tasks, icon: ListFilter, label: form.tasks.kinds.length ? `Zadania: ${form.tasks.kinds.length} ${pluralWord(form.tasks.kinds.length, "typ", "typy", "typów")}` : "Zadania", reset: () => update({ tasks: TASKS_DEFAULT }) },
                  { key: "split", on: set.split, icon: ChartPie, label: "Proporcje", reset: () => update({ split: { ...SPLIT_DEFAULT, shares: equalShares(form.topicIds.length) } }) },
                  { key: "schedule", on: set.schedule, icon: CalendarClock, label: form.schedule ? plannedLabel(form.schedule) : "", reset: () => update({ schedule: null }) },
                  { key: "advanced", on: !same(form.advanced, ADVANCED_DEFAULT), icon: Settings, label: "Ustawienia zaawansowane", reset: () => update({ advanced: ADVANCED_DEFAULT }) },
                ]}
              />
            </div>
          </div>
        </div>

        <div className="scrollbar-hide max-md:px-6 md:overflow-auto md:pr-4">
          {/* The settings on the right lie on a grey card that fades out towards its foot. */}
          <div className="relative isolate before:absolute before:inset-0 before:-z-10 before:rounded-xl before:border before:border-ash before:bg-canvas-muted before:mask-b-from-0%">
            <div className="grid grid-cols-1 gap-6 px-4 py-3">
              <div>
                <Label>Przedmiot</Label>
                <SubjectSelect
                  subjects={profile.subjects}
                  value={form.subject}
                  onChange={(subject) => {
                    // A new subject starts the builder again from that subject's defaults — title, topics, the level, length
                    // and mode, task filters, proportions and the advanced options (also after "Użyj" on the recommendation);
                    // the AI help, the schedule and "keep" are the student's own and stay.
                    if (subject !== form.subject) update({ subject, examLevel: null, topicIds: [], title: "", difficulty: LEVELS.includes(state.settings.difficulty) ? state.settings.difficulty : "mixed", count: Math.max(MIN_COUNT, Math.min(state.settings.length, limit)), mode: "learning", tasks: TASKS_DEFAULT, split: { ...SPLIT_DEFAULT, shares: equalShares(0) }, advanced: ADVANCED_DEFAULT });
                  }}
                />
              </div>

              {matura ? (
                <div>
                  <Label>Poziom egzaminu</Label>
                  <TabRow<Level> label="Poziom egzaminu" disabled={review} value={examLevel} onChange={(level) => update({ examLevel: level, topicIds: [] })} options={EXAM_LEVELS} />
                </div>
              ) : null}

              <div>
                <Label>Podgląd</Label>
                <div className="relative z-0 overflow-hidden rounded-md border border-smoke bg-white">
                  <button type="button" onClick={() => nameRef.current?.focus()} aria-label="Zmień nazwę" className={cn(SQUARE, "absolute right-2 top-2 z-10 w-8")}>
                    <PencilLine className="size-4" strokeWidth={1.75} aria-hidden />
                  </button>
                  <Dots />
                  <Refreshed of={`${config.title}|${count}|${form.difficulty}|${minutes}|${aiOn}`} className="relative p-3">
                    <div className="flex min-h-8 items-center gap-2 pr-10">
                      <SubjectMark subject={form.subject} size="xs" />
                      <p className="min-w-0 truncate text-sm font-medium text-charcoal">{config.title}</p>
                    </div>
                    {/* The facts as the library cards' value rows: an icon and a line each. */}
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {[
                        { icon: ListChecks, value: tasks(count) },
                        ...(matura && !review ? [{ icon: EXAM_LEVELS.find((option) => option.value === examLevel)!.icon, value: examLevel === "extended" ? "Matura rozszerzona" : "Matura podstawowa" }] : []),
                        ...(review ? [] : [{ icon: Gauge, value: `${DIFFICULTY_LABEL[form.difficulty]} poziom` }]),
                        { icon: Clock, value: aboutMinutes(minutes) },
                        { icon: Sparkles, value: aiOn ? "Korepetytor AI aktywny" : "Bez pomocy AI" },
                      ].map(({ icon: Icon, value }) => (
                        <li key={value} className="flex min-w-0 items-center gap-1.5 text-xs text-slate">
                          <Icon className="size-3.5 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                          <span className="truncate">{value}</span>
                        </li>
                      ))}
                    </ul>
                  </Refreshed>
                </div>
              </div>

              <div>
                <Label>Tryb</Label>
                <TabRow<PracticeMode> label="Tryb" value={form.mode} onChange={(mode) => update({ mode })} options={MODES.map((mode) => ({ value: mode, label: MODE_LABEL[mode], icon: MODE_ICON[mode] }))} />
                <PracticeQr share={share} config={config} />
                <p className="mt-4 text-xs font-medium text-slate">{MODE_LABEL[form.mode]}</p>
                <p className="mt-1.5 text-pretty text-xs text-slate/80">{MODE_DETAIL[form.mode]}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar. At a daily limit the limit line takes its own row above the pills, right-aligned where Start
          sits (brief L, the director's call 12 Dec 2026): one line on desktop whatever the pills say; the bar grows. */}
      <div className="flex flex-col gap-3 border-t border-paper-mist bg-canvas-muted p-4">
        {dailyRefusal && !planning ? <LimitLine refusal={dailyRefusal} className="text-right" onReview={onClose} /> : null}
        <div className="flex items-center justify-between gap-2">
        <div inert={!!starting} className="flex min-w-0 items-center gap-2">
          {visible.map(({ name, label, icon: Icon }) => (
            <button key={name} type="button" onClick={() => openDialog(name)} aria-label={featureLabel(name, label)} className={FEATURE}>
              <Icon className={cn("size-4", set[name] && "text-electric-blue")} strokeWidth={1.75} aria-hidden />
              {/* The narrowest phones have no room for the word beside "Rozpocznij trening". */}
              <span className="max-w-36 truncate max-[359px]:hidden">{featureLabel(name, label)}</span>
            </button>
          ))}
          <Popover
            open={more}
            onOpenChange={setMore}
            side="top"
            label="Więcej opcji"
            className="grid p-1 max-sm:w-[calc(100vw-2rem)] sm:min-w-80"
            trigger={(props) => (
              <button type="button" {...props} aria-label="Więcej opcji" className={cn(SQUARE, "w-8")}>
                <Ellipsis className="size-4" strokeWidth={1.75} aria-hidden />
              </button>
            )}
          >
            <div role="menu" aria-label="Więcej opcji" className="grid">
              {folded.map(({ name, label, icon, key }) => (
                <MenuAction
                  key={name}
                  icon={icon}
                  shortcut={key}
                  active={set[name]}
                  onClick={() => {
                    setMore(false);
                    openDialog(name);
                  }}
                >
                  {label}
                </MenuAction>
              ))}
              {template ? null : (
                <MenuAction
                  icon={WandSparkles}
                  shortcut="K"
                  onClick={() => {
                    setMore(false);
                    openDialog("tutor");
                  }}
                >
                  Ułóż z Korepetytorem AI
                </MenuAction>
              )}
              <MenuAction icon={Lightbulb} shortcut="R" onClick={openRecommended}>
                Polecane treningi
              </MenuAction>
              <MenuAction icon={ScanSearch} shortcut="D" onClick={startDiagnostic}>
                Quiz diagnostyczny
              </MenuAction>
              <MenuAction
                icon={Settings}
                shortcut="V"
                active={!same(form.advanced, ADVANCED_DEFAULT)}
                onClick={() => {
                  setMore(false);
                  openDialog("advanced");
                }}
              >
                Ustawienia zaawansowane
              </MenuAction>
            </div>
          </Popover>
        </div>
        {planning ? (
          <Button type="submit" size="submit" disabled={empty}>
            Zaplanuj trening
            <span className="rounded border border-current/20 p-1">
              <CornerDownLeft className="size-3.5" aria-hidden />
            </span>
          </Button>
        ) : dailyRefusal ? null : template ? (
          <Button type="submit" size="submit" disabled={empty && !review}>
            Zapisz zmiany
            <span className="rounded border border-current/20 p-1">
              <CornerDownLeft className="size-3.5" aria-hidden />
            </span>
          </Button>
        ) : (
          // Starting asks the server (E8): offline it waits, with "Wymaga połączenia".
          <NeedsConnection>
            <Button type="submit" size="submit" disabled={empty || offline || !!starting} aria-busy={loading}>
              Rozpocznij trening
              {/* The loader takes the key's own 24px, so the button keeps its width. */}
              <span className={loading ? "p-[5px]" : "rounded border border-current/20 p-1 max-[389px]:hidden"}>
                {loading ? <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <CornerDownLeft className="size-3.5" aria-hidden />}
              </span>
            </Button>
          </NeedsConnection>
        )}
        </div>
      </div>

      <AiHelpDialog key={`ai-${dialogKey}`} open={dialog === "ai"} onClose={closeDialog} value={form.ai} defaults={aiDefaults(state.settings)} test={test} plan={state.plan} onSave={(next) => update({ ai: next })} />
      <TasksDialog key={`tasks-${dialogKey}`} open={dialog === "tasks"} onClose={closeDialog} value={form.tasks} counts={kindCounts.data ?? null} papers={papers} exam={profile.exam === "e8" ? "e8" : "matura"} plan={state.plan} off={review} onSave={(next) => update({ tasks: next })} />
      <SplitDialog key={`split-${dialogKey}`} open={dialog === "split"} onClose={closeDialog} topicIds={form.topicIds} split={form.split} topics={topics} covered={covered} names={names} plan={state.plan} off={review} onSave={(topicIds, split) => update({ topicIds, split })} />
      <ScheduleDialog key={`schedule-${dialogKey}`} open={dialog === "schedule"} onClose={closeDialog} value={form.schedule} plan={state.plan} full={full} onSave={(next) => update({ schedule: next })} />
      <ShareDialog key={`share-${dialogKey}`} open={dialog === "share"} onClose={closeDialog} share={share} />
      <AdvancedDialog key={`advanced-${dialogKey}`} open={dialog === "advanced"} onClose={closeDialog} value={form.advanced} off={review} onSave={(next) => update({ advanced: review ? { ...chosen.advanced, formulas: next.formulas, points: next.points } : next })} />
      <AiDialog
        key={`tutor-${dialogKey}`}
        open={dialog === "tutor"}
        onClose={closeDialog}
        plan={state.plan}
        left={ai.left}
        limit={ai.limit}
        onStart={startFromTutor}
        starting={starting === "tutor"}
        onOpenChat={(chatId, draft) => {
          onClose();
          router.push(chatId ? `/dashboard/tutor/chat/${chatId}` : draft ? `/dashboard/tutor?q=${encodeURIComponent(draft)}` : "/dashboard/tutor");
        }}
      />
    </form>
  );
}

/** dub's secondary square-ish buttons in the builder: 32px, a hairline, the open state ringed. Padding is added per use. */
const SQUARE = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-ash bg-white text-xs font-medium text-slate outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 data-[state=open]:border-smoke data-[state=open]:ring-4 data-[state=open]:ring-ash";

/** The builder's close ✕: a quiet 36px square with the buttons' 8px corners, grey until hovered. */
const CLOSE = "rounded-lg p-2 text-fog outline-none transition-colors duration-75 hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50 active:bg-ash";

/** dub's feature buttons along the bottom bar ("UTM", "Targeting"…): 32px, 12px medium type. */
export const FEATURE = cn(SQUARE, "px-2.5");

/* ── Header: the draft ───────────────────────────────────────────────────── */

/** "Zapisywanie…" / "Szkic zapisany" while the form changes; "Szkic ▾" to bring back the last one before it does. */
function DraftStatus({ saving, draft, onRestore, onDiscard }: { saving: "idle" | "pending" | "saved"; draft: Draft | null; onRestore: (draft: Draft) => void; onDiscard: () => void }) {
  const [open, setOpen] = useState(false);
  if (saving !== "idle") {
    return (
      <span role="status" className="animate-fade-in flex h-7 items-center gap-2 pl-3 pr-1 text-sm text-silver">
        {saving === "pending" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <CircleCheck className="size-3.5" aria-hidden />}
        <span className="max-[374px]:sr-only">{saving === "pending" ? "Zapisywanie…" : "Szkic zapisany"}</span>
      </span>
    );
  }
  if (!draft) return null;
  const title = draft.title.trim() || `${SUBJECT_DATA[draft.subject]?.name ?? "Trening"} · ${tasks(draft.count)}`;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Szkice"
      className="w-72 px-1 py-1"
      trigger={(props) => (
        <button type="button" {...props} className="group flex h-7 items-center gap-1 rounded-lg pl-4 pr-3 text-sm text-fog outline-none transition-colors hover:text-slate focus-visible:ring-2 focus-visible:ring-black/50 data-[state=open]:bg-paper-mist">
          Szkic
          <ChevronDown className="size-3.5 transition-transform duration-75 group-data-[state=open]:rotate-180" aria-hidden />
        </button>
      )}
    >
      <span className="block pb-2 pl-2.5 pt-2 text-xs font-medium text-fog">Ostatni szkic</span>
      <div className="flex items-center justify-between gap-1 rounded py-1.5 pl-2 pr-1.5 text-sm transition-colors hover:bg-paper-mist">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onRestore(draft);
          }}
          className="flex min-w-0 grow items-center justify-between gap-4 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-black/50"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <History className="size-3.5 shrink-0 text-silver" aria-hidden />
            <span className="min-w-0 truncate text-charcoal">{title}</span>
          </span>
          <span className="whitespace-nowrap text-xs text-fog">{timeAgo(draft.savedAt)}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onDiscard();
          }}
          aria-label="Usuń szkic"
          className="rounded p-1 text-silver outline-none transition-colors hover:text-fog focus-visible:ring-2 focus-visible:ring-black/50"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </Popover>
  );
}

/* ── Left: options list ──────────────────────────────────────────────────── */

/** The options set in the dialogs: small grey pills, a blue icon, the name, and ✕ to take it off. */
function OptionsList({ items }: { items: Array<{ key: string; on: boolean; icon: IconComponent; label: string; reset: () => void }> }) {
  const shown = items.filter((item) => item.on);
  if (!shown.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {shown.map(({ key, icon: Icon, label, reset }) => (
        <li key={key} className="animate-fade-in flex cursor-default items-center gap-1.5 rounded-md border border-ash bg-canvas-muted pl-1.5 text-xs text-steel">
          <Icon className="size-3.5 text-electric-blue" strokeWidth={1.75} aria-hidden />
          <span className="max-w-48 truncate">{label}</span>
          <button type="button" onClick={reset} aria-label={`Usuń: ${label}`} className="-ml-1 rounded p-1 text-silver outline-none transition-colors hover:text-fog focus-visible:ring-2 focus-visible:ring-black/50">
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ── Left: banner, topics, count ─────────────────────────────────────────── */

/** The green offer on its ruled paper: the recommended practice, or the diagnostic quiz for a student with no answers yet. */
function OfferBanner({ icon: Icon, action, busy = false, onAction, onHide, children }: { icon: IconComponent; action: string; /** The action is under way: a loader in the label's place, at the same width. */ busy?: boolean; onAction: () => void; onHide: () => void; children: React.ReactNode }) {
  const pattern = useId();
  return (
    <div className="relative isolate grid items-center gap-3 overflow-clip rounded-lg border border-[#16a34a]/15 bg-[linear-gradient(90deg,var(--near),var(--far))] py-3 pl-4 pr-12 [--far:rgb(209_250_229/0.8)] [--near:rgb(236_252_203/0.8)] [html[data-dashboard-theme=dark]_&]:[--far:rgb(16_185_129/0.1)] [html[data-dashboard-theme=dark]_&]:[--near:rgb(132_204_22/0.1)] sm:grid-cols-[minmax(0,1fr)_auto] sm:py-2">
      {/* Half-pixel rules, 13px apart, thinning out to the right. */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 -z-10 size-full text-black/30 mix-blend-overlay [html[data-dashboard-theme=dark]_&]:text-[rgb(255_255_255/0.05)] [html[data-dashboard-theme=dark]_&]:mix-blend-normal [--solid:0%] [mask-image:linear-gradient(90deg,#000_var(--solid),transparent)] md:[--solid:60%]">
        <pattern id={pattern} width={13} height={13} patternUnits="userSpaceOnUse" y={-1} fill="currentColor">
          <rect width={13} height={0.5} />
          <rect y={0.5} width={0.5} height={12.5} />
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${pattern})`} />
      </svg>
      <p className="flex items-center gap-3 text-sm text-[#171717] [html[data-dashboard-theme=dark]_&]:text-[#e5e5e5]">
        <span aria-hidden className="hidden shrink-0 rounded-full border border-[#16a34a]/50 bg-white/50 p-[5px] text-[#166534] shadow-[inset_0_0_1px_1px_#fff] [html[data-dashboard-theme=dark]_&]:border-[#4ade80]/30 [html[data-dashboard-theme=dark]_&]:bg-transparent [html[data-dashboard-theme=dark]_&]:text-[#4ade80] [html[data-dashboard-theme=dark]_&]:shadow-none sm:block">
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        <span>{children}</span>
      </p>
      <div className="justify-self-start sm:-my-1">
        <button type="button" onClick={onAction} aria-busy={busy} className="relative whitespace-nowrap rounded-md border border-[#15803d]/50 px-3 py-1 text-sm text-[#262626] outline-none transition-colors hover:bg-[#22c55e]/10 focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.2)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:text-[#fafafa] [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.14)] [html[data-dashboard-theme=dark]_&]:focus-visible:ring-white/50">
          <span className={busy ? "opacity-0" : undefined}>{action}</span>
          {busy ? <LoaderCircle className="absolute inset-0 m-auto size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
        </button>
      </div>
      <button type="button" onClick={onHide} aria-label="Ukryj" className="absolute right-2.5 top-2.5 rounded p-1 text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80] outline-none transition-colors hover:text-[#14532d] focus-visible:ring-2 focus-visible:ring-black/50 sm:top-1/2 sm:-translate-y-1/2">
        <X className="size-[18px]" aria-hidden />
      </button>
    </div>
  );
}

/**
 * dub's A/B "Traffic Split" (addPopup3.png): hairline segments side by side
 * with a pill handle between them. The first segment is the practice, the
 * rest is what the plan still allows; drag the handle (or click, or use the
 * arrow keys on it) to set the number.
 */
function CountSlider({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (value: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // Nothing to choose (one task or none at this level): it shows the count and doesn't move.
  const fixed = max <= min;
  const share = max > 0 ? (value / max) * 100 : 0;
  const clamp = (next: number) => Math.max(min, Math.min(max, next));
  const fromPointer = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || fixed) return;
    const next = clamp(Math.round(((clientX - rect.left) / rect.width) * max));
    if (next !== value) onChange(next);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (fixed) return;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key];
    const next = step ? clamp(value + step) : event.key === "Home" ? min : event.key === "End" ? max : null;
    if (next === null) return;
    event.preventDefault();
    if (next !== value) onChange(next);
  };

  return (
    <div
      ref={track}
      onPointerDown={(event) => {
        if (fixed) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        fromPointer(event.clientX);
      }}
      onPointerMove={(event) => dragging && fromPointer(event.clientX)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      className={cn("relative h-10 touch-none select-none", fixed ? "cursor-default" : "cursor-pointer", dragging && "cursor-ew-resize")}
    >
      <div className="absolute inset-0 flex h-full">
        <div className="@container pointer-events-none relative flex h-full" style={{ width: `${share}%` }}>
          {/* The chosen share, filled (B5, 2026-11-20), so it reads as a slider rather than an empty field. None at 0. */}
          {value > 0 ? (
            <div className="flex h-full min-w-0 grow items-center justify-center gap-1.5 rounded-md border border-[#bfdbfe] bg-soft-blue text-xs [html[data-dashboard-theme=dark]_&]:border-[rgb(96_165_250/0.3)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(96_165_250/0.16)]">
              <span className="font-semibold tabular-nums text-charcoal">{value}</span>
              <span className="hidden font-medium text-steel @[80px]:block">{pluralWord(value, "zadanie", "zadania", "zadań")}</span>
            </div>
          ) : null}
          <div className="w-1.5 shrink-0" />
          <div
            role="slider"
            tabIndex={0}
            aria-label="Liczba zadań"
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={tasks(value)}
            aria-disabled={fixed || undefined}
            onKeyDown={onKeyDown}
            className={cn("group pointer-events-auto absolute -right-1.5 flex h-full w-3 items-center rounded-full px-1 outline-none focus-visible:ring-2 focus-visible:ring-black/50", fixed ? "cursor-default" : "cursor-ew-resize")}
          >
            {max > 0 ? <div className={cn("h-2/3 w-1 rounded-full transition-colors", fixed ? "bg-silver" : dragging ? "bg-steel" : "bg-silver group-hover:bg-steel")} /> : null}
          </div>
        </div>
        {/* What the plan still allows; with no task at this level, the empty track on its own. */}
        {value < max || max === 0 ? (
          <div className="@container pointer-events-none relative flex h-full" style={{ width: `${100 - share}%` }}>
            {max > 0 ? <div className="w-1.5 shrink-0" /> : null}
            <div className="flex h-full min-w-0 grow items-center justify-center rounded-md border border-smoke text-xs">
              {max > 0 ? <span className="hidden font-medium tabular-nums text-silver @[64px]:block">maks. {max}</span> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

type TopicOption = { id: string; name: string; chapterId: string; chapterName: string };

/** dub's tag picker: the chosen topics as chips in the field, a searchable list grouped by chapter underneath. */
function TopicSelect({ open, onOpenChange, topics, covered, names, value, onChange }: { open: boolean; onOpenChange: (open: boolean) => void; topics: TopicOption[]; covered: Set<string>; names: Map<string, string>; value: string[]; onChange: (value: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [width, setWidth] = useState<number>();
  const field = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // The menu is hidden until it is placed, so the search field takes focus a frame later.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      setWidth(field.current?.offsetWidth);
      search.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const chapters = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const groups = new Map<string, { name: string; topics: TopicOption[] }>();
    for (const topic of topics) {
      if (needle && !topic.name.toLowerCase().includes(needle) && !topic.chapterName.toLowerCase().includes(needle)) continue;
      const group = groups.get(topic.chapterId) ?? { name: topic.chapterName, topics: [] };
      group.topics.push(topic);
      groups.set(topic.chapterId, group);
    }
    return [...groups.values()];
  }, [topics, query]);

  const toggle = (topicId: string) => onChange(value.includes(topicId) ? value.filter((candidate) => candidate !== topicId) : [...value, topicId]);

  return (
    <div ref={field}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (!next) setQuery("");
          onOpenChange(next);
        }}
        label="Tematy"
        className="overflow-hidden"
        trigger={(props) => (
          <button
            type="button"
            {...props}
            className="flex min-h-[38px] w-full items-start gap-2.5 rounded-inputs border border-smoke bg-white px-3 py-2 text-left text-sm shadow-subtle outline-none transition-[border-color,box-shadow] hover:border-pebble focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel data-[state=open]:border-steel data-[state=open]:ring-1 data-[state=open]:ring-steel"
          >
            <Tag className="mt-0.5 size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
            {value.length ? (
              <span className="flex min-w-0 flex-wrap gap-1.5">
                {value.map((topicId) => (
                  <Chip key={topicId} className="animate-fade-in">
                    {names.get(topicId) ?? topicId}
                  </Chip>
                ))}
              </span>
            ) : (
              <span className="text-silver">Wszystkie tematy</span>
            )}
          </button>
        )}
      >
        <div style={{ width }} className="max-w-[calc(100vw-2rem)]">
          <label className="flex items-center gap-2 border-b border-ash px-3">
            <Search className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
            <span className="sr-only">Szukaj tematu</span>
            <input ref={search} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Szukaj tematu…" autoComplete="off" spellCheck={false} className="h-10 w-full bg-transparent text-sm text-charcoal outline-none placeholder:text-silver" />
          </label>
          <div role="listbox" aria-multiselectable="true" aria-label="Tematy" className="scrollbar-hide max-h-72 overflow-y-auto overscroll-contain p-1">
            {chapters.length ? (
              chapters.map((chapter) => (
                <div key={chapter.name} className="pb-1">
                  <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-fog">{chapter.name}</p>
                  {chapter.topics.map((topic) => {
                    const available = covered.has(topic.id);
                    return (
                      <OptionRow key={topic.id} selected={value.includes(topic.id)} disabled={!available} onClick={() => toggle(topic.id)} end={available ? undefined : <span className="shrink-0 text-xs">Brak zadań</span>}>
                        <span className="truncate">{topic.name}</span>
                      </OptionRow>
                    );
                  })}
                </div>
              ))
            ) : (
              <p className="px-2.5 py-6 text-center text-sm text-fog">Nic nie znaleziono</p>
            )}
          </div>
        </div>
      </Popover>
    </div>
  );
}

/* ── Right: subject, QR code ─────────────────────────────────────────────── */

/** dub's folder picker: the subject's chip, its name, and the up-down caret. */
function SubjectSelect({ subjects, value, onChange }: { subjects: SubjectId[]; value: SubjectId; onChange: (subject: SubjectId) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Przedmiot"
      className="w-60 p-1"
      trigger={(props) => (
        <button type="button" {...props} className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-smoke bg-white px-2.5 text-sm text-charcoal outline-none transition-[border-color,box-shadow] hover:bg-canvas-muted focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel data-[state=open]:border-steel data-[state=open]:ring-1 data-[state=open]:ring-steel md:h-8">
          <span className="flex min-w-0 items-center gap-2">
            <SubjectMark subject={value} size="xs" />
            <span className="truncate font-medium">{SUBJECT_DATA[value].name}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
        </button>
      )}
    >
      <div role="listbox" aria-label="Przedmiot">
        {subjects.map((subject) => (
          <OptionRow
            key={subject}
            selected={subject === value}
            onClick={() => {
              onChange(subject);
              setOpen(false);
            }}
          >
            <SubjectMark subject={subject} size="xs" />
            <span className="truncate">{SUBJECT_DATA[subject].name}</span>
          </OptionRow>
        ))}
      </div>
    </Popover>
  );
}

/** The brand mark's three slabs (components/ui/BrandMark.tsx), 224×202, built once on the first download. */
let markPath: Path2D | null = null;
const brandMark = () => (markPath ??= new Path2D(BRAND_MARK_PATHS.join("")));

/** "Matematyka · wszystkie tematy" → "matematyka-wszystkie-tematy": ASCII, lowercase, hyphens only. */
function fileSlug(title: string) {
  const slug = title
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return slug || "trening";
}

/** The family next/font registered under a CSS variable, with a plain fallback. */
function fontFamily(variable: string) {
  const family = getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || getComputedStyle(document.body).getPropertyValue(variable).trim();
  return family ? `${family}, sans-serif` : "sans-serif";
}

/** The text cut to `width` with "…", for one line. */
function fitText(context: CanvasRenderingContext2D, text: string, width: number) {
  if (context.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 0 && context.measureText(`${text.slice(0, end).trimEnd()}…`).width > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/**
 * Saves the code as a 1080×1350 PNG to print or send: the Examax mark and
 * name on top, the training's name and its facts, the code (black on white,
 * with its quiet zone) and "Trening z examax.app" at the foot. Drawn from
 * the form alone; nothing is fetched.
 */
async function downloadQr(modules: boolean[][], config: PracticeConfig) {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;

  const satoshi = fontFamily("--font-satoshi-local");
  const inter = fontFamily("--font-inter-local");
  await Promise.all([`500 40px ${satoshi}`, `500 36px ${inter}`, `400 26px ${inter}`].map((font) => document.fonts.load(font).catch(() => [])));

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.textAlign = "center";
  context.textBaseline = "alphabetic";

  // The mark and the wordmark, centred together as one line.
  context.font = `500 40px ${satoshi}`;
  const word = "Examax";
  const markHeight = 30;
  const markWidth = (224 / 202) * markHeight;
  const gap = 14;
  const rowWidth = markWidth + gap + context.measureText(word).width;
  const left = (width - rowWidth) / 2;
  const baseline = 168;
  context.save();
  context.translate(left, baseline - markHeight - 1);
  context.scale(markHeight / 202, markHeight / 202);
  context.fillStyle = "#0a0a0a";
  context.fill(brandMark());
  context.restore();
  context.fillStyle = "#0a0a0a";
  context.textAlign = "left";
  context.fillText(word, left + markWidth + gap, baseline);
  context.textAlign = "center";

  // The training's name and the same facts as Podgląd.
  context.font = `500 36px ${inter}`;
  context.fillStyle = "#171717";
  context.fillText(fitText(context, config.title, width - 96 * 2), width / 2, 284);
  context.font = `400 26px ${inter}`;
  context.fillStyle = "#737373";
  context.fillText(fitText(context, [tasks(config.count), `${DIFFICULTY_LABEL[config.difficulty]} poziom`, MODE_LABEL[config.mode]].join(" · "), width - 96 * 2), width / 2, 332);

  // The code, about 640px with its 4-module quiet zone, on whole pixels so every module stays sharp.
  const quiet = 4;
  const scale = Math.floor(640 / (modules.length + quiet * 2));
  const size = (modules.length + quiet * 2) * scale;
  const x = Math.round((width - size) / 2);
  const y = Math.round((360 + 1200 - size) / 2);
  context.fillStyle = "#0a0a0a";
  modules.forEach((row, rowIndex) => row.forEach((dark, column) => dark && context.fillRect(x + (column + quiet) * scale, y + (rowIndex + quiet) * scale, scale, scale)));

  context.font = `400 24px ${inter}`;
  context.fillStyle = "#a3a3a3";
  context.fillText("Trening z examax.app", width / 2, 1238);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement("a"), { href: url, download: `${fileSlug(config.title)}-qr.png` });
    link.click();
    // Revoked once the click has been handed to the browser's download.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, "image/png");
}

/**
 * dub's QR code, inside its link-preview box: scanned with a phone, it opens
 * this builder there with the same subject, topics, level, length and mode.
 * It redraws (with dub's short blur) whenever one of them changes; the
 * button in the corner saves it as a picture.
 */
function PracticeQr({ share, config }: { share: ShareLink; config: PracticeConfig }) {
  const { link, ready, failed, markUsed } = share;
  const qr = useMemo(() => (link ? encode(link, { ecc: "M", border: 0 }) : null), [link]);
  const path = useMemo(() => qr?.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join(""), [qr]);
  const download = () => {
    if (!qr || !ready) return;
    markUsed();
    void downloadQr(qr.data, config);
  };
  return (
    <div className="relative z-0 mt-2 overflow-hidden rounded-md border border-smoke bg-white">
      <button type="button" onClick={download} disabled={!ready} aria-label="Pobierz kod QR" className={cn(SQUARE, "absolute right-2 top-2 z-10 w-8")}>
        <Download className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
      <div className="relative aspect-[1200/630] w-full">
        <Dots />
        {failed ? (
          <p role="status" className="relative grid size-full place-content-center px-6 text-center text-xs text-slate">
            Nie udało się utworzyć kodu QR.
          </p>
        ) : (
          <Refreshed of={link ?? ""} className="relative grid size-full place-content-center justify-items-center gap-2">
            {qr ? (
              // The white frame is the code's own quiet zone: four modules on every side, white in dark mode too.
              <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" role="img" aria-label="Kod QR tego treningu" className="size-[100px] rounded-md bg-[#ffffff]">
                <path d={path} fill="#0a0a0a" />
              </svg>
            ) : (
              <span role="status" aria-label="Wczytywanie kodu QR" className="size-[100px] animate-pulse rounded-md bg-ash motion-reduce:animate-none" />
            )}
            <p className="text-center text-xs text-slate">Otwórz na telefonie</p>
          </Refreshed>
        )}
      </div>
    </div>
  );
}

/* ── Bottom bar dialogs (addPopup1–5, addPracticeMore) ───────────────────── */

/** dub's grey hint under a field ("6 weeks maximum"). */
export function Hint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-xs text-fog">{children}</p>;
}

/** The platform's select in dub's input style, its caret on the right. */
export function SelectField({ id, value, onChange, options, disabled, className }: { id?: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string; mark?: React.ReactNode }>; disabled?: boolean; className?: string }) {
  return <Select id={id} value={value} onChange={onChange} options={options} disabled={disabled} className={className} trigger={cn(INPUT, "cursor-pointer truncate pr-9 text-left disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver")} />;
}

/**
 * dub's small dialog: 448px (500px for its advanced options), 20px sides,
 * the title with its plan pill and shortcut on top, then the fields, then
 * an optional text link on the left ("Remove password") and Anuluj with the
 * action on the right.
 */
export function SmallDialog({
  open,
  onClose,
  title,
  info,
  badge,
  shortcut,
  onSubmit,
  submitLabel,
  canSubmit,
  footerStart,
  wide = false,
  closable = false,
  cancel = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  info?: React.ReactNode;
  badge?: React.ReactNode;
  shortcut?: string;
  /** The footer's action; a dialog without one (the tutor's chat) has no footer. */
  onSubmit?: () => void;
  submitLabel?: string;
  canSubmit?: boolean;
  footerStart?: React.ReactNode;
  wide?: boolean;
  /** The builder's ✕ after the shortcut, for a dialog with more than one way out. */
  closable?: boolean;
  /** Anuluj beside the action; off for a dialog with nothing to cancel ("Gotowe"). */
  cancel?: boolean;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <BuilderModal open={open} onClose={onClose} labelledBy={titleId} className={cn("px-5 py-4", wide ? "sm:max-w-[500px]" : "sm:max-w-md")} top>
      {/* Rendered from inside the builder's <form>, so Enter is handled here rather than by a nested form. */}
      <div
        onKeyDown={(event) => {
          const tag = (event.target as HTMLElement).tagName;
          if (event.key === "Enter" && !event.shiftKey && tag !== "BUTTON" && tag !== "SELECT") {
            event.preventDefault();
            if (canSubmit && onSubmit) onSubmit();
          }
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h3 id={titleId} className="truncate text-lg font-medium text-midnight-ink">
              {title}
            </h3>
            {info ? <InfoTip>{info}</InfoTip> : null}
            {badge}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {shortcut ? <ShortcutHint letter={shortcut} /> : null}
            {closable ? (
              <button type="button" onClick={onClose} aria-label="Zamknij" className={cn(CLOSE, "-my-2 -mr-2")}>
                <X className="size-5" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
        {children}
        {submitLabel ? (
        <div className="mt-6 flex items-center justify-between gap-2">
          <div className="min-w-0">{footerStart}</div>
          <div className="flex items-center gap-2">
            {cancel ? (
              <Button variant="secondary" onClick={onClose}>
                Anuluj
              </Button>
            ) : null}
            <Button onClick={onSubmit} disabled={!canSubmit}>
              {submitLabel}
            </Button>
          </div>
        </div>
        ) : null}
      </div>
    </BuilderModal>
  );
}

/** dub's "Remove password" in a dialog's footer. */
function FooterLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded text-xs font-medium text-slate outline-none transition-colors hover:text-midnight-ink focus-visible:ring-2 focus-visible:ring-black/50">
      {children}
    </button>
  );
}

/** A section of a dialog: dub's label row (with its pill) over the control. */
function Section({ label, htmlFor, info, badge, end, children }: { label: string; htmlFor?: string; info?: React.ReactNode; badge?: React.ReactNode; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm font-medium text-slate">
              {label}
            </label>
          ) : (
            <span className="text-sm font-medium text-slate">{label}</span>
          )}
          {info ? <InfoTip>{info}</InfoTip> : null}
          {badge}
        </div>
        {end}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/*
 * Only what a practice really obeys: the explanations' style, the hints' depth, similar tasks and the chat, as chosen
 * here (BUILDER, 23 Dec 2026). "Pamięć błędów" and "Model AI" changed nothing and are gone; one model serves every
 * plan. Their fields stay in AiOptions so saved drafts still read.
 */
const AI_ROWS: Array<{ key: keyof AiOptions; icon: IconComponent; label: string; needs?: "max"; options: Array<{ value: string; label: string }> }> = [
  { key: "explain", icon: Sparkles, label: "Wyjaśnienia", options: [ { value: "steps", label: "Krok po kroku" }, { value: "short", label: "Krótkie" }, { value: "examples", label: "Na przykładach" }, { value: "off", label: "Wyłączone" } ] },
  { key: "hints", icon: Lightbulb, label: "Podpowiedzi", options: [ { value: "3", label: "Do 3 poziomów" }, { value: "2", label: "Do 2 poziomów" }, { value: "1", label: "1 poziom" }, { value: "off", label: "Wyłączone" } ] },
  { key: "similar", icon: Shuffle, label: "Podobne zadania", options: [ { value: "on", label: "Włączone" }, { value: "off", label: "Wyłączone" } ] },
  { key: "chat", icon: MessageCircle, label: "Czat z AI", options: [ { value: "during", label: "W trakcie zadania" }, { value: "after", label: "Po odpowiedzi" }, { value: "off", label: "Wyłączony" } ] },
];

/** The "Szablony" presets of the Pomoc AI dialog (dub's UTM templates). */
const AI_PRESETS: Array<{ label: string; ai: Partial<AiOptions> }> = [
  { label: "Pełna pomoc", ai: { explain: "steps", hints: "3", similar: "on", chat: "during" } },
  { label: "Tylko po odpowiedzi", ai: { explain: "short", hints: "off", similar: "on", chat: "after" } },
  { label: "Samodzielnie", ai: { explain: "off", hints: "off", similar: "off", chat: "off" } },
];

/** Pomoc AI — dub's UTM Builder (addPopup1.png): a grey label cell with its icon beside each field. */
function AiHelpDialog({ open, onClose, value, defaults, test, plan, onSave }: { open: boolean; onClose: () => void; value: AiOptions; defaults: AiOptions; test: boolean; plan: PlanTier; onSave: (value: AiOptions) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [presets, setPresets] = useState(false);
  // On Free the whole dialog is Pro; on Pro the Max rows are.
  const locked = lacks(plan, "pro");
  return (
    <SmallDialog
      open={open}
      onClose={onClose}
      title="Pomoc AI"
      info="Co Korepetytor AI może podpowiadać w trakcie treningu. Wyjaśnienie zużywa jedno pytanie z dziennego limitu."
      badge={<PlanBadge plan={plan} needs="pro" />}
      shortcut="A"
      onSubmit={() => {
        onSave(draft);
        onClose();
      }}
      submitLabel="Zapisz"
      canSubmit={!locked && !same(draft, value)}
      footerStart={
        <Popover
          open={presets}
          onOpenChange={setPresets}
          label="Szablony"
          className="w-56 p-1"
          trigger={(props) => (
            <button type="button" {...props} disabled={locked} className={buttonClass("secondary", "md", "text-steel")}>
              <Layers className="size-4" strokeWidth={1.75} aria-hidden />
              Szablony
              <ChevronDown className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          )}
        >
          <div role="menu" aria-label="Szablony">
            {[{ label: "Moje ustawienia", ai: defaults }, ...AI_PRESETS].map((preset) => (
              <MenuAction
                key={preset.label}
                icon={Layers}
                onClick={() => {
                  setDraft({ ...draft, ...preset.ai });
                  setPresets(false);
                }}
              >
                {preset.label}
              </MenuAction>
            ))}
          </div>
        </Popover>
      }
    >
      <div className="mt-6 grid gap-y-3">
        {AI_ROWS.map(({ key, icon: Icon, label, needs, options }) => (
          <div key={key} className="flex">
            <label htmlFor={`${id}-${key}`} className="flex w-40 shrink-0 items-center gap-1.5 rounded-l-md border-y border-l border-smoke bg-canvas-muted px-3 py-1.5 text-slate sm:w-44">
              <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="select-none text-sm">{label}</span>
            </label>
            <span className="relative min-w-0 grow">
              <Select
                id={`${id}-${key}`}
                value={draft[key]}
                disabled={test || lacks(plan, needs ?? "pro")}
                label={label}
                onChange={(next) => setDraft({ ...draft, [key]: next })}
                options={options}
                adornment={needs ? <PlanBadge plan={plan} needs={needs} /> : null}
                trigger="h-[38px] w-full cursor-pointer truncate rounded-r-md border border-smoke bg-white pl-3 pr-9 text-left text-sm text-charcoal outline-none transition-[border-color,box-shadow] focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver"
              />
            </span>
          </div>
        ))}
      </div>
      {test ? <Hint>W trybie Test pomoc AI jest wyłączona.</Hint> : null}
    </SmallDialog>
  );
}

const KINDS: Array<{ value: QuestionKind; label: string }> = [
  { value: "choice", label: "Zamknięte" },
  { value: "text", label: "Krótka odpowiedź" },
  { value: "numeric", label: "Obliczeniowe" },
  { value: "open", label: "Otwarte" },
];

/** Zadania — dub's Targeting (addPopup2.png): sections with their plan pills, a full-width "Add location", plain fields. */
function TasksDialog({ open, onClose, value, counts, papers, exam, plan, off, onSave }: { /** "Powtórka": nothing here picks its tasks. */ off: boolean; open: boolean; onClose: () => void; value: TaskOptions; /** Tasks per kind for the current subject, exam, topics and level; null until read. */ counts: Record<QuestionKind, number> | null; papers: Paper[]; /** The profile's exam, for its syllabus years. */ exam: "e8" | "matura"; plan: PlanTier; onSave: (value: TaskOptions) => void }) {
  const [draft, setDraft] = useState(value);
  const [picking, setPicking] = useState(false);
  const toggleKind = (kind: QuestionKind) => setDraft({ ...draft, kinds: draft.kinds.includes(kind) ? draft.kinds.filter((candidate) => candidate !== kind) : [...draft.kinds, kind] });
  const toggleYear = (year: number) => setDraft({ ...draft, years: draft.years.includes(year) ? draft.years.filter((candidate) => candidate !== year) : [...draft.years, year] });
  // The exam's years on the current syllabus (decisions.md: E8 2019–2026, Matura formuła 2023, 2023–2026), with any
  // listed paper's year outside them, newest first.
  const span = exam === "e8" ? [2019, 2026] : [2023, 2026];
  const years = [...new Set([...Array.from({ length: span[1] - span[0] + 1 }, (_, index) => span[0] + index), ...papers.map((paper) => Number(paper.session.split(" ").at(-1))).filter((year) => Number.isInteger(year))])].sort((a, b) => b - a);
  const togglePaper = (paperId: string) => setDraft({ ...draft, papers: draft.papers.includes(paperId) ? draft.papers.filter((candidate) => candidate !== paperId) : [...draft.papers, paperId].slice(0, MAX_PAPERS) });
  // Arkusze CKE and Lata egzaminów are Pro; Typy zadań are on every plan.
  const locked = off || lacks(plan, "pro");
  return (
    <SmallDialog
      open={open}
      onClose={onClose}
      title="Zadania"
      shortcut="Z"
      onSubmit={() => {
        onSave(draft);
        onClose();
      }}
      submitLabel="Zapisz zadania"
      canSubmit={!same(draft, value)}
      footerStart={!same(value, TASKS_DEFAULT) ? <FooterLink onClick={() => setDraft(TASKS_DEFAULT)}>Wyczyść</FooterLink> : null}
    >
      <Section label="Typy zadań" info="Bez wyboru trening ma zadania każdego typu.">
        <div role="group" aria-label="Typy zadań" className="grid grid-cols-2 gap-2">
          {KINDS.map((kind) => {
            const selected = draft.kinds.includes(kind.value);
            const count = counts?.[kind.value];
            // A kind the bank has none of here is greyed; one already picked can still be taken off.
            const none = off || (count === 0 && !selected);
            return (
              <button
                key={kind.value}
                type="button"
                aria-pressed={selected}
                disabled={none}
                onClick={() => toggleKind(kind.value)}
                className={cn("flex h-9 items-center justify-between gap-2 rounded-md border px-3 text-sm text-charcoal outline-none transition-[background-color,border-color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-default disabled:text-fog", selected ? "border-silver bg-white shadow-subtle" : "border-smoke bg-white hover:bg-canvas-muted disabled:hover:bg-white")}
              >
                <span className="min-w-0 truncate">{kind.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {count === undefined ? null : <span className="text-xs tabular-nums text-fog">{count}</span>}
                  <Check className={cn("size-4 shrink-0 transition-opacity", selected ? "opacity-100" : "hidden")} strokeWidth={2} aria-hidden />
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section label="Arkusze CKE" badge={<PlanBadge plan={plan} needs="pro" />}>
        {draft.papers.length ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {draft.papers.map((paperId) => {
              const paper = papers.find((candidate) => candidate.id === paperId);
              return paper ? <Chip key={paperId}>{paperName(paper)}</Chip> : null;
            })}
          </div>
        ) : null}
        <Popover
          open={picking}
          onOpenChange={setPicking}
          label="Arkusze CKE"
          className="w-[min(408px,calc(100vw-2rem))] p-1"
          trigger={(props) => (
            <button type="button" {...props} disabled={locked} className={buttonClass("secondary", "lg", "w-full")}>
              Dodaj arkusz
            </button>
          )}
        >
          <div role="listbox" aria-multiselectable="true" aria-label="Arkusze CKE" className="max-h-64 overflow-y-auto">
            {papers.length ? (
              papers.map((paper) => (
                <OptionRow key={paper.id} selected={draft.papers.includes(paper.id)} onClick={() => togglePaper(paper.id)}>
                  <span className="truncate">{paperName(paper)}</span>
                </OptionRow>
              ))
            ) : (
              <p className="px-2.5 py-6 text-center text-sm text-fog">Brak arkuszy dla tego przedmiotu</p>
            )}
          </div>
        </Popover>
      </Section>

      <Section label="Lata egzaminów" info="Bez wyboru trening ma zadania z każdego roku." badge={<PlanBadge plan={plan} needs="pro" />}>
        <div role="group" aria-label="Lata egzaminów" className="grid grid-cols-4 gap-2">
          {years.map((year) => {
            const selected = draft.years.includes(year);
            return (
              <button
                key={year}
                type="button"
                aria-pressed={selected}
                disabled={locked}
                onClick={() => toggleYear(year)}
                className={cn("flex h-9 items-center justify-between gap-2 rounded-md border px-3 text-sm tabular-nums text-charcoal outline-none transition-[background-color,border-color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver", selected ? "border-silver bg-white shadow-subtle" : "border-smoke bg-white hover:bg-canvas-muted")}
              >
                {year}
                <Check className={cn("size-4 shrink-0 transition-opacity", selected ? "opacity-100" : "opacity-0")} strokeWidth={2} aria-hidden />
              </button>
            );
          })}
        </div>
      </Section>
    </SmallDialog>
  );
}

/**
 * How the tasks divide between the topics: numbered
 * segments side by side, a pill handle between each pair; dragging one moves
 * only its two neighbours, and none goes under 10%.
 */
const MIN_SHARE = 10;

function SplitSlider({ shares, onChange, disabled = false }: { shares: number[]; onChange: (shares: number[]) => void; disabled?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const moveTo = (index: number, percent: number) => {
    const left = shares.slice(0, index).reduce((sum, share) => sum + share, 0);
    const right = shares.slice(index + 2).reduce((sum, share) => sum + share, 0);
    const next = [...shares];
    next[index] = percent - left;
    next[index + 1] = 100 - right - percent;
    if (next.every((share) => share >= MIN_SHARE)) onChange(next);
  };

  useEffect(() => {
    if (dragging === null) return;
    const onMove = (event: PointerEvent) => {
      const rect = track.current?.getBoundingClientRect();
      if (rect) moveTo(dragging, Math.round(((event.clientX - rect.left) / rect.width) * 100));
    };
    const onUp = () => setDragging(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  });

  return (
    <div ref={track} className={cn("relative flex h-10 touch-none select-none", dragging !== null && "cursor-col-resize")}>
      {shares.map((share, index) => (
        <div key={index} className="@container" style={{ width: `${share}%` }}>
          <div className={cn("flex h-full items-center justify-center gap-2 rounded-md border border-smoke bg-white text-xs", index > 0 && "ml-1.5", index < shares.length - 1 && "mr-1.5")}>
            <span className="font-semibold text-charcoal">{index + 1}</span>
            <span className="hidden font-medium tabular-nums text-steel @[64px]:block">{share}%</span>
          </div>
        </div>
      ))}
      {/* The handles, each centred on the edge between two segments. */}
      {shares.slice(0, -1).map((_, index) => {
        const edge = shares.slice(0, index + 1).reduce((sum, value) => sum + value, 0);
        return (
          <div
            key={index}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled || undefined}
            aria-label={`Granica tematów ${index + 1} i ${index + 2}`}
            aria-valuemin={MIN_SHARE}
            aria-valuemax={100 - MIN_SHARE}
            aria-valuenow={edge}
            style={{ left: `${edge}%` }}
            onPointerDown={(event) => {
              event.preventDefault();
              if (!disabled) setDragging(index);
            }}
            onKeyDown={(event) => {
              if (disabled) return;
              const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
              if (!step) return;
              event.preventDefault();
              moveTo(index, edge + step);
            }}
            className={cn("group absolute inset-y-0 grid w-3 -translate-x-1/2 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-black/50", disabled ? "cursor-not-allowed" : "cursor-col-resize")}
          >
            <span className={cn("h-2/3 w-1 rounded-full transition-colors", dragging === index ? "bg-silver" : "bg-ash", !disabled && dragging !== index && "group-hover:bg-smoke")} />
          </div>
        );
      })}
    </div>
  );
}

const MAX_SPLIT_TOPICS = 5;

/** Proporcje — dub's A/B Testing (addPopup3.png): numbered rows, the black "Add URL", the split, a select with its hint. */
function SplitDialog({ open, onClose, topicIds, split, topics, covered, names, plan, off, onSave }: { /** "Powtórka": nothing here picks its tasks. */ off: boolean; open: boolean; onClose: () => void; topicIds: string[]; split: SplitOptions; topics: TopicOption[]; covered: Set<string>; names: Map<string, string>; plan: PlanTier; onSave: (topicIds: string[], split: SplitOptions) => void }) {
  const id = useId();
  const [picked, setPicked] = useState(topicIds);
  const [draft, setDraft] = useState(split.shares.length === topicIds.length ? split : { ...split, shares: equalShares(topicIds.length) });
  const [adding, setAdding] = useState(false);
  const setTopics = (next: string[]) => {
    setPicked(next);
    setDraft({ ...draft, shares: equalShares(next.length) });
  };
  const available = topics.filter((topic) => covered.has(topic.id) && !picked.includes(topic.id));
  // The whole dialog is Pro.
  const locked = off || lacks(plan, "pro");
  return (
    <SmallDialog
      open={open}
      onClose={onClose}
      title="Proporcje"
      badge={<PlanBadge plan={plan} needs="pro" />}
      shortcut="O"
      onSubmit={() => {
        onSave(picked, draft);
        onClose();
      }}
      submitLabel="Zapisz podział"
      canSubmit={!locked && (!same(picked, topicIds) || !same(draft, split))}
    >
      <Section label="Tematy" info={`Do ${MAX_SPLIT_TOPICS} tematów w jednym treningu.`}>
        <div className="flex flex-col gap-2">
          {picked.length ? (
            picked.map((topicId, index) => (
              <div key={topicId} className="relative flex items-center overflow-hidden rounded-md border border-smoke">
                <span className="flex h-9 w-8 shrink-0 items-center justify-center border-r border-smoke text-sm font-medium text-charcoal">{index + 1}</span>
                <span className="min-w-0 grow truncate px-2 text-sm text-charcoal">{names.get(topicId) ?? topicId}</span>
                <button type="button" disabled={locked} onClick={() => setTopics(picked.filter((candidate) => candidate !== topicId))} aria-label={`Usuń ${names.get(topicId) ?? "temat"}`} className="mr-1 grid size-7 shrink-0 place-items-center rounded-md text-steel outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-not-allowed disabled:text-silver disabled:hover:bg-transparent">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ))
          ) : (
            <div className="flex items-center overflow-hidden rounded-md border border-smoke">
              <span className="flex h-9 w-8 shrink-0 items-center justify-center border-r border-smoke text-sm font-medium text-charcoal">1</span>
              <span className="px-2 text-sm text-silver">Wszystkie tematy</span>
            </div>
          )}
        </div>
        <Popover
          open={adding}
          onOpenChange={setAdding}
          label="Dodaj temat"
          className="w-[min(408px,calc(100vw-2rem))] p-1"
          trigger={(props) => (
            <button type="button" {...props} disabled={locked || picked.length >= MAX_SPLIT_TOPICS} className={buttonClass("primary", "sm", "mt-2 w-full")}>
              Dodaj temat
            </button>
          )}
        >
          <div role="listbox" aria-label="Dodaj temat" className="max-h-64 overflow-y-auto">
            {available.length ? (
              available.map((topic) => (
                <OptionRow
                  key={topic.id}
                  selected={false}
                  onClick={() => {
                    setTopics([...picked, topic.id]);
                    setAdding(false);
                  }}
                  end={<span className="truncate text-xs text-fog">{topic.chapterName}</span>}
                >
                  <span className="truncate">{topic.name}</span>
                </OptionRow>
              ))
            ) : (
              <p className="px-2.5 py-6 text-center text-sm text-fog">Wszystkie tematy są już dodane</p>
            )}
          </div>
        </Popover>
      </Section>

      <Section label="Podział zadań" info="Jaką część zadań dostaje każdy temat. Przeciągnij granicę.">
        <SplitSlider shares={draft.shares.length ? draft.shares : [100]} onChange={(shares) => setDraft({ ...draft, shares })} disabled={locked} />
      </Section>

      <Section label="Kolejność" htmlFor={`${id}-order`}>
        <SelectField
          id={`${id}-order`}
          disabled={locked}
          value={draft.order}
          onChange={(order) => setDraft({ ...draft, order: order as SplitOptions["order"] })}
          options={[
            { value: "mixed", label: "Na przemian" },
            { value: "sequence", label: "Temat po temacie" },
          ]}
        />
        <Hint>{draft.order === "mixed" ? "Jak na egzaminie: tematy się przeplatają." : "Najpierw cały pierwszy temat, potem kolejny."}</Hint>
      </Section>
    </SmallDialog>
  );
}

/** "czw., 24 gru, 17:00": a planned training's next time. */
const plannedLabel = (planned: Planned) => DATE_LABEL.format(plannedNext(planned, new Date()) ?? new Date(planned.at));
const DATE_LABEL = new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "Powtarzaj", in the dialog and in Trening › Zaplanowane. */
export const REPEAT_LABEL: Record<PlannedRepeat, string> = { daily: "Codziennie", weekdays: "W dni robocze", weekly: "Co tydzień" };

/** A time as <input type="datetime-local"> takes it. */
function localInput(at: string) {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Whether a training can be planned for `at`: ahead of now, within a year (the server's rule, practice_templates_planned). */
const canPlan = (at: string, now = Date.now()) => Date.parse(at) > now && Date.parse(at) < now + 365 * 86_400_000;

/**
 * Zaplanuj — dub's Link Expiration (addPopup5.png): the day and hour, then "Powtarzaj". In the builder and in Trening ›
 * Zaplanowane (`move`: "Zmień termin"). `full`: no room for another saved training, which a planned one is.
 */
export function ScheduleDialog({ open, onClose, value, plan, full = false, move = false, onSave }: { open: boolean; onClose: () => void; value: Planned | null; plan: PlanTier; full?: boolean; move?: boolean; onSave: (value: Planned | null) => void }) {
  const id = useId();
  // A repeating training opens on its next time still ahead, so saving it without the repeat keeps that one, not a first time long past.
  const [initial] = useState<Planned>(() => {
    if (value) return { at: ((value.repeat && plannedTime(value.at, value.repeat, new Date())) || new Date(value.at)).toISOString(), repeat: value.repeat };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(17, 0, 0, 0);
    return { at: tomorrow.toISOString(), repeat: null };
  });
  const [draft, setDraft] = useState(initial);
  const [opened] = useState(() => Date.now());
  const [refused, setRefused] = useState(false);
  // The whole dialog is Pro.
  const locked = lacks(plan, "pro");
  const possible = canPlan(draft.at, opened);
  const problem = refused ? `Masz już ${TEMPLATES_MAX} zapisanych treningów. Usuń jeden, aby zaplanować nowy.` : !locked && draft.at && !possible && !same(draft, initial) ? "Wybierz termin w ciągu najbliższego roku." : null;
  return (
    <SmallDialog
      open={open}
      onClose={onClose}
      title={move ? "Zmień termin" : "Zaplanuj"}
      badge={<PlanBadge plan={plan} needs="pro" />}
      shortcut={move ? undefined : "T"}
      onSubmit={() => {
        if (full) return setRefused(true);
        onSave(draft);
        onClose();
      }}
      submitLabel={move ? "Zapisz" : "Zaplanuj"}
      canSubmit={!locked && possible && (!value || !same(draft, initial))}
      footerStart={
        value ? (
          <FooterLink
            onClick={() => {
              onSave(null);
              onClose();
            }}
          >
            Usuń z planu
          </FooterLink>
        ) : null
      }
    >
      <Section label="Data i godzina" htmlFor={`${id}-when`}>
        <input
          id={`${id}-when`}
          data-autofocus=""
          type="datetime-local"
          disabled={locked}
          value={localInput(draft.at)}
          min={localInput(new Date(opened).toISOString())}
          onChange={(event) => setDraft({ ...draft, at: event.target.value ? new Date(event.target.value).toISOString() : "" })}
          className={cn(INPUT, "tabular-nums dark:[color-scheme:dark] disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver")}
        />
      </Section>

      <Section label="Powtarzaj" htmlFor={`${id}-repeat`}>
        <SelectField
          id={`${id}-repeat`}
          disabled={locked}
          value={draft.repeat ?? "none"}
          onChange={(repeat) => setDraft({ ...draft, repeat: repeat === "none" ? null : (repeat as PlannedRepeat) })}
          options={[{ value: "none", label: "Nie powtarzaj" }, ...Object.entries(REPEAT_LABEL).map(([value, label]) => ({ value, label }))]}
        />
        {move ? null : <Hint>Zaplanowane treningi są w Trening › Zaplanowane.</Hint>}
      </Section>
      {problem ? (
        <p role="alert" className="mt-4 text-sm text-alert-red">
          {problem}
        </p>
      ) : null}
    </SmallDialog>
  );
}

/** "Kopiuj link": the share link to the clipboard, the label turning to "Skopiowano" for 1.5s. */
function CopyLinkButton({ link, onCopied }: { /** Null until it holds the form's latest settings. */ link: string | null; onCopied: () => void }) {
  const { notify } = useDashboard();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={copied ? Check : Link2}
        disabled={!link}
        onClick={async () => {
          if (!link) return;
          try {
            await navigator.clipboard.writeText(link);
            onCopied();
            setCopied(true);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1500);
          } catch {
            notify("Nie udało się skopiować.", "error");
          }
        }}
      >
        {copied ? "Skopiowano" : "Kopiuj link"}
      </Button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Skopiowano link" : ""}
      </span>
    </>
  );
}

/**
 * Udostępnij — dub's Link Password (addPopup4.png): one read-only field
 * holding the share link to the form as it is now, the copy action beside
 * its label, "Kopiuj link" under it. Nothing to save: the link always
 * matches the settings. On every plan (24 Dec 2026).
 */
function ShareDialog({ open, onClose, share }: { open: boolean; onClose: () => void; share: ShareLink }) {
  const id = useId();
  return (
    <SmallDialog open={open} onClose={onClose} title="Udostępnij" shortcut="U" onSubmit={onClose} submitLabel="Gotowe" canSubmit cancel={false}>
      <Section label="Link do treningu" htmlFor={`${id}-link`} info="Otwiera ten trening z tymi samymi ustawieniami. Każdy dostaje własne zadania.">
        <input
          id={`${id}-link`}
          readOnly
          aria-busy={!share.link && !share.failed}
          value={share.link ?? ""}
          placeholder={share.failed ? "Nie udało się utworzyć linku." : ""}
          onFocus={(event) => event.currentTarget.select()}
          spellCheck={false}
          className={cn(INPUT, "truncate font-geist-mono text-[13px]")}
        />
        {/* The link is what opens for anyone, in any browser, so it is a labelled button, not one more icon. */}
        <div className="mt-3 flex justify-end">
          <CopyLinkButton link={share.ready ? share.link : null} onCopied={share.markUsed} />
        </div>
      </Section>
    </SmallDialog>
  );
}

/** Ustawienia zaawansowane — dub's Advanced Options (addPracticeMore.png, "V"): labelled fields stacked 24px apart. */
function AdvancedDialog({ open, onClose, value, off, onSave }: { /** "Powtórka": the order and the solved tasks pick nothing. */ off: boolean; open: boolean; onClose: () => void; value: Advanced; onSave: (value: Advanced) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const fields: Array<{ key: keyof Advanced; label: string; options: Array<{ value: string; label: string }> }> = [
    { key: "order", label: "Kolejność zadań", options: [ { value: "easiest", label: "Od najłatwiejszych" }, { value: "random", label: "Losowa" }, { value: "paper", label: "Jak w arkuszu" } ] },
    { key: "formulas", label: "Karta wzorów", options: [ { value: "shown", label: "Dostępna" }, { value: "hidden", label: "Ukryta" } ] },
    { key: "points", label: "Punktacja zadań", options: [ { value: "shown", label: "Widoczna" }, { value: "hidden", label: "Ukryta" } ] },
    { key: "solved", label: "Rozwiązane wcześniej", options: [ { value: "first", label: "Nowe najpierw" }, { value: "only", label: "Tylko nowe" } ] },
  ];
  return (
    <SmallDialog
      open={open}
      onClose={onClose}
      title="Ustawienia zaawansowane"
      shortcut="V"
      wide
      onSubmit={() => {
        onSave(draft);
        onClose();
      }}
      submitLabel="Zapisz"
      canSubmit={!same(draft, value)}
      footerStart={!same(value, ADVANCED_DEFAULT) ? <FooterLink onClick={() => setDraft(ADVANCED_DEFAULT)}>Przywróć domyślne</FooterLink> : null}
    >
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key}>
            <label htmlFor={`${id}-${field.key}`} className="text-sm font-medium text-slate">
              {field.label}
            </label>
            <SelectField id={`${id}-${field.key}`} className="mt-2" disabled={off && (field.key === "order" || field.key === "solved")} value={draft[field.key]} onChange={(next) => setDraft({ ...draft, [field.key]: next })} options={field.options} />
          </div>
        ))}
      </div>
    </SmallDialog>
  );
}

/**
 * Ułóż z Korepetytorem AI (§15, Pro): a short conversation with the tutor,
 * in its own thread and composer (components/dashboard/ai/Thread.tsx), as a
 * practice question embeds it. Every reply proposes a training, each one
 * refining the last ("krócej", "tylko procenty"); its "Rozpocznij trening"
 * starts that practice straight away (ProposalContext), as the builder's
 * own submit does. The chat is a real one
 * (`purpose: "builder"`), so "Otwórz czat z Korepetytorem" carries on with it
 * in Korepetytor AI. Its first message takes one study session.
 */
function AiDialog({ open, onClose, plan, left, limit, onStart, starting, onOpenChat }: { /** The proposed training is being started: the dialog waits with the form. */ starting: boolean; open: boolean; onClose: () => void; plan: PlanTier; left: number; limit: number; onStart: (config: PracticeConfig, chatId: string) => Promise<void>; onOpenChat: (chatId: string | null, draft: string) => void }) {
  const { state, log } = useStudy();
  const [chat, setChat] = useState<{ id: string | null; draft: string }>({ id: null, draft: "" });
  const thread = chat.id ? state.chats.find((candidate) => candidate.id === chat.id) : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const shown = !!thread?.messages.length;
  // A proposal's card lands taller than the thread's own follow allows, so the dialog keeps to the newest line while the student has not scrolled up.
  useEffect(() => {
    const node = scroller.current;
    const list = node?.firstElementChild;
    if (!node || !list || !shown) return;
    let pinned = true;
    const onScroll = () => {
      if (node.scrollHeight - node.scrollTop - node.clientHeight < 24) pinned = true;
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) pinned = false;
    };
    const onTouch = () => (pinned = false);
    const observer = new ResizeObserver(() => {
      if (pinned) node.scrollTop = node.scrollHeight;
    });
    observer.observe(list);
    node.addEventListener("scroll", onScroll, { passive: true });
    node.addEventListener("wheel", onWheel, { passive: true });
    node.addEventListener("touchmove", onTouch, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", onScroll);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("touchmove", onTouch);
    };
  }, [shown]);
  // The card's accept starts the proposed practice (ProposalContext); "Nie" keeps the conversation going.
  const proposal = useMemo(() => ({ label: "Rozpocznij trening", onAccept: onStart, busy: starting }), [onStart, starting]);

  // The tutor's own training starter (its new conversation's), asked at once as there; past the day's sessions it waits in the composer.
  const goal = state.settings.dailyGoal ?? 20;
  const starter = log.length ? { label: `Trening: ${goal} min ze słabych`, text: `Mam ${goal} minut, ułóż trening z moich słabych tematów` } : { label: "Ułóż trening", text: "Mam 20 minut, ułóż trening" };
  // Building a practice with the tutor is Pro.
  const locked = lacks(plan, "pro");
  const ask = (text: string) => {
    if (locked) return;
    if (left <= 0) return setChat((current) => ({ ...current, draft: text }));
    const id = createChat("tutor", undefined, "builder");
    sendMessage(id, text);
    setChat({ id, draft: "" });
  };

  return (
    <SmallDialog open={open} onClose={starting ? () => undefined : onClose} title="Korepetytor AI" info="Opisz trening, a Korepetytor ustawi przedmiot, tematy, długość i tryb. Potem możesz wszystko zmienić." badge={<PlanBadge plan={plan} needs="pro" />} shortcut="K" closable wide>
      <ProposalContext.Provider value={proposal}>
        {/* The composer is a <form> rendered from inside the builder's: its submit must not reach the builder's and start the practice. */}
        <div inert={starting} onSubmit={(event) => event.stopPropagation()} className="mt-4 flex h-[min(484px,calc(80dvh-76px))] flex-col">
          <div ref={scroller} className="scrollbar-hide -mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-3">
            {shown && thread ? (
              <MessageList chat={thread} compact dated={false} scroller={scroller} onSuggest={(text) => (stopOf(thread, state) ? null : setChat((current) => ({ ...current, draft: text })))} />
            ) : (
              <div className="flex h-full items-end">
                <Starter icon="pencil" label={starter.label} onPick={() => ask(starter.text)} disabled={locked || left <= 0} />
              </div>
            )}
          </div>
          <Composer
            chatId={chat.id}
            purpose="builder"
            onCreated={(id) => setChat((current) => ({ ...current, id }))}
            value={chat.draft}
            onValueChange={(draft) => setChat((current) => ({ ...current, draft }))}
            placeholder="np. Mam 30 minut, ułóż trening z moich najsłabszych tematów"
            onNewSession={() => setChat({ id: null, draft: "" })}
            autoFocus
            compact
            disabled={locked}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="min-w-0 [&>p]:mt-0">
              {/* Past the limit the composer's own line says it. */}
              {sessionsLeftText({ left, limit }) ? <Hint>{`Ułożenie treningu to jedna sesja nauki. Sesje nauki: ${sessionsLeftText({ left, limit })}.`}</Hint> : null}
            </div>
            <Button variant="secondary" size="sm" className="shrink-0" disabled={locked} onClick={() => onOpenChat(chat.id, chat.draft.trim())}>
              Otwórz czat z Korepetytorem
            </Button>
          </div>
        </div>
      </ProposalContext.Provider>
    </SmallDialog>
  );
}
