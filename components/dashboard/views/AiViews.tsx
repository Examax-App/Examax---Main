"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import type { BotAvatarType } from "bot-avatars";
import { AlignCenter, BookOpenCheck, CalendarClock, Check, ChevronRight, ChevronsUpDown, Clock, CornerDownLeft, CornerDownRight, EllipsisVertical, FileCheck2, GraduationCap, History, LibraryBig, ListFilter, LoaderCircle, MessageSquare, PencilLine, Play, Plus, RefreshCcw, Repeat, RotateCcw, Route, ScanSearch, Search, SlidersHorizontal, Sparkles, Trash2, TrendingDown, TrendingUp, UsersRound, X } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Popover } from "@/components/dashboard/Floating";
import { BuilderModal, Dots, FEATURE, Hint, INPUT, Label, SelectField } from "@/components/dashboard/TrainingBuilder";
import { Badge, Chip, ConfirmDialog, Dialog, Field, ProGate, UpgradeLink, field } from "@/components/dashboard/kit";
import { Frost, GLASS, MenuItem, SOURCE_ICON, SubjectMark, WashPanel, useStudy, washOf } from "@/components/dashboard/pieces";
import { Button, ButtonLink, buttonClass, Card, EmptyState, FilterMenu, GhostCard, PageContent, SearchField, Segmented, ToggleGroup } from "@/components/dashboard/ui";
import { AgentFace, GroundShadow, FACE_COLORS, FACE_TYPES, faceColor, type FaceState } from "@/components/dashboard/ai/faces";
import { AccentTile, accentStyles, type Accent } from "@/components/ui/FeaturePill";
import { Toggle } from "@/components/ui/Toggle";
import { courseReason } from "@/lib/ai/course";
import { useServerCourses } from "@/lib/dashboard/chats";
import { coursesOf, type CourseRow } from "@/lib/dashboard/courses";
import { plural, stepsCount, tasks, topicsCount } from "@/lib/dashboard/content";
import { SUBJECT_DATA, TOPICS, examName } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, SOURCE_LABEL, daysToExam, inProfile, recommendations, formatDate, formatDateTime, scoreAnswers, strengths, timeAgo } from "@/lib/dashboard/engine";
import { PLAN_LIMITS, nextPlan } from "@/lib/dashboard/plans";
import { TUTOR_TEMPLATES, recommendTutor, recommendedMinutes, type TutorTemplate } from "@/lib/dashboard/tutor";
import {
  addMemory,
  clearMemory,
  createAgent,
  createRoutine,
  deleteAgent,
  deleteRoutine,
  nextDue,
  removeMemory,
  restoreAutoMemory,
  routinesLeft,
  runRoutine,
  ROUTINES_SOON,
  updateAgent,
  updateAiSettings,
  updateMemory,
  updateRoutine,
} from "@/lib/dashboard/store";
import type { Agent, AgentPermission, AiSettings, AiTone, Chat, DashboardState, ExamProfile, MemoryItem, MemorySection, Practice, Routine, RoutineType, SubjectId, TutorAction } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * Korepetytor AI's own section beyond the chat (fullPlatform.md §56–69):
 *
 *   Korepetytorzy  the student's AI tutors on a stage — every living face
 *              in its own light, awake, at work (a routine is running) or
 *              asleep (nothing to do) — then their cards and four templates. The builder is Grok
 *              Bot's "Create New Bot" (Design/platform/dashboardScreens/
 *              ai/add.png): the face large, the name under it, the bodies
 *              and the swatches; then the job, the voice and what it may do.
 *   Rutyny     the agents' standing jobs (§67–69): ready recipes, then each
 *              routine with its agent, schedule, next run and last runs.
 *   Materiały  what the tutors made: the practices they built in chat or
 *              on a routine, and the roadmap changes accepted — dub's links.
 *   Pamięć     what it remembers, in three plain sections to edit; whether
 *              it remembers at all (§57–58), and how it speaks and acts.
 */

/* ── Shared ──────────────────────────────────────────────────────────────── */

const PERMISSIONS: Array<{ key: AgentPermission; label: string; icon: IconComponent; detail: string }> = [
  { key: "explain", label: "Tłumaczy krok po kroku", icon: BookOpenCheck, detail: "Pyta o Twój następny ruch, zamiast podawać gotowy wynik." },
  { key: "check", label: "Sprawdza rozwiązania", icon: ScanSearch, detail: "Przechodzi przez rozwiązanie i wskazuje, gdzie jest błąd." },
  { key: "test", label: "Tworzy treningi", icon: FileCheck2, detail: "Układa zestawy z tematów, które wymagają najwięcej pracy." },
  { key: "pick", label: "Dobiera zadania CKE", icon: Search, detail: "Z arkuszy, do tematu, który właśnie ćwiczysz." },
  { key: "plan", label: "Proponuje zmiany w roadmapie", icon: CalendarClock, detail: "Każda zmiana czeka na Twoje „tak”." },
  { key: "review", label: "Pilnuje powtórek", icon: RefreshCcw, detail: "Wraca do tematów, które warto utrwalić." },
];

const TONES: Array<{ value: AiTone; title: string; detail: string }> = [
  { value: "warm", title: "Ciepły", detail: "Cierpliwy, zachęca do pytań." },
  { value: "direct", title: "Rzeczowy", detail: "Krótko i na temat." },
  { value: "motivating", title: "Motywujący", detail: "Dopinguje do działania." },
];


/** A section's heading as the training library sets its own: 18px semibold, with a link or control on the right when there is one. */
function SectionTitle({ id, action, children }: { id: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-4">
      <h2 id={id} className="text-[18px] font-semibold text-charcoal">
        {children}
      </h2>
      {action}
    </div>
  );
}

/** The "recommended" mark on a ready template or routine: one small pill, the same wherever it appears. */
function Suggested({ children = "Polecany" }: { children?: string }) {
  return <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-electric-blue shadow-subtle ring-1 ring-ash backdrop-blur">{children}</span>;
}

/** What an agent is doing: at work while one of its routines runs, asleep when it has never been asked anything. */
function faceState(state: DashboardState, agentId: string): FaceState {
  if (state.routines.some((routine) => routine.agentId === agentId && routine.active && routine.profileId === state.activeProfileId)) return "working";
  if (agentId !== "tutor" && !state.chats.some((chat) => chat.agentId === agentId)) return "sleeping";
  return "default";
}

const STATE_LABEL: Record<FaceState, string> = { working: "Pracuje", default: "Gotowy", sleeping: "Czeka na zadanie" };

/* ── Agenci ──────────────────────────────────────────────────────────────── */

/** The section's frost: DESIGN.md's lavender, the Agent area's accent, for a stage that holds the whole team. A single tutor's page and work take its own face colour. */
const AI_TINT = "#7c3aed";

/** The dot beside a tutor's state: green and breathing at work, blue when ready, grey while it waits. */
function StateDot({ mood }: { mood: FaceState }) {
  return <span aria-hidden className={cn("size-1.5 rounded-full", mood === "working" ? "animate-pulse bg-[#22c55e]" : mood === "sleeping" ? "bg-smoke" : "bg-[#60a5fa]")} />;
}

/** Whether a tutor is at work, ready or waiting: the dot and the word on the page's small hairline pill. */
function StatePill({ mood }: { mood: FaceState }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-xs text-steel ring-1 ring-ash">
      <StateDot mood={mood} />
      {STATE_LABEL[mood]}
    </span>
  );
}

/** A tutor's name and its job on one plate of glass under its face — Grok's "Give each Bot a job" label (ai/third.png), never a status. */
function Nameplate({ name, job }: { name: string; job: string }) {
  return (
    <span className={cn("flex max-w-[220px] flex-col items-center rounded-xl px-3.5 py-1.5 transition-colors group-hover:bg-white/80 [html[data-dashboard-theme=dark]_&]:group-hover:bg-[rgb(255_255_255/0.09)]", GLASS)}>
      <span className="text-[13px] font-medium text-charcoal">{name}</span>
      <span className="mt-0.5 line-clamp-2 w-full text-balance text-center text-xs leading-4 text-steel">{job}</span>
    </span>
  );
}

/** Whether a tutor is at work this minute: one of its routines ran in the last ten minutes, or one of its conversations is mid-reply. */
function busyNow(state: DashboardState, agentId: string, now = Date.now()) {
  const recent = (iso?: string, ms = 10 * 60_000) => !!iso && now - new Date(iso).getTime() < ms;
  return state.routines.some((routine) => routine.agentId === agentId && recent(routine.lastRunAt)) || state.chats.some((chat) => chat.agentId === agentId && chat.messages.at(-1)?.role === "user" && recent(chat.updatedAt, 30_000));
}

/** Grok's avatar dot (ai/add.png): on the face's lower right, green while the tutor works, grey otherwise — the stage's only word on state. */
function PresenceDot({ busy, className }: { busy: boolean; className?: string }) {
  return <span role="img" aria-label={busy ? "Pracuje teraz" : "Bez zadania"} className={cn("absolute size-3.5 rounded-full ring-[3px] ring-white [html[data-dashboard-theme=dark]_&]:ring-[#111111]", busy ? "bg-[#22c55e]" : "bg-smoke", className)} />;
}

/* ── Praca: what the tutors did (dub's Events table) ─────────────────────── */

/** One thing a tutor did, from data already kept: a practice it prepared, a change it proposed, a note it saved. */
type Work = {
  id: string;
  agentId: string;
  at: string;
  what: string;
  /** Where the row opens: the practice, the roadmap, the memory — or the conversation it came from. */
  href: string;
  chatId?: string;
  stan: { kind: "score"; label: string } | { kind: "running" } | { kind: "approved" } | { kind: "declined" } | { kind: "saved" } | { kind: "pending" };
};

const PREPARED: Record<string, string> = { review: "Przygotował powtórkę", test: "Przygotował sprawdzian", learning: "Przygotował trening" };

/** Everything the tutors did for this profile, newest first: the practices they built in chat or on a routine, the roadmap changes they proposed and the notes they kept. */
function workOf(state: DashboardState, profileId: string): Work[] {
  const items: Work[] = [];
  const madeIn = new Map<string, Chat>();
  for (const chat of state.chats) {
    if (!inProfile(chat, profileId)) continue;
    for (const message of chat.messages) {
      for (const { id, action, state: answer } of message.actions ?? []) {
      if (action.type === "create_practice") {
        if (action.practiceId) madeIn.set(action.practiceId, chat);
        continue;
      }
      if (action.type === "remember") {
        // Only a note the student allowed was saved; one waiting for "Zezwól" is answered in its conversation.
        if (answer !== "done" || action.failed) continue;
        items.push({ id: `${message.id}:${id}`, agentId: chat.agentId, at: message.at, what: `Zapisał w pamięci: ${action.text}`, href: "/dashboard/tutor/memory", chatId: chat.id, stan: { kind: "saved" } });
        continue;
      }
      const change = planTitle(action);
      if (!change) continue;
      const stan: Work["stan"] = answer === "pending" ? { kind: "pending" } : answer === "declined" ? { kind: "declined" } : { kind: "approved" };
      items.push({ id: `${message.id}:${id}`, agentId: chat.agentId, at: message.at, what: `Zaproponował zmianę: ${change}`, href: stan.kind === "pending" ? `/dashboard/tutor/chat/${chat.id}` : "/dashboard/roadmap", chatId: chat.id, stan });
      }
    }
  }
  for (const practice of state.practices) {
    if (practice.profileId !== profileId || (practice.origin !== "ai" && practice.origin !== "routine")) continue;
    const chat = madeIn.get(practice.id);
    // A routine's practice names its routine in `reason` ("Rutyna „…”"); the routine names its tutor.
    const routine = practice.origin === "routine" ? state.routines.find((candidate) => practice.reason === `Rutyna „${candidate.title}”`) : undefined;
    const done = practice.status === "completed";
    const score = done ? scoreAnswers(practice.questionIds, practice.answers) : null;
    items.push({
      id: practice.id,
      agentId: chat?.agentId ?? routine?.agentId ?? "tutor",
      at: practice.createdAt,
      what: `${PREPARED[practice.mode] ?? PREPARED.learning}: ${practice.title}`,
      href: done ? `/dashboard/training/${practice.id}` : `/dashboard/training/session/${practice.id}`,
      chatId: chat?.id,
      stan: score ? { kind: "score", label: `${score.points}/${score.max} pkt` } : { kind: "running" },
    });
  }
  // The notes Korepetytor AI keeps by itself from the student's results — the two latest, since they are refreshed after every session and would bury the rest.
  for (const item of state.memory.filter((entry) => entry.source === "auto").sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).slice(0, 2)) {
    items.push({ id: item.id, agentId: "tutor", at: item.updatedAt, what: `Zapisał w pamięci: ${item.text.replace(/\.$/, "")}`, href: "/dashboard/tutor/memory", stan: { kind: "saved" } });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

const WORK_DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short" });
const WORK_TIME = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });

/** "Dziś, 18:00", "Wczoraj, 9:15", "12 paź, 18:00" — dub's Date column. */
function workWhen(iso: string, now = new Date()) {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const day = date.toDateString() === now.toDateString() ? "Dziś" : date.toDateString() === yesterday.toDateString() ? "Wczoraj" : WORK_DAY.format(date);
  return `${day}, ${WORK_TIME.format(date)}`;
}

/** The Stan cell: the score, where it stands, or a change waiting for the student's answer. */
function WorkState({ stan }: { stan: Work["stan"] }) {
  switch (stan.kind) {
    case "score":
      return <Badge tone="neutral" className="tabular-nums">{stan.label}</Badge>;
    case "running":
      return <Badge tone="amber">W toku</Badge>;
    case "approved":
      return <Badge tone="green">Zatwierdzone</Badge>;
    case "declined":
      return <Badge>Odrzucone</Badge>;
    case "saved":
      return <Badge>Zapisane</Badge>;
    case "pending":
      // The row opens the conversation, where the permission pane waits (AI-core item 0).
      return <Badge tone="blue">Czeka na Ciebie</Badge>;
  }
}

const WORK_GRID = "grid-cols-[minmax(0,1fr)_auto_40px] md:grid-cols-[150px_190px_minmax(0,1fr)_auto_40px]";
/** One tutor's own page: no Korepetytor column, it would say the same name on every row. */
const WORK_GRID_ONE = "grid-cols-[minmax(0,1fr)_auto_40px] md:grid-cols-[150px_minmax(0,1fr)_auto_40px]";

/** A row's ⋯: open what it made, or the conversation it came from. */
function WorkMenu({ item }: { item: Work }) {
  const router = useDashboardRouter();
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Opcje"
      className="w-52 p-1"
      trigger={(props) => (
        <button type="button" {...props} aria-label="Opcje" className={cn("relative z-10 grid size-8 place-items-center rounded-lg text-fog outline-none transition-[opacity,background-color,color] hover:bg-paper-mist hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50", open ? "opacity-100" : "sm:opacity-0 sm:group-hover:opacity-100")}>
          <EllipsisVertical className="size-4" aria-hidden />
        </button>
      )}
    >
      <div role="menu">
        <MenuItem icon={ChevronRight} onClick={() => { setOpen(false); router.push(item.href); }}>
          Otwórz
        </MenuItem>
        {item.chatId ? (
          <MenuItem icon={MessageSquare} onClick={() => { setOpen(false); router.push(`/dashboard/tutor/chat/${item.chatId}`); }}>
            Pokaż rozmowę
          </MenuItem>
        ) : null}
      </div>
    </Popover>
  );
}

/** dub's Events table header: plain labels on a hairline, the date first with its sort mark. */
function WorkHead({ one = false }: { one?: boolean }) {
  return (
    <div className={cn("grid items-center border-b border-ash text-sm text-charcoal", one ? WORK_GRID_ONE : WORK_GRID)}>
      <span className="hidden items-center gap-1 px-4 py-2.5 md:flex">
        Kiedy
        <ChevronsUpDown className="size-3.5 text-silver" strokeWidth={2} aria-hidden />
      </span>
      {one ? null : <span className="hidden px-4 py-2.5 md:block">Korepetytor</span>}
      <span className="px-4 py-2.5">Co zrobił</span>
      <span className="px-4 py-2.5">Stan</span>
      <span />
    </div>
  );
}

/**
 * Praca — the "works just like you" proof (Grok Bot, ai/second.png) as dub's
 * Events table (dashboardScreens/activity.png), filled from what is already
 * kept: when, which tutor, what it did, where it stands; a row opens what it
 * made. Six rows, then Materiały. Nothing yet: dub's own empty block — rows
 * fading under the blur, a hairline tile, one line and an outline button.
 */
function TutorWork({ agentId, title = "Praca" }: { agentId?: string; title?: string }) {
  const { state, profile } = useStudy();
  const [filters, setFilters] = useState<string[]>([]);
  const all = useMemo(() => workOf(state, profile.id), [state, profile.id]);
  const team = [{ id: "tutor", name: "Korepetytor AI" }, ...state.agents.map((agent) => ({ id: agent.id, name: agent.name }))];
  const picked = filters.map((key) => key.split(":")[1]);
  const rows = all.filter((item) => (agentId ? item.agentId === agentId : !picked.length || picked.includes(item.agentId)));
  const nameOf = (id: string) => team.find((member) => member.id === id)?.name ?? "Korepetytor AI";

  return (
    <section aria-labelledby={`work-${agentId ?? "all"}`} className="flex flex-col gap-4">
      <SectionTitle
        id={`work-${agentId ?? "all"}`}
        action={
          <span className="flex items-center gap-4">
            {/* dub's toolbar on the table's top line: the filter, then the way to everything. */}
            {!agentId && all.length && team.length > 1 ? <FilterMenu icon={ListFilter} groups={[{ label: "Korepetytor", options: team.map((member) => ({ value: member.id, label: member.name })) }]} value={filters} onChange={setFilters} /> : null}
            {rows.length > 6 ? (
              <Link href="/dashboard/tutor/materials" className="rounded-md text-sm font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                Zobacz wszystkie
              </Link>
            ) : null}
          </span>
        }
      >
        {title}
      </SectionTitle>
      <div className="overflow-hidden rounded-xl border border-ash bg-white">
        <WorkHead one={!!agentId} />
        {rows.length ? (
          <ul>
            {rows.slice(0, 6).map((item) => {
              const agent = state.agents.find((candidate) => candidate.id === item.agentId) ?? null;
              return (
                <li key={item.id} className={cn("group relative grid items-center border-b border-ash/70 text-sm transition-colors last:border-b-0 hover:bg-canvas-muted", agentId ? WORK_GRID_ONE : WORK_GRID)}>
                  <Link href={item.href} aria-label={item.what} className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50" />
                  <span className="hidden truncate px-4 py-3 tabular-nums text-steel md:block">{workWhen(item.at)}</span>
                  <span className={cn("hidden min-w-0 items-center gap-2 px-4 py-3", !agentId && "md:flex")}>
                    <AgentFace agent={agent} size={20} still />
                    <span className="truncate text-charcoal">{nameOf(item.agentId)}</span>
                  </span>
                  <span className="min-w-0 px-4 py-3">
                    <span className="block truncate text-charcoal">{item.what}</span>
                    <span className="block truncate text-xs text-fog md:hidden">
                      {agentId ? workWhen(item.at) : `${nameOf(item.agentId)} · ${workWhen(item.at)}`}
                    </span>
                  </span>
                  <span className="px-4 py-3">
                    <WorkState stan={item.stan} />
                  </span>
                  <span className="pr-2">
                    <WorkMenu item={item} />
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <WorkEmpty />
        )}
      </div>
    </section>
  );
}

/** dub's "Real-time Events Stream" empty block: sample rows fading under a blur, a hairline tile, the title, one line, one outline button. */
function WorkEmpty() {
  const ghost = ["Przygotował trening: Procenty", "Zaproponował zmianę: Najpierw: Funkcja liniowa", "Zapisał w pamięci: myli punkty procentowe"];
  return (
    <div className="relative">
      <ul aria-hidden className="pointer-events-none select-none blur-[1.5px] [mask-image:linear-gradient(black,transparent)]">
        {ghost.map((what, index) => (
          <li key={what} className={cn("grid items-center border-b border-ash/70 text-sm text-fog", WORK_GRID)}>
            <span className="hidden px-4 py-3 md:block">Dziś, {18 - index}:00</span>
            <span className="hidden items-center gap-2 px-4 py-3 md:flex">
              <AgentFace size={20} still snapshot />
              Korepetytor AI
            </span>
            <span className="truncate px-4 py-3">{what}</span>
            <span className="px-4 py-3">
              <Badge>{["9/10", "Zatwierdzone", "Zapisane"][index]}</Badge>
            </span>
            <span />
          </li>
        ))}
      </ul>
      <div className="flex flex-col items-center px-6 pb-10 pt-2 text-center">
        <span className="grid size-16 place-items-center rounded-2xl border border-ash bg-white shadow-sm [html[data-dashboard-theme=dark]_&]:bg-transparent">
          <AlignCenter className="size-6 text-charcoal" strokeWidth={1.75} aria-hidden />
        </span>
        <p className="mt-5 text-base font-semibold text-charcoal">Tu zobaczysz pracę korepetytorów</p>
        <p className="mt-2 max-w-sm text-pretty text-sm text-steel">Dodaj rutynę, a korepetytor sam przygotuje trening o wybranej porze.</p>
        {ROUTINES_SOON ? null : (
          <ButtonLink href="/dashboard/tutor/routines" variant="secondary" className="mt-5">
            Nowa rutyna
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

/**
 * Korepetytorzy — the whole team on one stage, each face in its own light,
 * awake, at work (a routine is running) or waiting; a face opens that
 * tutor's page. Under it, quietly, the ways to grow the team: the templates
 * as one-line rows (the one that fits what the student did lately first)
 * and a tutor of one's own from scratch.
 */
export function AgentsView({ startNew = false }: { startNew?: boolean }) {
  const { notify } = useDashboard();
  const { state, profile, stats } = useStudy();
  const [building, setBuilding] = useState<TutorTemplate | true | null>(startNew ? true : null);
  const team: Array<{ id: string; name: string; agent: Agent | null }> = [{ id: "tutor", name: "Korepetytor AI", agent: null }, ...state.agents.map((agent) => ({ id: agent.id, name: agent.name, agent }))];
  // The template that fits what the student did lately leads, marked "Polecany".
  const suggested = recommendTutor(state, profile, stats)?.template.name;
  const unused = TUTOR_TEMPLATES.filter((template) => !state.agents.some((agent) => agent.name === template.name)).sort((a, b) => Number(b.name === suggested) - Number(a.name === suggested));

  const limits = PLAN_LIMITS[state.plan];
  const full = state.agents.length >= limits.tutors;
  const fullTitle = full ? `Plan ${limits.name} mieści ${plural(limits.tutors, "korepetytora", "korepetytorów", "korepetytorów")}` : undefined;

  const add = (template: TutorTemplate) => {
    const { name, face, color, purpose, permissions, tone } = template;
    createAgent({ name, face, color, purpose, permissions, tone });
    notify(`„${name}” dołącza do zespołu.`);
  };

  return (
    <PageContent
      title="Korepetytorzy"
      wide
      controls={
        <Button variant="glass" icon={Plus} onClick={() => setBuilding(true)} disabled={full} title={fullTitle}>
          Nowy korepetytor
        </Button>
      }
    >
      <div className="flex flex-col gap-10">
        <section aria-label="Twój zespół" className="relative overflow-hidden rounded-largecards border border-ash bg-white">
          <Frost tint={AI_TINT} />
          {/* Grok's "Give each Bot a job": large faces at staggered heights, each over a plate with its name and job; the state is only the dot on the face. One tutor gets a stage its own size. */}
          <ul className={cn("relative flex flex-wrap items-start justify-center gap-x-14 gap-y-10 px-6 sm:gap-x-20", team.length > 1 ? "pb-14 pt-12" : "pb-8 pt-9")}>
            {team.map((member, index) => {
              const mood = faceState(state, member.id);
              const busy = busyNow(state, member.id);
              return (
                <li key={member.id} className={cn("motion-safe:animate-rise [--offset:8px]", team.length > 1 && index % 2 === 1 && "sm:mt-16", team.length > 2 && index % 3 === 2 && "sm:mt-8")} style={{ animationDelay: `${index * 50}ms` }}>
                  <Link href={`/dashboard/tutor/agents/${member.id}`} aria-label={`${member.name} — ustawienia`} className="group flex flex-col items-center gap-4 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-black/50">
                    <span className="relative grid place-items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1 motion-reduce:transition-none">
                      <GroundShadow faint={mood === "sleeping"} />
                      <AgentFace agent={member.agent} size={index === 0 ? 96 : 88} state={busy ? "working" : mood === "sleeping" ? "sleeping" : "default"} interactive seed={index / 7} />
                      <PresenceDot busy={busy} className="bottom-1.5 right-1.5" />
                    </span>
                    <Nameplate name={member.name} job={member.agent?.purpose ?? "Twój główny korepetytor"} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <TutorWork />

        <section aria-labelledby="grow" className="@container flex flex-col gap-4">
          <SectionTitle id="grow">Dodaj do zespołu</SectionTitle>
          <ul className="flex flex-col gap-2">
            {unused.map((template, index) => {
              const picked = template.name === suggested;
              return (
                <li key={template.name} className="flex items-center gap-3 rounded-xl border border-ash bg-white px-4 py-3">
                  <span className="grid size-10 shrink-0 place-items-center">
                    <AgentFace type={template.face} color={template.color} size={32} interactive seed={index / 4} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold text-charcoal">{template.name}</span>
                      {picked ? <Suggested /> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-fog">{template.purpose}</span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setBuilding(template)} disabled={full} title={fullTitle} className="hidden sm:inline-flex">
                    Dostosuj
                  </Button>
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => add(template)} disabled={full} title={fullTitle}>
                    Dodaj
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {building && !full ? <AgentBuilder key={building === true ? "new" : building.name} template={building === true ? null : building} onClose={() => setBuilding(null)} /> : null}
    </PageContent>
  );
}

/**
 * One tutor's own page, opened from its card: who it is in its own light,
 * then what can be set — its look and name, its job, its voice and what it
 * may do — saved as you go, and beside it its conversations and routines.
 * Korepetytor AI's page sets the voice and habits all tutors start from.
 */
export function AgentDetailView({ id }: { id: string }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const { state, profile } = useStudy();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const main = id === "tutor";
  const agent = main ? null : (state.agents.find((candidate) => candidate.id === id) ?? null);
  const ai = state.settings.ai;

  if (!main && !agent) {
    return (
      <PageContent title="Korepetytor">
        <EmptyState title="Nie ma takiego korepetytora" description="Mógł zostać usunięty." card={() => <GhostCard icon={UsersRound} />} actions={<ButtonLink href="/dashboard/tutor/agents">Korepetytorzy</ButtonLink>} />
      </PageContent>
    );
  }

  const name = agent?.name ?? "Korepetytor AI";
  const color = faceColor(agent);
  const mood = faceState(state, id);
  const chats = state.chats.filter((chat) => chat.agentId === id && inProfile(chat, profile.id) && !chat.context).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const routines = state.routines.filter((routine) => routine.agentId === id && routine.profileId === profile.id);
  const chatHref = main ? "/dashboard/tutor" : `/dashboard/tutor?agent=${id}`;

  return (
    <PageContent
      title={
        <span className="flex min-w-0 items-center gap-2">
          <Link href="/dashboard/tutor/agents" aria-label="Korepetytorzy" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-ash text-steel outline-none transition-colors hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <UsersRound className="size-4" strokeWidth={1.75} aria-hidden />
          </Link>
          <ChevronRight className="size-3.5 shrink-0 text-silver" aria-hidden />
          <span className="truncate">{name}</span>
        </span>
      }
      controls={
        <ButtonLink href={chatHref} icon={MessageSquare}>
          Napisz
        </ButtonLink>
      }
    >
      <section className="grid grid-cols-1 overflow-hidden rounded-largecards border border-ash bg-white sm:grid-cols-[minmax(0,1fr)_280px]">
        <div className="p-6 sm:p-8">
          <AgentFace agent={agent} size={64} state={mood} interactive className="mb-4 sm:hidden" />
          <StatePill mood={mood} />
          <h2 className="mt-3 text-balance text-[28px] font-medium leading-9 tracking-[-0.02em] text-charcoal">{name}</h2>
          <p className="mt-1 max-w-xl text-pretty text-[15px] text-steel">{agent?.purpose ?? "Potrafi wszystko, co pozostali: tłumaczy, układa treningi, czyta roadmapę i omawia symulacje."}</p>
          {agent ? (
            <Button className="mt-5" variant="secondary" size="sm" icon={PencilLine} onClick={() => setEditing(true)}>
              Wygląd i imię
            </Button>
          ) : null}
        </div>
        <div className="relative hidden place-items-center sm:grid">
          <Frost tint={color} from="right" />
          <span className={cn("relative grid size-36 place-items-center rounded-[28px]", GLASS)}>
            <AgentFace agent={agent} size={84} state={mood} interactive />
          </span>
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="agent-voice">
            <h3 id="agent-voice" className="text-base font-semibold text-charcoal">
              Jak pracuje
            </h3>
            <Card className="mt-3 overflow-hidden">
              {agent ? <PurposeRow agent={agent} /> : null}
              <SettingRow title="Głos" detail={agent ? "Bez wyboru mówi jak Korepetytor AI." : "Tak mówią wszyscy korepetytorzy bez własnego głosu."}>
                {agent ? (
                  <Segmented key={`tone-${agent.id}`} label="Głos" defaultValue={agent.tone ?? "inherit"} onChange={(value) => updateAgent(agent.id, { tone: value === "inherit" ? undefined : (value as AiTone) })} options={[{ value: "inherit", label: "Domyślny" }, ...TONES.map((entry) => ({ value: entry.value, label: entry.title }))]} />
                ) : (
                  <Segmented label="Głos" defaultValue={ai.tone} onChange={(tone) => updateAiSettings({ tone: tone as AiTone })} options={TONES.map((entry) => ({ value: entry.value, label: entry.title }))} />
                )}
              </SettingRow>
              {main ? (
                <>
                  <RememberedChoices choices={ai.permissions} />
                  <SettingRow title="Proponuje kolejne kroki" detail="Podpowiedzi pod odpowiedzią.">
                    <Toggle label="Proponuje kolejne kroki" checked={ai.proactive} onChange={(proactive) => updateAiSettings({ proactive })} />
                  </SettingRow>
                  <SettingRow title="Historia nauki" detail="Wyniki i błędy, nigdy Twoje odpowiedzi.">
                    <Segmented
                      label="Historia nauki"
                      defaultValue={ai.historyAccess}
                      onChange={(historyAccess) => updateAiSettings({ historyAccess: historyAccess as "ask" | "allow" | "deny" })}
                      options={[
                        { value: "ask", label: "Pytaj" },
                        { value: "allow", label: "Zawsze" },
                        { value: "deny", label: "Nigdy" },
                      ]}
                    />
                  </SettingRow>
                </>
              ) : null}
            </Card>
          </section>

          <TutorWork agentId={id} />

          <section aria-labelledby="agent-permissions">
            <h3 id="agent-permissions" className="text-base font-semibold text-charcoal">
              Uprawnienia
            </h3>
            <ul className="mt-3 overflow-hidden rounded-cards border border-ash bg-white">
              {PERMISSIONS.map((entry) => {
                const on = !agent || agent.permissions.includes(entry.key);
                const last = !!agent && on && agent.permissions.length === 1;
                return (
                  <li key={entry.key} className="flex items-center gap-3 border-b border-ash/70 px-5 py-3.5 last:border-b-0">
                    <entry.icon className={cn("size-4 shrink-0 transition-colors", on ? "text-charcoal" : "text-silver")} strokeWidth={1.75} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-charcoal">{entry.label}</span>
                      <span className="block text-[13px] text-fog">{entry.detail}</span>
                    </span>
                    {agent ? <Toggle label={entry.label} checked={on} disabled={last} onChange={(next) => updateAgent(agent.id, { permissions: next ? [...agent.permissions, entry.key] : agent.permissions.filter((candidate) => candidate !== entry.key) })} /> : <Check className="size-4 text-vivid-green" strokeWidth={2.25} aria-label="Zawsze" />}
                  </li>
                );
              })}
            </ul>
          </section>

          {agent ? (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-cards border border-ash bg-white px-5 py-4">
              <div>
                <p className="text-sm font-medium text-charcoal">Usuń korepetytora</p>
                <p className="mt-0.5 text-[13px] text-steel">Rozmowy zostaną, rutyny przejdą do Korepetytora AI.</p>
              </div>
              <Button variant="danger" size="sm" icon={Trash2} onClick={() => setRemoving(true)}>
                Usuń
              </Button>
            </section>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="agent-chats">
            <h3 id="agent-chats" className="text-base font-semibold text-charcoal">
              Rozmowy
            </h3>
            <div className="mt-3 overflow-hidden rounded-cards border border-ash bg-white">
              {chats.length ? (
                <ul>
                  {chats.slice(0, 6).map((chat) => (
                    <li key={chat.id} className="border-b border-ash/70 last:border-b-0">
                      <Link href={`/dashboard/tutor/chat/${chat.id}`} className="flex items-center gap-3 px-4 py-3 text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted">
                        <span className="min-w-0 flex-1 truncate text-charcoal">{chat.title}</span>
                        <span className="shrink-0 text-xs text-fog">{timeAgo(chat.updatedAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Link href={chatHref} className="flex flex-col gap-0.5 px-4 py-4 text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted">
                  <span className="text-charcoal">Zacznij pierwszą rozmowę</span>
                  <span className="text-[13px] text-fog">{name} czeka na pytanie.</span>
                </Link>
              )}
            </div>
          </section>
          {ROUTINES_SOON && !routines.length ? null : (
          <section aria-labelledby="agent-routines">
            <h3 id="agent-routines" className="text-base font-semibold text-charcoal">
              Rutyny
            </h3>
            <div className="mt-3 overflow-hidden rounded-cards border border-ash bg-white">
              {routines.length ? (
                <ul>
                  {routines.map((routine) => (
                    <li key={routine.id} className="flex items-center gap-3 border-b border-ash/70 px-4 py-3 last:border-b-0">
                      <AccentTile icon={ROUTINE_TYPE[routine.type].icon} accent={TYPE_ACCENT[routine.type]} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-charcoal">{routine.title}</span>
                        <span className="block truncate text-xs text-fog">{routine.active ? schedule(routine) : "Wstrzymana"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Link href="/dashboard/tutor/routines" className="flex flex-col gap-0.5 px-4 py-4 text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted">
                  <span className="text-charcoal">Daj mu stałą pracę</span>
                  <span className="text-[13px] text-fog">Np. trening po szkole albo niedzielną powtórkę.</span>
                </Link>
              )}
            </div>
          </section>
          )}
        </aside>
      </div>

      {editing && agent ? <AgentBuilder key={agent.id} editing={agent} template={null} onClose={() => setEditing(false)} /> : null}
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        title={`Usunąć korepetytora „${name}”?`}
        description="Jego rozmowy zostaną na liście, a rutyny przejdą do Korepetytora AI."
        confirmLabel="Usuń"
        danger
        onConfirm={() => {
          if (agent) deleteAgent(agent.id);
          setRemoving(false);
          notify("Usunięto korepetytora.");
          router.push("/dashboard/tutor/agents");
        }}
      />
    </PageContent>
  );
}

/** "Czym się zajmuje", edited in place and saved when the field is left. */
function PurposeRow({ agent }: { agent: Agent }) {
  const id = useId();
  const [value, setValue] = useState(agent.purpose);
  return (
    <div className="border-b border-ash/70 px-5 py-4">
      <label htmlFor={`${id}-purpose`} className="text-sm font-medium text-charcoal">
        Czym się zajmuje
      </label>
      <textarea
        id={`${id}-purpose`}
        rows={2}
        maxLength={200}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() && value.trim() !== agent.purpose) updateAgent(agent.id, { purpose: value.trim() });
        }}
        className={field({ size: "mt-2 w-full px-3 py-2 text-sm", className: "resize-none" })}
      />
    </div>
  );
}

/**
 * Grok Bot's "Create New Bot", then the job. Step one: the face large,
 * "Nazwij korepetytora" under it, the bodies and the swatches. Step two: what it
 * does, how it speaks and what it may do. Mounted fresh for each opening.
 */
function AgentBuilder({ onClose, editing, template }: { onClose: () => void; editing?: Agent | null; template: TutorTemplate | null }) {
  const id = useId();
  const { notify } = useDashboard();
  const [step, setStep] = useState<1 | 2>(1);
  const [face, setFace] = useState<BotAvatarType>((editing?.face as BotAvatarType) ?? template?.face ?? "hexagon");
  const [color, setColor] = useState<string | undefined>(editing ? editing.color : (template?.color ?? "#3b82f6"));
  const [name, setName] = useState(editing?.name ?? template?.name ?? "");
  const [purpose, setPurpose] = useState(editing?.purpose ?? template?.purpose ?? "");
  const [tone, setTone] = useState<AiTone | "inherit">(editing?.tone ?? template?.tone ?? "inherit");
  const [permissions, setPermissions] = useState<AgentPermission[]>(editing?.permissions ?? template?.permissions ?? ["explain"]);

  const save = () => {
    const data = { name: name.trim(), face, color, purpose: purpose.trim() || "Pomaga w nauce do egzaminu.", permissions, tone: tone === "inherit" ? undefined : tone };
    if (editing) updateAgent(editing.id, data);
    else createAgent(data);
    notify(editing ? "Zapisano zmiany." : `„${data.name}” dołącza do zespołu.`);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "Edytuj korepetytora" : "Nowy korepetytor"}
      description={step === 1 ? "Wygląd i imię" : "Praca, głos i uprawnienia"}
      footer={
        step === 1 ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Anuluj
            </Button>
            <Button onClick={() => setStep(2)} disabled={!name.trim()}>
              Dalej
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setStep(1)}>
              Wstecz
            </Button>
            <Button onClick={save} disabled={!name.trim() || !permissions.length}>
              {editing ? "Zapisz" : "Utwórz korepetytora"}
            </Button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div className="flex flex-col items-center">
          <div className="grid h-36 w-full place-items-center rounded-cards bg-canvas-muted">
            <AgentFace type={face} color={color} size={96} interactive key={`${face}-${color}`} />
          </div>
          <label htmlFor={`${id}-name`} className="sr-only">
            Imię korepetytora
          </label>
          <input id={`${id}-name`} autoFocus maxLength={32} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nazwij korepetytora" className={field({ size: "mt-4 h-11 w-full px-3 text-center text-[15px]" })} />
          <div role="radiogroup" aria-label="Kształt" className="mt-5 grid grid-cols-6 gap-1.5">
            {FACE_TYPES.map((type, index) => (
              <button key={type} type="button" role="radio" aria-checked={face === type} aria-label={type} onClick={() => setFace(type)} className={cn("grid size-11 place-items-center rounded-xl outline-none transition-[background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-black/50", face === type ? "bg-white shadow-subtle ring-2 ring-charcoal" : "hover:bg-canvas-muted")}>
                <AgentFace type={type} color={color} size={30} still seed={index / 18} />
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Kolor" className="mt-5 grid grid-cols-6 gap-2.5">
            {FACE_COLORS.map((swatch) => (
              <button
                key={swatch.label}
                type="button"
                role="radio"
                aria-checked={color === swatch.value}
                aria-label={swatch.label}
                title={swatch.label}
                onClick={() => setColor(swatch.value)}
                className={cn("size-7 rounded-full outline-none ring-offset-2 transition-shadow focus-visible:ring-2 focus-visible:ring-black/50", color === swatch.value ? "ring-2 ring-charcoal" : "ring-1 ring-black/10")}
                style={swatch.value ? { backgroundColor: swatch.value } : { backgroundImage: "conic-gradient(#60a5fa, #a78bfa, #f472b6, #fbbf24, #4ade80, #60a5fa)" }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3 rounded-cards border border-ash bg-canvas-muted p-3">
            <AgentFace type={face} color={color} size={36} still />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-charcoal">{name.trim()}</span>
          </div>
          <Field label="Czym się zajmuje" htmlFor={`${id}-purpose`}>
            <textarea id={`${id}-purpose`} rows={3} maxLength={200} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="np. Pilnuje matematyki i układa zadania z moich słabych tematów." className={field({ size: "w-full px-3 py-2 text-sm", className: "resize-none" })} />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium text-charcoal">Głos</p>
            <ToggleGroup<AiTone | "inherit"> stretch label="Głos korepetytora" value={tone} onChange={setTone} options={[{ value: "inherit", label: "Domyślny" }, ...TONES.map((entry) => ({ value: entry.value, label: entry.title }))]} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-charcoal">Uprawnienia</p>
            <ul className="overflow-hidden rounded-cards border border-ash">
              {PERMISSIONS.map((entry) => (
                <li key={entry.key} className="flex h-11 items-center gap-3 border-b border-ash/70 px-3 last:border-b-0">
                  <entry.icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm text-charcoal">{entry.label}</span>
                  <Toggle label={entry.label} checked={permissions.includes(entry.key)} onChange={(on) => setPermissions((current) => (on ? [...current, entry.key] : current.filter((candidate) => candidate !== entry.key)))} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/* ── Rutyny ──────────────────────────────────────────────────────────────── */

const WEEKDAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];
const ROUTINE_TYPE: Record<RoutineType, { label: string; detail: string; icon: IconComponent }> = {
  study: { label: "Nauka", detail: "Przygotowuje trening o wybranej porze", icon: Play },
  review: { label: "Powtórka", detail: "Analizuje słabe tematy i układa powtórkę", icon: Repeat },
  reminder: { label: "Przypomnienie", detail: "Przypomina o nauce, np. przed egzaminem", icon: CalendarClock },
};

type Recipe = { title: string; detail: string; type: RoutineType; days: number[]; time: string; minutes: number; beforeExamDays?: number };

/** Ready routines: the shapes students set up most, one click from running. */
const RECIPES: Recipe[] = [
  { title: "Trening po szkole", detail: "20 minut z tematów na kolejce", type: "study", days: [1, 3, 5], time: "18:00", minutes: 20 },
  { title: "Niedzielna powtórka", detail: "Wraca do błędów z całego tygodnia", type: "review", days: [7], time: "10:00", minutes: 20 },
  { title: "Tydzień przed egzaminem", detail: "Plan ostatniej prostej", type: "reminder", days: [], time: "09:00", minutes: 20, beforeExamDays: 7 },
];

const TYPE_ACCENT: Record<RoutineType, Accent> = { study: "blue", review: "green", reminder: "lavender" };
/** The same kinds as frost light: DESIGN.md's electric blue, vivid green and lavender. */
const TYPE_TINT: Record<RoutineType, string> = { study: "#2563eb", review: "#16a34a", reminder: "#7c3aed" };

type Schedule = Pick<Routine, "days" | "time" | "beforeExamDays">;

/** When a routine runs, drawn: the week with its days lit and the hour, or the one day before the exam. */
function When({ schedule: when, size = "md" }: { schedule: Schedule; size?: "md" | "lg" }) {
  const { profile } = useStudy();
  const cell = size === "lg" ? "h-7 w-8 text-[11px]" : "h-6 w-[26px] text-[11px]";
  if (when.beforeExamDays !== undefined) {
    const [year, month, day] = profile.examDate.split("-").map(Number);
    const date = new Date(year, month - 1, day - when.beforeExamDays);
    return (
      <span className="flex items-center gap-2 text-[13px] text-steel">
        <span className={cn("inline-flex items-center rounded-md bg-soft-violet px-2 font-medium tabular-nums text-[#6d28d9] [html[data-dashboard-theme=dark]_&]:text-lavender", size === "lg" ? "h-7 text-xs" : "h-6 text-xs")}>{formatDate(date.toISOString())}</span>
        {when.beforeExamDays} dni przed egzaminem · {when.time}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-[13px] text-steel">
      <span className="flex gap-0.5" aria-label={schedule(when)}>
        {WEEKDAYS.map((label, index) => (
          <span key={label} aria-hidden className={cn("grid place-items-center rounded-md font-medium transition-colors", cell, when.days.includes(index + 1) ? "bg-soft-blue text-deep-sapphire" : "bg-paper-mist text-silver")}>
            {label}
          </span>
        ))}
      </span>
      <span className="tabular-nums">{when.time}</span>
    </span>
  );
}

function schedule(routine: Schedule) {
  if (routine.beforeExamDays !== undefined) return `${routine.beforeExamDays} dni przed egzaminem · ${routine.time}`;
  if (routine.days.length === 7) return `Codziennie · ${routine.time}`;
  return `${routine.days.map((day) => WEEKDAYS[day - 1]).join(", ")} · ${routine.time}`;
}

/** "za 40 min", "za 3 godz.", "jutro", "za 4 dni". */
function untilLabel(at: Date, now = new Date()) {
  const minutes = Math.round((at.getTime() - now.getTime()) / 60_000);
  if (minutes < 60) return `za ${Math.max(1, minutes)} min`;
  if (minutes < 60 * 24 && at.getDate() === now.getDate()) return `za ${Math.round(minutes / 60)} godz.`;
  const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  return days === 1 ? "jutro" : `za ${days} dni`;
}

const WHEN_LONG = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long" });

const agentName = (state: DashboardState, agentId: string) => state.agents.find((agent) => agent.id === agentId)?.name ?? "Korepetytor AI";

/**
 * Rutyny — the tutors' standing work. Nothing set up: the ready routines
 * are the page, each one click away. Otherwise, first the next piece of
 * work in its tutor's light (what, when, how soon, run it now), then every
 * routine as a card with its week drawn, a dashed card to add one, and the
 * ready routines not yet taken. No usage meter: the plan's limit shows only
 * when it is reached.
 */
export function RoutinesView() {
  const { notify } = useDashboard();
  const { state, profile, stats } = useStudy();
  const [creating, setCreating] = useState<Recipe | true | null>(null);
  const [editing, setEditing] = useState<Routine | null>(null);
  const [removing, setRemoving] = useState<Routine | null>(null);
  const limits = PLAN_LIMITS[state.plan];
  // Coming soon: every plan sees the same preview, one sample under Twoje rutyny and the ready ones under it, never the Free lock.
  const routines = ROUTINES_SOON ? [sampleRoutine(RECIPES[0], 0, profile, true)] : state.routines.filter((routine) => routine.profileId === profile.id);
  const left = ROUTINES_SOON ? 1 : routinesLeft(state);
  const unused = RECIPES.filter((recipe) => !routines.some((routine) => routine.title === recipe.title));
  // The one to take first: the last week near the exam, the Sunday review once topics keep going wrong, otherwise after school.
  const suggested = daysToExam(profile) <= 21 ? "Tydzień przed egzaminem" : strengths(stats).weak.length >= 2 ? "Niedzielna powtórka" : "Trening po szkole";

  // One click: the recipe runs as it is, for the first subject and Korepetytor AI; "Dostosuj" opens it to change first.
  const enable = (recipe: Recipe) => {
    const created = createRoutine({ type: recipe.type, title: recipe.title, days: recipe.days, time: recipe.time, beforeExamDays: recipe.beforeExamDays, subject: profile.subjects[0], minutes: recipe.minutes, agentId: "tutor", active: true });
    notify(created ? `Włączono „${recipe.title}”.` : "Limit rutyn w Twoim planie jest wykorzystany.", created ? undefined : "error");
  };

  // Beside one's own routines the ready ones are a quiet list, one row each; on their own (nothing set
  // up yet, or the locked preview) they are the page's cards. The grid answers to the width it is given.
  const recipes = (locked = false, rows = false) =>
    rows ? (
      <ul className="flex flex-col gap-2">
        {unused.map((recipe) => {
          const type = ROUTINE_TYPE[recipe.type];
          return (
            <li key={recipe.title} className="flex items-center gap-3 rounded-xl border border-ash bg-white px-4 py-3">
              <AccentTile icon={type.icon} accent={TYPE_ACCENT[recipe.type]} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold text-charcoal">{recipe.title}</span>
                  {recipe.title === suggested ? <Suggested>Polecana</Suggested> : null}
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-fog">
                  {recipe.detail} · {schedule(recipe)}
                </span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setCreating(recipe)} disabled={!left} className="hidden sm:inline-flex">
                Dostosuj
              </Button>
              <Button size="sm" variant="secondary" onClick={() => enable(recipe)} disabled={!left}>
                Włącz
              </Button>
            </li>
          );
        })}
      </ul>
    ) : (
      <div className="@container">
        <ul className="grid grid-cols-1 gap-3 @3xl:grid-cols-3">
          {(locked ? RECIPES : unused).map((recipe) => {
            const type = ROUTINE_TYPE[recipe.type];
            return (
              <li key={recipe.title} className="flex flex-col rounded-largecards border border-ash bg-white p-5">
                <span className="flex items-start justify-between">
                  <AccentTile icon={type.icon} accent={TYPE_ACCENT[recipe.type]} />
                  {!locked && recipe.title === suggested ? <Suggested>Polecana</Suggested> : null}
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-charcoal">{recipe.title}</h3>
                <p className="mt-0.5 text-[13px] text-steel">{recipe.detail}</p>
                <div className="mt-4">
                  <When schedule={recipe} />
                </div>
                {locked ? null : (
                  <div className="mt-5 flex items-center gap-1.5">
                    <Button size="sm" variant={!routines.length && recipe.title === suggested ? "primary" : "secondary"} onClick={() => enable(recipe)} disabled={!left}>
                      Włącz
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setCreating(recipe)} disabled={!left}>
                      Dostosuj
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );

  if (!limits.routines && !ROUTINES_SOON) {
    return (
      <RoutinesFrame title="Rutyny" wide>
        {recipes(true)}
        <ProGate
          className="mt-6"
          title="Rutyny"
          description="Korepetytor sam przygotuje trening, powtórkę albo przypomnienie o wybranej porze."
          preview={
            // Switched off and dimmed as one row, so the sample never reads as the student's own routines.
            <div className="@container opacity-60 [&_.opacity-55]:opacity-100">
              <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-3">
                {RECIPES.slice(0, 3).map((recipe, index) => (
                  <RoutineCard key={recipe.title} routine={sampleRoutine(recipe, index, profile, false)} index={index} onEdit={noop} onRemove={noop} />
                ))}
              </ul>
            </div>
          }
        />
      </RoutinesFrame>
    );
  }

  const upcoming = routines
    .filter((routine) => routine.active)
    .map((routine) => ({ routine, at: nextDue(routine, profile) }))
    .filter((entry): entry is { routine: Routine; at: Date } => !!entry.at)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];

  return (
    <RoutinesFrame
      title="Rutyny"
      info="Nauka o stałych porach: w wybrane dni czeka gotowy trening, powtórka albo przypomnienie."
      wide
      controls={
        <Button icon={Plus} variant="glass" onClick={() => setCreating(true)} disabled={!left} title={left ? undefined : `Plan ${limits.name} mieści ${plural(limits.routines, "rutynę", "rutyny", "rutyn")}`}>
          Nowa rutyna
        </Button>
      }
    >
      {routines.length ? (
        <div className="flex flex-col gap-10">
          <NextRun entry={upcoming ?? null} />

          <section aria-labelledby="routines-own" className="@container flex flex-col gap-4">
            <SectionTitle id="routines-own">Twoje rutyny</SectionTitle>
            <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
              {routines.map((routine, index) => (
                <RoutineCard key={routine.id} routine={routine} index={index} onEdit={() => setEditing(routine)} onRemove={() => setRemoving(routine)} />
              ))}
              <li>
                {left ? (
                  <button type="button" onClick={() => setCreating(true)} className="group flex h-full min-h-48 w-full items-center justify-center rounded-largecards border border-dashed border-smoke outline-none transition-colors hover:border-pebble hover:bg-canvas-muted/60 hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                    <span className={buttonClass("glass", "sm")}>
                      <Plus className="size-4" strokeWidth={1.75} aria-hidden />
                      Nowa rutyna
                    </span>
                  </button>
                ) : (
                  <div className="flex h-full min-h-48 flex-col items-center justify-center gap-1 rounded-largecards border border-dashed border-smoke px-6 text-center">
                    <p className="text-sm font-medium text-charcoal">Wszystkie miejsca zajęte</p>
                    <p className="text-[13px] text-steel">
                      {nextPlan(state.plan) ? (
                        <>
                          Więcej rutyn w planie{" "}
                          <Link href={`/dashboard/settings/upgrade?plan=${nextPlan(state.plan)}`} className="font-medium text-charcoal underline decoration-ash underline-offset-4 hover:decoration-charcoal">
                            {PLAN_LIMITS[nextPlan(state.plan)!].name}
                          </Link>
                          .
                        </>
                      ) : (
                        "Wyłącz albo usuń jedną, aby dodać nową."
                      )}
                    </p>
                  </div>
                )}
              </li>
            </ul>
          </section>

          {unused.length ? (
            <section aria-labelledby="routines-ready" className="flex flex-col gap-4">
              <SectionTitle id="routines-ready">Gotowe rutyny</SectionTitle>
              {recipes(false, true)}
            </section>
          ) : null}
        </div>
      ) : (
        // Nothing set up yet: the ready routines are the page, one click each.
        <div className="mx-auto max-w-5xl py-6 sm:py-10">
          <div className="text-center">
            <h2 className="text-balance text-[28px] font-medium leading-9 tracking-[-0.02em] text-charcoal">Niech nauka dzieje się sama</h2>
            <p className="mt-2 text-[15px] text-steel">Wybierz rutynę — korepetytor przygotuje resztę o wybranej porze.</p>
          </div>
          <div className="mt-8 motion-safe:animate-rise [--offset:6px]">{recipes()}</div>
          <p className="mt-6 text-center text-sm text-steel">
            Albo{" "}
            <button type="button" onClick={() => setCreating(true)} className="rounded-sm font-medium text-charcoal underline decoration-smoke underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              ułóż własną
            </button>
          </p>
        </div>
      )}
      {creating || editing ? <RoutineDialog key={editing?.id ?? (creating === true ? "new" : creating?.title)} recipe={creating && creating !== true ? creating : null} editing={editing} onClose={() => { setCreating(null); setEditing(null); }} /> : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Usunąć rutynę „${removing?.title}”?`}
        description="Przygotowane już treningi zostaną w historii."
        confirmLabel="Usuń"
        danger
        onConfirm={() => {
          if (removing) deleteRoutine(removing.id);
          setRemoving(null);
          notify("Usunięto rutynę.");
        }}
      />
    </RoutinesFrame>
  );
}

/**
 * Rutyny's page frame. While routines are coming soon (ROUTINES_SOON) the page stays underneath as a preview,
 * whole but inert — nothing in it can be clicked, focused or selected — on the locked-preview grey tint (Pamięć
 * AI's), with one card over it: "Wkrótce", what is coming and one line. The header loses "Nowa rutyna".
 */
function RoutinesFrame({ controls, children, ...props }: React.ComponentProps<typeof PageContent>) {
  if (!ROUTINES_SOON)
    return (
      <PageContent controls={controls} {...props}>
        {children}
      </PageContent>
    );
  return (
    <PageContent {...props}>
      <section aria-labelledby="routines-soon" className="relative">
        <div aria-hidden inert className="relative isolate max-h-[800px] select-none overflow-hidden rounded-largecards bg-paper-mist/60 p-3 sm:p-4 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.02)]">
          <div className="pointer-events-none opacity-50">{children}</div>
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[40%] rounded-b-largecards bg-gradient-to-b from-transparent to-white" />
        </div>
        <div className="absolute inset-x-0 top-[120px] flex justify-center px-4">
          <Card className="flex max-w-sm flex-col items-center px-6 py-7 text-center shadow-[0_1px_2px_rgb(0_0_0/0.05),0_18px_40px_-20px_rgb(0_0_0/0.25)] [html[data-dashboard-theme=dark]_&]:shadow-none">
            <Chip className="font-medium text-charcoal">Wkrótce</Chip>
            <h2 id="routines-soon" className="mt-3 text-base font-semibold text-charcoal">
              Rutyny są w drodze
            </h2>
            <p className="mt-2 text-pretty text-sm leading-5 text-steel">Korepetytor AI sam przygotuje treningi według Twojego planu.</p>
          </Card>
        </div>
      </section>
    </PageContent>
  );
}

/**
 * The next piece of work, as dub sets its referral card (image copy 7):
 * the facts on the left — what, the day and hour, how soon, for which
 * subject and by whom, and "Uruchom teraz" — and the tutor at work on the
 * right, in its own light.
 */
function NextRun({ entry }: { entry: { routine: Routine; at: Date } | null }) {
  const { notify } = useDashboard();
  const { state } = useStudy();
  const agent = entry ? (state.agents.find((candidate) => candidate.id === entry.routine.agentId) ?? null) : null;
  // The frost takes the kind of work, as the routine's own tile does: study blue, review green, a reminder lavender.
  const tint = entry ? TYPE_TINT[entry.routine.type] : AI_TINT;
  return (
    <section aria-label="Następna praca" className="grid grid-cols-1 overflow-hidden rounded-largecards border border-ash bg-white sm:grid-cols-[minmax(0,1fr)_280px]">
      <div className="p-6 sm:p-7">
        {entry ? (
          <>
            <p className="flex items-center gap-2 text-[13px] text-steel">
              Następna praca
              <span className="rounded-full bg-soft-blue px-2 py-0.5 text-xs font-medium text-deep-sapphire">{untilLabel(entry.at)}</span>
            </p>
            <h2 className="mt-2 text-balance text-2xl font-medium tracking-[-0.01em] text-charcoal">{entry.routine.title}</h2>
            <p className="mt-1 text-[15px] text-steel first-letter:uppercase">
              {WHEN_LONG.format(entry.at)} · {entry.routine.time}
            </p>
            <p className="mt-4 text-[13px] text-fog">{[ROUTINE_TYPE[entry.routine.type].label, SUBJECT_DATA[entry.routine.subject].name, entry.routine.type === "study" ? `${entry.routine.minutes} min` : null, agentName(state, entry.routine.agentId)].filter(Boolean).join(" · ")}</p>
            <Button
              className="mt-5"
              variant="secondary"
              size="sm"
              icon={Play}
              onClick={() => {
                runRoutine(entry.routine.id);
                notify(entry.routine.type === "reminder" ? "Przypomnienie dodane do ostatniej pracy." : "Gotowe — trening czeka w Trening › Polecane.");
              }}
            >
              Uruchom teraz
            </Button>
          </>
        ) : (
          <>
            <p className="text-[13px] text-steel">Następna praca</p>
            <h2 className="mt-2 text-2xl font-medium tracking-[-0.01em] text-charcoal">Wszystko wstrzymane</h2>
            <p className="mt-1 text-[15px] text-steel">Włącz rutynę, a korepetytor wróci do pracy.</p>
          </>
        )}
      </div>
      <div className="relative hidden place-items-center sm:grid">
        <Frost tint={tint} from="right" />
        <span className="relative grid place-items-center">
          <GroundShadow faint={!entry} />
          <AgentFace agent={agent} size={84} state={entry ? "working" : "sleeping"} />
        </span>
      </div>
    </section>
  );
}

/** One routine as a card: its kind, name and facts, the switch; its week drawn; when it runs next, when it last ran, and what to do with it. */
function RoutineCard({ routine, index, onEdit, onRemove }: { routine: Routine; index: number; onEdit: () => void; onRemove: () => void }) {
  const { notify } = useDashboard();
  const { state, profile } = useStudy();
  const [history, setHistory] = useState(false);
  const [menu, setMenu] = useState(false);
  const type = ROUTINE_TYPE[routine.type];
  const next = nextDue(routine, profile);
  const runs = state.activity.filter((event) => event.kind === "routine_run" && event.profileId === profile.id && event.title.includes(`„${routine.title}”`)).slice(0, 4);

  return (
    <li className="flex flex-col rounded-largecards border border-ash bg-white motion-safe:animate-rise [--offset:6px]" style={{ animationDelay: `${index * 40}ms` }}>
      <div className={cn("flex flex-1 flex-col p-5 transition-opacity duration-200", !routine.active && "opacity-55")}>
        <div className="flex items-start gap-3">
          <AccentTile icon={type.icon} accent={TYPE_ACCENT[routine.type]} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-charcoal">{routine.title}</p>
            <p className="truncate text-[13px] text-steel">{[SUBJECT_DATA[routine.subject].name, routine.type === "study" ? `${routine.minutes} min` : type.label, agentName(state, routine.agentId)].join(" · ")}</p>
          </div>
          <Toggle label={`Rutyna ${routine.title}`} checked={routine.active} onChange={(on) => updateRoutine(routine.id, { active: on })} />
        </div>
        <div className="mt-5">
          <When schedule={routine} />
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-ash px-5 py-3">
        <div className="min-w-0 flex-1 text-xs">
          <p className="truncate font-medium text-charcoal">{routine.active && next ? `Następnie ${untilLabel(next)} · ${formatDateTime(next.toISOString())}` : "Wstrzymana"}</p>
          <p className="truncate text-fog">{routine.lastRunAt ? `Ostatnio ${timeAgo(routine.lastRunAt)}` : "Jeszcze nie działała"}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={Play}
          onClick={() => {
            runRoutine(routine.id);
            notify(routine.type === "reminder" ? "Przypomnienie dodane do ostatniej pracy." : "Gotowe — trening czeka w Trening › Polecane.");
          }}
        >
          Uruchom
        </Button>
        <Popover
          open={menu}
          onOpenChange={setMenu}
          label={`Opcje rutyny: ${routine.title}`}
          className="w-48 p-1"
          trigger={(props) => (
            <button type="button" {...props} aria-label={`Opcje rutyny: ${routine.title}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              <EllipsisVertical className="size-4" aria-hidden />
            </button>
          )}
        >
          <div role="menu">
            <MenuItem icon={PencilLine} onClick={() => { setMenu(false); onEdit(); }}>
              Edytuj
            </MenuItem>
            <MenuItem icon={History} onClick={() => { setMenu(false); setHistory((value) => !value); }}>
              {history ? "Ukryj historię" : "Historia"}
            </MenuItem>
            <MenuItem icon={Trash2} danger onClick={() => { setMenu(false); onRemove(); }}>
              Usuń
            </MenuItem>
          </div>
        </Popover>
      </div>
      {history ? (
        <div className="border-t border-ash bg-canvas-muted/60 px-5 py-3 motion-safe:animate-fade-in">
          {runs.length ? (
            <ul className="flex flex-col gap-1.5">
              {runs.map((event) => (
                <li key={event.id} className="flex items-center gap-2.5 text-[13px]">
                  <Check className="size-3.5 shrink-0 text-vivid-green" strokeWidth={2.5} aria-hidden />
                  {event.href ? (
                    <Link href={event.href} className="min-w-0 flex-1 truncate text-charcoal hover:underline">
                      {event.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-charcoal">{event.title}</span>
                  )}
                  <span className="shrink-0 text-xs text-fog">{timeAgo(event.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-fog">Po pierwszym uruchomieniu zobaczysz tu, co przygotowała.</p>
          )}
        </div>
      ) : null}
    </li>
  );
}

/**
 * The routine builder on the "Nowy trening" popup's shell (dub's link
 * builder, screenshot-02): the name, what it does and when on the left; the
 * subject, the length, the tutor and the routine read back as a preview on
 * the paper-mist panel; the ready routines as pills along the bottom bar,
 * beside the one black button.
 */
function RoutineDialog({ recipe, editing, onClose }: { recipe: Recipe | null; editing?: Routine | null; onClose: () => void }) {
  const id = useId();
  const { notify } = useDashboard();
  const { state, profile } = useStudy();
  const base = editing ?? recipe;
  const [preset, setPreset] = useState<string | null>(recipe?.title ?? null);
  // The routine kinds the plan runs (lib/pricing.ts): a kind beyond it shows the Max badge and can't be picked.
  const allowedTypes = PLAN_LIMITS[state.plan].routineTypes;
  // It opens on the first kind the plan runs, in the switch's order — never a locked one.
  const firstAllowed = (Object.keys(ROUTINE_TYPE) as RoutineType[]).find((value) => allowedTypes.includes(value)) ?? "review";
  const [type, setType] = useState<RoutineType>(base?.type && allowedTypes.includes(base.type) ? base.type : firstAllowed);
  // A kind beyond the plan, picked: its preview and the plan that opens it, in place of the form.
  const locked = !allowedTypes.includes(type);
  const [title, setTitle] = useState(base?.title ?? "");
  const [days, setDays] = useState<number[]>(base?.days.length ? base.days : [1, 3, 5]);
  const [time, setTime] = useState(base?.time ?? "18:00");
  const [beforeExam, setBeforeExam] = useState(base?.beforeExamDays !== undefined);
  const [beforeDays, setBeforeDays] = useState(base?.beforeExamDays ?? 7);
  const [subject, setSubject] = useState<SubjectId>(editing?.subject ?? profile.subjects[0]);
  const [minutes, setMinutes] = useState(base?.minutes ?? 20);
  const [agentId, setAgentId] = useState(editing?.agentId ?? "tutor");
  const placeholder = type === "study" ? `${SUBJECT_DATA[subject].name} po szkole` : type === "review" ? "Analiza słabych tematów" : "Powtórka przed egzaminem";
  const draft: Schedule = { days: beforeExam ? [] : days, time, beforeExamDays: beforeExam ? beforeDays : undefined };
  const ready = beforeExam || days.length > 0;

  const applyPreset = (entry: Recipe) => {
    setPreset(entry.title);
    if (!allowedTypes.includes(entry.type)) {
      setType(entry.type);
      return;
    }
    setType(entry.type);
    setTitle(entry.title);
    setTime(entry.time);
    setMinutes(entry.minutes);
    setBeforeExam(entry.beforeExamDays !== undefined);
    if (entry.beforeExamDays !== undefined) setBeforeDays(entry.beforeExamDays);
    if (entry.days.length) setDays(entry.days);
  };

  const save = () => {
    if (locked) return;
    const data = { type, title: title.trim() || placeholder, days: draft.days, time, beforeExamDays: draft.beforeExamDays, subject, minutes, agentId };
    if (editing) {
      updateRoutine(editing.id, data);
      notify("Zapisano rutynę.");
      onClose();
      return;
    }
    const created = createRoutine({ ...data, active: true });
    if (!created) {
      notify("Limit rutyn w Twoim planie jest wykorzystany.", "error");
      return;
    }
    notify(`Dodano „${data.title}”.`);
    onClose();
  };

  const typeDetail = ROUTINE_TYPE[type].detail;

  return (
    <BuilderModal open onClose={onClose} labelledBy={`${id}-heading`} className="max-w-screen-lg">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) save();
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-6 py-3">
          <div className="flex min-w-0 items-center gap-1">
            <Link href="/dashboard/tutor" onClick={onClose} className="flex min-w-0 shrink-0 items-center gap-2 rounded-md py-1 pl-1 pr-2 text-sm font-semibold text-charcoal outline-none transition-colors hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50">
              Korepetytor AI
            </Link>
            <ChevronRight className="size-4 shrink-0 text-fog" aria-hidden />
            <h2 id={`${id}-heading`} className="min-w-0 max-w-sm truncate px-1 text-sm font-medium text-charcoal">
              {editing ? editing.title : "Nowa rutyna"}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Zamknij" className="rounded-full p-2 text-fog outline-none transition-colors duration-75 hover:bg-paper-mist focus-visible:ring-2 focus-visible:ring-black/50 active:bg-ash">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {/* Body */}
        <div className="scrollbar-hide grid max-h-[calc(100dvh-200px)] w-full grid-cols-1 gap-y-2 overflow-auto md:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-4 px-6 py-4">
            <div>
              <Label htmlFor={`${id}-title`}>Nazwa</Label>
              <input id={`${id}-title`} data-autofocus="" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} maxLength={80} className={INPUT} />
            </div>

            <div>
              <Label>Co ma robić</Label>
              <ToggleGroup<RoutineType>
                stretch
                label="Co ma robić"
                value={type}
                onChange={(value) => {
                  setPreset(null);
                  setType(value);
                  setBeforeExam(value === "reminder");
                }}
                options={(Object.keys(ROUTINE_TYPE) as RoutineType[]).map((value) => ({ value, label: ROUTINE_TYPE[value].label, badge: allowedTypes.includes(value) ? undefined : <Badge tone="violet">Max</Badge> }))}
              />
              {locked ? null : <Hint>{typeDetail}</Hint>}
            </div>

            {locked ? <LockedRoutinePreview /> : (
            <>

            <div>
              <Label
                end={
                  <label className="flex items-center gap-2 text-[13px] text-steel">
                    Przed egzaminem
                    <Toggle label="Przed egzaminem" size="sm" checked={beforeExam} onChange={setBeforeExam} />
                  </label>
                }
              >
                Kiedy
              </Label>
              {beforeExam ? (
                <div className="flex flex-wrap items-center gap-2 text-sm text-steel">
                  <span className="w-20 shrink-0">
                    <input type="number" min={1} max={60} aria-label="Dni przed egzaminem" value={beforeDays} onChange={(event) => setBeforeDays(Math.max(1, Math.min(60, Number(event.target.value) || 1)))} className={cn(INPUT, "tabular-nums")} />
                  </span>
                  dni przed egzaminem, o
                  <span className="w-28 shrink-0">
                    <input type="time" aria-label="Godzina" value={time} onChange={(event) => setTime(event.target.value)} className={cn(INPUT, "tabular-nums")} />
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div role="group" aria-label="Dni tygodnia" className="flex gap-1">
                    {WEEKDAYS.map((label, index) => {
                      const day = index + 1;
                      const on = days.includes(day);
                      return (
                        <button key={label} type="button" aria-pressed={on} onClick={() => { setPreset(null); setDays((current) => (on ? current.filter((candidate) => candidate !== day) : [...current, day].sort())); }} className={cn("grid size-8 place-items-center rounded-lg text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", on ? "bg-soft-blue text-deep-sapphire" : "bg-paper-mist text-fog hover:text-charcoal")}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="w-28 shrink-0">
                    <input type="time" aria-label="Godzina" value={time} onChange={(event) => setTime(event.target.value)} className={cn(INPUT, "tabular-nums")} />
                  </span>
                </div>
              )}
            </div>
            </>
            )}
          </div>

          <div className={cn("px-6 pb-4 md:py-1 md:pl-0 md:pr-4", locked && "hidden md:block md:invisible")}>
            <div className="relative">
              <div aria-hidden className="absolute inset-0 rounded-xl border border-ash bg-canvas-muted [mask-image:linear-gradient(to_bottom,black,transparent)]" />
              <div className="relative flex flex-col gap-4 px-4 py-3">
                <div>
                  <Label htmlFor={`${id}-subject`}>Przedmiot</Label>
                  <SelectField id={`${id}-subject`} value={subject} onChange={(value) => setSubject(value as SubjectId)} options={profile.subjects.map((candidate) => ({ value: candidate, label: SUBJECT_DATA[candidate].name, mark: <SubjectMark subject={candidate} size="xs" /> }))} />
                </div>
                {type === "study" ? (
                  <div>
                    <Label htmlFor={`${id}-minutes`}>Długość</Label>
                    <SelectField id={`${id}-minutes`} value={String(minutes)} onChange={(value) => setMinutes(Number(value))} options={[10, 15, 20, 30, 45].map((value) => ({ value: String(value), label: `${value} minut` }))} />
                  </div>
                ) : null}
                <div>
                  <Label htmlFor={`${id}-agent`}>Korepetytor</Label>
                  <SelectField id={`${id}-agent`} value={agentId} onChange={setAgentId} options={[{ value: "tutor", label: "Korepetytor AI" }, ...state.agents.map((agent) => ({ value: agent.id, label: agent.name }))]} />
                </div>
                <div>
                  <Label>Podgląd</Label>
                  <div aria-live="polite" className="relative z-0 overflow-hidden rounded-md border border-smoke bg-white">
                    <Dots />
                    <div className="relative p-3">
                      {ready ? (
                        // Only what was chosen: the days and time, the subject, the length (Nauka), the tutor.
                        <>
                          <p className="text-sm font-medium tabular-nums text-charcoal">{schedule(draft)}</p>
                          <p className="mt-1 text-pretty text-xs text-slate">{[SUBJECT_DATA[subject].name, type === "study" ? `${minutes} min` : null, agentName(state, agentId)].filter(Boolean).join(" · ")}</p>
                        </>
                      ) : (
                        <p className="text-xs text-slate">Wybierz co najmniej jeden dzień.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="flex items-center justify-between gap-2 border-t border-paper-mist bg-canvas-muted p-4">
          <div className="scrollbar-hide flex min-w-0 items-center gap-2 overflow-x-auto">
            {editing
              ? null
              : RECIPES.map((entry) => (
                  <button key={entry.title} type="button" aria-pressed={preset === entry.title} onClick={() => applyPreset(entry)} className={cn(FEATURE, "pl-1.5 aria-pressed:border-smoke aria-pressed:text-charcoal")}>
                    <AccentTile icon={ROUTINE_TYPE[entry.type].icon} accent={TYPE_ACCENT[entry.type]} size="xs" />
                    {entry.title}
                  </button>
                ))}
          </div>
          <Button type="submit" size="submit" disabled={!ready || locked}>
            {editing ? "Zapisz" : "Dodaj rutynę"}
            <span className="rounded border border-current/20 p-1">
              <CornerDownLeft className="size-3.5" aria-hidden />
            </span>
          </Button>
        </div>
      </form>
    </BuilderModal>
  );
}

/** A sample study day, for the locked "Nauka" kind: what it does, inert. */
const STUDY_DAY: Array<[string, string]> = [
  ["17:55", "Trening z Twoich tematów jest gotowy"],
  ["18:00", "Czeka w Polecanych · 20 min"],
  ["18:20", "Wynik trafia do roadmapy"],
];

/** "Nauka" on a plan without it: three rows of a sample day and the one way to the plan that runs it. */
function LockedRoutinePreview() {
  return (
    <div className="flex flex-col gap-4">
      <ol aria-hidden inert className="select-none divide-y divide-ash rounded-xl border border-ash bg-white px-3 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-16px_rgb(0_0_0/0.2)] [html[data-dashboard-theme=dark]_&]:shadow-none">
        {STUDY_DAY.map(([at, line]) => (
          <li key={at} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="w-11 shrink-0 tabular-nums text-fog">{at}</span>
            <span className="min-w-0 flex-1 truncate text-charcoal">{line}</span>
          </li>
        ))}
      </ol>
      <ButtonLink href="/dashboard/settings/upgrade?plan=max" className="self-start">
        Przejdź na Max
      </ButtonLink>
    </div>
  );
}

/* ── Materiały ───────────────────────────────────────────────────────────── */

type MaterialKind = "course" | "training" | "test" | "review" | "plan";

const KIND: Record<MaterialKind, { label: string; icon: IconComponent }> = {
  course: { label: "Kurs", icon: GraduationCap },
  training: { label: "Trening", icon: BookOpenCheck },
  test: { label: "Sprawdzian", icon: FileCheck2 },
  review: { label: "Powtórka", icon: RefreshCcw },
  plan: { label: "Plan", icon: Route },
};

const KIND_FILTER = [
  { label: "Rodzaj", options: (Object.keys(KIND) as MaterialKind[]).map((kind) => ({ value: kind, label: KIND[kind].label })) },
  { label: "Przedmiot", options: (Object.keys(SUBJECT_DATA) as SubjectId[]).map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name })) },
];

type Material = {
  id: string;
  kind: MaterialKind;
  title: string;
  subject?: SubjectId;
  /** Where it came from — the conversation or the routine that made it — when that is more than "Korepetytor AI". */
  source?: string;
  chatId?: string;
  at: string;
  href: string;
  /** The right-hand fact: a score, "W toku", "Zatwierdzony". */
  status: { label: string; tone: "neutral" | "green" | "amber" };
  count?: number;
  /** Answered so far, for one still in progress. */
  answered?: number;
  /** The result, for one finished. */
  score?: number;
  /** A training the tutor built and nobody has opened yet: a click previews it first ("Zacznij"). */
  fresh?: Practice;
};

const TOPIC_NAME = (topicId: string) => TOPICS[topicId]?.name ?? topicId;

/** A roadmap change the student said yes to, in the words of the change. */
function planTitle(action: TutorAction): string | null {
  switch (action.type) {
    case "prioritize":
      return `Najpierw: ${action.topicIds.map(TOPIC_NAME).join(", ")}`;
    case "add_topic":
      return `Nowy temat: ${TOPIC_NAME(action.topicId)}`;
    case "remove_topic":
      return `Bez tematu: ${TOPIC_NAME(action.topicId)}`;
    case "remove_chapter":
      return `Bez działu: ${topicsCount(action.topicIds.length)}`;
    case "mark_topic":
      return `Opanowany: ${TOPIC_NAME(action.topicId)}`;
    case "switch_profile":
      return "Inny profil egzaminu";
    default:
      return null;
  }
}

/** Everything the tutors made for this profile: the practices they built in chat or on a routine, and the plan changes accepted. */
function materialsOf(state: DashboardState, profileId: string, courses: CourseRow[]): Material[] {
  const chats = state.chats.filter((chat) => inProfile(chat, profileId));
  const chatOf = new Map<string, Chat>();
  // A course stands for its steps' trainings: one row, with how many steps are done.
  const ofCourse = new Set(courses.map(({ course }) => courseReason(course)));
  const items: Material[] = courses.map(({ id, chat, course, at, done }) => {
    const total = course.steps.length;
    return { id, kind: "course", title: course.title, subject: course.subject, chatId: chat.id, at, href: `/dashboard/tutor/chat/${chat.id}`, status: done < total ? { label: "W toku", tone: "amber" } : { label: "Ukończony", tone: "neutral" }, count: total, answered: done, ...(done < total ? {} : { score: 100 }) };
  });
  for (const chat of chats) {
    for (const message of chat.messages) {
      for (const { id, action, state: answer } of message.actions ?? []) {
      if (action.type === "create_practice" && action.practiceId) chatOf.set(action.practiceId, chat);
      const title = answer === "done" ? planTitle(action) : null;
      if (title) items.push({ id: `${message.id}:${id}`, kind: "plan", title, source: `z rozmowy „${chat.title}”`, chatId: chat.id, at: message.at, href: "/dashboard/roadmap", status: { label: "Zatwierdzony", tone: "neutral" } });
      }
    }
  }
  for (const practice of state.practices) {
    if (practice.profileId !== profileId || (practice.origin !== "ai" && practice.origin !== "routine")) continue;
    if (practice.reason && ofCourse.has(practice.reason)) continue;
    const chat = chatOf.get(practice.id);
    const done = practice.status === "completed";
    const score = done ? scoreAnswers(practice.questionIds, practice.answers) : null;
    items.push({
      id: practice.id,
      kind: practice.mode === "test" ? "test" : practice.mode === "review" ? "review" : "training",
      title: practice.title,
      subject: practice.subject,
      source: chat ? `z rozmowy „${chat.title}”` : practice.origin === "routine" ? (practice.reason ?? "z rutyny") : undefined,
      chatId: chat?.id,
      at: practice.createdAt,
      href: done ? `/dashboard/training/${practice.id}` : `/dashboard/training/session/${practice.id}`,
      status: score ? { label: `${score.percent}%`, tone: score.percent >= 70 ? "green" : "neutral" } : { label: "W toku", tone: "amber" },
      count: practice.questionIds.length,
      answered: done ? undefined : Object.keys(practice.answers).length,
      score: score?.percent,
      fresh: !done && !Object.keys(practice.answers).length ? practice : undefined,
    });
  }
  // What is still open comes first — that is where the student picks up — then the rest, newest first.
  return items.sort((a, b) => Number(b.status.tone === "amber") - Number(a.status.tone === "amber") || b.at.localeCompare(a.at));
}

/**
 * Materiały — what the tutors made for you, each as a study workspace rather
 * than a file. On top, what Korepetytor AI would prepare next, read from the
 * roadmap and the mistakes, ready in one click. Then everything made so far:
 * its kind and subject, the title large, one line of facts and where it came
 * from, how far along it is, and the one thing to do with it. Unfinished work
 * comes first, and the first of it carries the list's one filled button.
 */
/** A spinning circle in a button's icon place, still under reduced motion. */
function Spinner({ className, ...props }: React.ComponentProps<typeof LoaderCircle>) {
  return <LoaderCircle {...props} className={cn(className, "animate-spin motion-reduce:animate-none")} />;
}

/** "Przygotuj": what the tutor is asked, in the composer, not yet sent. */
const PREPARE_ASK = "Ułóż mi trening z moich ostatnich błędów.";

export function MaterialsView() {
  const { state, profile, stats, log } = useStudy();
  const router = useDashboardRouter();
  // The card being prepared: a short beat while the weak topics are read from the student's own data, then the tutor's chat.
  const [preparing, setPreparing] = useState<string | null>(null);
  const prepare = (id: string) => {
    if (preparing) return;
    setPreparing(id);
    window.setTimeout(() => router.push(`/dashboard/tutor?q=${encodeURIComponent(PREPARE_ASK)}`), 600);
  };
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [status, setStatus] = useState<"all" | "open" | "done">("all");
  const courses = useServerCourses();
  const all = useMemo(() => materialsOf(state, profile.id, coursesOf(state, profile.id, courses)), [state, profile.id, courses]);
  const proposals = useMemo(() => recommendations(state, profile, stats, log).filter((rec) => rec.source !== "diagnostic").slice(0, 3), [state, profile, stats, log]);
  const needle = query.trim().toLowerCase();
  const kinds = filters.filter((key) => key.startsWith("Rodzaj:")).map((key) => key.split(":")[1]);
  const subjects = filters.filter((key) => key.startsWith("Przedmiot:")).map((key) => key.split(":")[1]);
  const shown = all.filter((item) => (status === "all" || (status === "open") === (item.status.tone === "amber")) && (!kinds.length || kinds.includes(item.kind)) && (!subjects.length || (item.subject && subjects.includes(item.subject))) && (!needle || item.title.toLowerCase().includes(needle) || !!item.source?.toLowerCase().includes(needle)));
  const lead = shown.find((item) => item.status.tone === "amber")?.id;

  return (
    <PageContent title="Materiały" info="Kursy, treningi, sprawdziany, powtórki i zmiany w planie, które przygotowali dla Ciebie korepetytorzy." wide>
      {proposals.length ? (
        <section aria-labelledby="proposals" className="mb-10 flex flex-col gap-4">
          <SectionTitle id="proposals">Polecane</SectionTitle>
          <ul className="overflow-hidden rounded-cards border border-ash bg-white">
            {proposals.map((rec) => {
              const Source = SOURCE_ICON[rec.source];
              return (
                <li key={rec.id} className="flex items-center gap-3 border-b border-ash/70 px-4 py-3 last:border-b-0">
                  {/* Marked as Start marks the same recommendations: the source's glyph in a hairline tile. */}
                  <span aria-hidden title={SOURCE_LABEL[rec.source]} className="grid size-8 shrink-0 place-items-center rounded-lg border border-ash bg-white">
                    <Source className="size-4 text-charcoal" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-charcoal">{rec.title}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-fog">{[rec.reason.replace(/\.$/, ""), SUBJECT_DATA[rec.config.subject].name, tasks(rec.config.count), `ok. ${recommendedMinutes(rec)} min`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Button size="sm" variant="secondary" icon={preparing === rec.id ? Spinner : Sparkles} aria-busy={preparing === rec.id} disabled={!!preparing && preparing !== rec.id} onClick={() => prepare(rec.id)}>
                    Przygotuj
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {all.length ? (
        <section aria-labelledby="materials-own" className="@container flex flex-col gap-4">
          <SectionTitle id="materials-own">Twoje materiały</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="Stan" defaultValue="all" onChange={(value) => setStatus(value as typeof status)} options={[{ value: "all", label: "Wszystkie" }, { value: "open", label: "W toku" }, { value: "done", label: "Ukończone" }]} />
              <FilterMenu icon={ListFilter} groups={KIND_FILTER} value={filters} onChange={setFilters} />
            </div>
            <SearchField label="Szukaj w materiałach" placeholder="Szukaj…" className="w-full sm:w-72" value={query} onChange={setQuery} />
          </div>
          {shown.length ? (
            <ul className="mt-1 flex flex-col gap-2">
              {shown.map((item) => (
                <MaterialRow key={item.id} item={item} lead={item.id === lead} />
              ))}
            </ul>
          ) : (
            <EmptyState className="mt-1" title={status === "open" && !filters.length && !needle ? "Wszystko ukończone" : "Nic nie pasuje do filtrów"} description={status === "open" && !filters.length && !needle ? "Weź jedną z propozycji powyżej." : "Zmień rodzaj, przedmiot albo wyszukiwaną frazę."} card={() => <GhostCard icon={LibraryBig} />} />
          )}
        </section>
      ) : (
        <EmptyState
          title="Tu trafią materiały od korepetytorów"
          description="Poproś o trening albo plan na tydzień — wszystko, co przygotują, zostanie tutaj."
          card={(index) => <GhostCard icon={[BookOpenCheck, FileCheck2, Route][index % 3]} />}
          actions={
            <ButtonLink href={`/dashboard/tutor?q=${encodeURIComponent("Mam 20 minut, ułóż trening z najsłabszych tematów")}`} icon={MessageSquare}>
              Poproś o trening
            </ButtonLink>
          }
        />
      )}
    </PageContent>
  );
}

/**
 * One material as dub sets a link (screenshot-01): a row of its own — the
 * kind's glyph on a round tile, the title over one line of facts and where
 * it came from, then on the right where it stands (how far, the score, or
 * approved) and its menu. The whole row opens it; the one to pick up first
 * says "Kontynuuj".
 */
/** A training the tutor built, before it starts: its topics, length, level and mode, and why — then "Zacznij". */
function MaterialPreview({ practice, onClose }: { practice: Practice | null; onClose: () => void }) {
  const router = useDashboardRouter();
  if (!practice) return null;
  const topics = practice.topicIds.map((topicId) => TOPICS[topicId]?.name).filter(Boolean);
  return (
    <Dialog
      open
      onClose={onClose}
      title={practice.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Anuluj
          </Button>
          <Button icon={Play} onClick={() => router.push(`/dashboard/training/session/${practice.id}`)}>
            Zacznij
          </Button>
        </>
      }
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
        <dt className="text-fog">Tematy</dt>
        <dd className="text-pretty text-charcoal">{topics.length ? topics.join(", ") : `${SUBJECT_DATA[practice.subject].name} · wszystkie tematy`}</dd>
        <dt className="text-fog">Zadania</dt>
        <dd className="tabular-nums text-charcoal">{tasks(practice.questionIds.length)}</dd>
        <dt className="text-fog">Poziom</dt>
        <dd className="text-charcoal">
          {DIFFICULTY_LABEL[practice.difficulty]} · {MODE_LABEL[practice.mode]}
        </dd>
        {practice.reason ? (
          <>
            <dt className="text-fog">Dlaczego</dt>
            <dd className="text-pretty text-charcoal">{practice.reason}</dd>
          </>
        ) : null}
      </dl>
    </Dialog>
  );
}

function MaterialRow({ item, lead }: { item: Material; lead: boolean }) {
  const router = useDashboardRouter();
  const [menu, setMenu] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const kind = KIND[item.kind];
  const tint = item.subject ? accentStyles[SUBJECT_DATA[item.subject].accent].text : "text-charcoal";
  const open = item.status.tone === "amber";
  const action = item.kind === "course" ? "Otwórz kurs" : item.kind === "plan" ? "Otwórz roadmapę" : open ? "Kontynuuj" : "Zobacz wyniki";
  const progress = open && item.count ? Math.round(((item.answered ?? 0) / item.count) * 100) : item.score;
  const facts = [kind.label, item.subject ? SUBJECT_DATA[item.subject].name : "Roadmapa", item.count ? (item.kind === "course" ? stepsCount(item.count) : tasks(item.count)) : null, formatDate(item.at)].filter(Boolean).join(" · ");
  return (
    <li className="group relative flex items-center gap-3 rounded-xl border border-ash bg-white py-3 pl-3 pr-2 transition-[border-color,box-shadow] duration-150 hover:border-smoke hover:shadow-[0_4px_14px_-8px_rgba(0,0,0,0.12)] sm:pl-4">
      {item.fresh ? (
        <button type="button" onClick={() => setPreviewing(true)} aria-haspopup="dialog" aria-label={`Podgląd: ${item.title}`} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50" />
      ) : (
        <Link href={item.href} aria-label={`${action}: ${item.title}`} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50" />
      )}
      {previewing ? <MaterialPreview practice={item.fresh ?? null} onClose={() => setPreviewing(false)} /> : null}
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border border-ash bg-white">
        <kind.icon className={cn("size-4", tint)} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-charcoal">{item.title}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[13px] text-fog">
          <span className="truncate">{facts}</span>
          {item.source ? (
            <>
              <CornerDownRight className="ml-1 hidden size-3.5 shrink-0 text-silver md:block" strokeWidth={1.75} aria-hidden />
              <span className="hidden truncate md:block">{item.source}</span>
            </>
          ) : null}
        </span>
      </span>
      {lead ? (
        <span aria-hidden className={buttonClass("primary", "sm", "hidden sm:inline-flex")}>
          <Play className="size-3.5" strokeWidth={2} />
          {action}
        </span>
      ) : progress !== undefined ? (
        <span className="hidden w-32 shrink-0 sm:block">
          <span className="flex items-baseline justify-between text-xs">
            <span className="text-fog">{item.kind === "course" && !open ? "Ukończony" : open ? `${item.answered ?? 0} z ${item.count}` : "Wynik"}</span>
            <span className="font-medium tabular-nums text-charcoal">{progress}%</span>
          </span>
          <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-paper-mist">
            <span className={cn("block h-full rounded-full", open ? "bg-charcoal" : progress >= 70 ? "bg-[#22c55e]" : "bg-[#f59e0b]")} style={{ width: `${Math.max(progress, 2)}%` }} />
          </span>
        </span>
      ) : (
        <span className="hidden shrink-0 items-center gap-1.5 text-xs text-steel sm:inline-flex">
          <Check className="size-3.5 text-vivid-green" strokeWidth={2.25} aria-hidden />
          Zatwierdzony
        </span>
      )}
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label={`Opcje: ${item.title}`}
        className="w-52 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label={`Opcje: ${item.title}`} className={cn("relative grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-[opacity,background-color,color] hover:bg-paper-mist hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50", menu ? "opacity-100" : "sm:opacity-0 sm:group-hover:opacity-100")}>
            <EllipsisVertical className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem icon={item.kind === "plan" ? Route : Play} onClick={() => { setMenu(false); router.push(item.href); }}>
            {action}
          </MenuItem>
          {item.chatId && item.kind !== "course" ? (
            <MenuItem icon={MessageSquare} onClick={() => { setMenu(false); router.push(`/dashboard/tutor/chat/${item.chatId}`); }}>
              Pokaż rozmowę
            </MenuItem>
          ) : null}
        </div>
      </Popover>
    </li>
  );
}

/** A setting's row: what it is on the left, its control on the right. */
const CHOICE_LABEL = { training: "Treningi", roadmap: "Roadmapa", memory: "Notatki" } as const;

/** The answers kept with "Zapamiętaj wybór" in the permission pane, each taken back with its ×: the tutor then asks again. */
function RememberedChoices({ choices }: { choices: AiSettings["permissions"] }) {
  const kept = (Object.keys(CHOICE_LABEL) as Array<keyof typeof CHOICE_LABEL>).filter((kind) => choices[kind]);
  return (
    <SettingRow title="Zapamiętane zgody" detail={kept.length ? "Usuń, a Korepetytor znów zapyta." : "Korepetytor pyta za każdym razem."}>
      {kept.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {kept.map((kind) => (
            <li key={kind} className="inline-flex h-7 items-center gap-1 rounded-full border border-ash bg-white pl-2.5 pr-1 text-[13px] text-charcoal">
              {CHOICE_LABEL[kind]}: {choices[kind] === "allow" ? "zawsze" : "nigdy"}
              <button type="button" aria-label={`Usuń wybór: ${CHOICE_LABEL[kind]}`} onClick={() => updateAiSettings({ permissions: Object.fromEntries(Object.entries(choices).filter(([key]) => key !== kind)) })} className="grid size-5 place-items-center rounded-full text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                <X className="size-3" strokeWidth={2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </SettingRow>
  );
}

function SettingRow({ title, detail, children }: { title: string; detail: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-ash/70 px-5 py-4 last:border-b-0">
      <div className="min-w-[12rem] flex-1">
        <p className="text-sm font-medium text-charcoal">{title}</p>
        <p className="mt-0.5 text-pretty text-[13px] text-steel">{detail}</p>
      </div>
      {children}
    </div>
  );
}

/* ── Pamięć ──────────────────────────────────────────────────────────────── */

type MemoryGroup = "weak" | "strong" | "habits" | "preferences" | "roadmap";

/**
 * Pamięć AI's groups, as a person would sort what someone knows about them.
 * Each keeps a section of the store (and, for the student's own notes, a
 * `group:` key), so the tutor reads them as before.
 */
const GROUPS: Array<{ key: MemoryGroup; title: string; about: string; icon: IconComponent; section: MemorySection; empty: string; example: string }> = [
  { key: "weak", title: "Słabe tematy", about: "Z nich układa powtórki i dobiera zadania.", icon: TrendingDown, section: "learning", empty: "Pojawią się po kilku treningach.", example: "np. Mylą mi się wzory skróconego mnożenia" },
  { key: "strong", title: "Najpewniejsze tematy", about: "Do nich wraca rzadziej.", icon: TrendingUp, section: "learning", empty: "Pojawią się po kilku treningach.", example: "np. Dobrze znam procenty" },
  { key: "habits", title: "Nawyki", about: "Kiedy i czego uczysz się najczęściej.", icon: Clock, section: "behavior", empty: "Uzupełnią się same.", example: "np. Uczę się zwykle po 18:00" },
  { key: "preferences", title: "Preferencje", about: "Jak wolisz słuchać wyjaśnień.", icon: SlidersHorizontal, section: "preferences", empty: "Dopisz, jak lubisz się uczyć.", example: "np. Wolę krótkie odpowiedzi" },
  { key: "roadmap", title: "Roadmapa", about: "Egzamin, kolejny temat i ukończone działy.", icon: Route, section: "learning", empty: "Uzupełni się po pierwszym treningu.", example: "np. Najpierw chcę skończyć geometrię" },
];

/** Where an entry belongs: by what wrote it (weak:, strong:, chapter:, roadmap:) or the group a note was added to. */
function groupOf(item: MemoryItem): MemoryGroup {
  if (item.section === "behavior") return "habits";
  if (item.section === "preferences") return "preferences";
  const key = item.key ?? "";
  if (key.startsWith("weak:") || key.startsWith("mistake:") || key === "group:weak") return "weak";
  if (key.startsWith("strong:") || key === "group:strong") return "strong";
  return "roadmap";
}

/**
 * Pamięć AI — what Korepetytor AI knows about the student, set as dub sets
 * its profile settings (finishaddingSettings.png): a dark summary card on
 * top — what it has gathered, in a few facts — then one card of sections,
 * each with its name and purpose on the left and its notes on the right,
 * and last the switches that govern it. A note is changed or removed on
 * hover; each section takes a note of one's own.
 */
export function MemoryView() {
  const { notify } = useDashboard();
  const { state, stats } = useStudy();
  const [clearing, setClearing] = useState(false);
  const [query, setQuery] = useState("");
  const ai = state.settings.ai;
  const needle = query.trim().toLowerCase();
  const items = state.memory.filter((item) => !needle || item.text.toLowerCase().includes(needle));
  const of = (group: MemoryGroup) => items.filter((item) => groupOf(item) === group);

  // "Pamięć Twoich błędów i postępów" is Max (lib/pricing.ts): below it the one gate over the page itself, and replies use no notes.
  if (!PLAN_LIMITS[state.plan].memory)
    return (
      <PageContent title="Pamięć AI" info={MEMORY_INFO} wide>
        {/* What it is and the plan that opens it first; then the page as it would be, whole and inert, on the panel's grey tint with a soft lift (no mask): the summary with sample facts, four groups of two notes. */}
        <section aria-labelledby="memory-locked">
          <div className="mb-6 flex flex-col items-center px-4 text-center">
            <h2 id="memory-locked" className="text-base font-semibold text-charcoal">
              Pamięć Korepetytora
            </h2>
            <p className="mt-2 max-w-[44ch] text-pretty text-sm leading-5 text-fog">Korepetytor pamięta, co sprawia Ci trudność i jak lubisz się uczyć.</p>
            <UpgradeLink href="/dashboard/settings/upgrade?plan=max" className="mt-5">
              Przejdź na Max
            </UpgradeLink>
          </div>
          <div aria-hidden inert className="relative isolate select-none rounded-largecards bg-paper-mist/60 p-3 sm:p-4 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.02)]">
            <span className="absolute inset-x-[10%] inset-y-6 -z-10 rounded-[50%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.07),transparent)] [html[data-dashboard-theme=dark]_&]:bg-[radial-gradient(closest-side,rgb(255_255_255/0.04),transparent)]" />
            <div className="pointer-events-none rounded-largecards opacity-90 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_18px_40px_-20px_rgb(0_0_0/0.25)] [html[data-dashboard-theme=dark]_&]:shadow-none [&>section:first-child]:mt-0">
              <MemorySummary sample />
              <MemoryNotes>
                {GROUPS.slice(0, 4).map((group) => (
                  <MemorySectionRow key={group.key} group={group} items={SAMPLE_MEMORY.filter((item) => groupOf(item) === group.key)} stats={stats} needle="" sample />
                ))}
              </MemoryNotes>
            </div>
            {/* The lower 40% fades into the page (the grey-tint rule: a tint over it, no mask), so the preview never reads as the student's live page. */}
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[40%] rounded-b-largecards bg-gradient-to-b from-transparent to-white" />
          </div>
        </section>
      </PageContent>
    );

  return (
    <PageContent
      title="Pamięć AI"
      info={MEMORY_INFO}
      wide
      controls={
        <>
          <SearchField label="Szukaj w pamięci" placeholder="Szukaj…" className="hidden w-56 sm:flex" value={query} onChange={setQuery} />
          {state.memoryDismissed.length ? (
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => { restoreAutoMemory(); notify("Przywrócono automatyczne wpisy."); }}>
              <span className="sr-only lg:not-sr-only">Przywróć usunięte</span>
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" icon={Trash2} onClick={() => setClearing(true)} disabled={!state.memory.length}>
            <span className="sr-only sm:not-sr-only">Wyczyść</span>
          </Button>
        </>
      }
    >
      <MemorySummary />

      <MemoryNotes dimmed={!ai.useMemory}>
        {GROUPS.map((group) => (
          <MemorySectionRow key={group.key} group={group} items={of(group.key)} stats={stats} needle={needle} />
        ))}
        {needle && !items.length ? <p className="px-8 py-10 text-center text-sm text-fog">Nic nie pasuje do „{query.trim()}”.</p> : null}
      </MemoryNotes>

      <section aria-labelledby="memory-settings" className="mt-6 rounded-largecards border border-ash bg-white">
        <div className="border-b border-ash px-6 py-5 sm:px-8">
          <h2 id="memory-settings" className="text-lg font-semibold text-charcoal">
            Ustawienia
          </h2>
        </div>
        <MemorySetting title="Korzystaj z pamięci" detail="Odpowiedzi biorą pod uwagę Twoje wpisy.">
          <Toggle label="Korzystaj z pamięci" checked={ai.useMemory} onChange={(useMemory) => updateAiSettings({ useMemory })} />
        </MemorySetting>
        <MemorySetting title="Zapisuj po treningach" detail="Nowe wpisy dopisują się same po każdym treningu.">
          <Toggle label="Zapisuj po treningach" checked={ai.autoMemory} onChange={(autoMemory) => updateAiSettings({ autoMemory })} />
        </MemorySetting>
      </section>

      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        title="Wyczyścić pamięć?"
        description="Korepetytor AI zapomni wszystkie wpisy. Automatyczne nie wrócą, dopóki ich nie przywrócisz."
        confirmLabel="Wyczyść"
        danger
        onConfirm={() => {
          clearMemory();
          setClearing(false);
          notify("Pamięć wyczyszczona.");
        }}
      />
    </PageContent>
  );
}

/** The "Wpisy" card: its heading over the sections of notes. */
function MemoryNotes({ dimmed = false, children }: { dimmed?: boolean; children: React.ReactNode }) {
  return (
    <section aria-labelledby="memory-notes" className={cn("mt-6 rounded-largecards border border-ash bg-white transition-opacity duration-300", dimmed && "opacity-60")}>
      <div className="border-b border-ash px-6 py-5 sm:px-8">
        <h2 id="memory-notes" className="text-lg font-semibold text-charcoal">
          Wpisy
        </h2>
        <p className="mt-0.5 text-sm text-steel">To bierze pod uwagę w każdej odpowiedzi.</p>
      </div>
      {children}
    </section>
  );
}

/** The title's question mark (the pricing pages' tooltip, InfoTip). */
const MEMORY_INFO = "Pamięć pomaga Korepetytorowi AI odpowiadać trafniej i wiedzieć, na jakim etapie jesteś.";

/** What the locked preview shows in place of a student's notes: two in each of the first four groups. Never the student's own. */
const SAMPLE_DAY = "2026-11-02T16:00:00.000Z";

/** A ready routine as a sample of the student's own, for previews: in their subjects, never saved. */
function sampleRoutine(recipe: Recipe, index: number, profile: ExamProfile, active: boolean): Routine {
  return { id: `sample-${index}`, profileId: profile.id, type: recipe.type, title: recipe.title, days: recipe.days, time: recipe.time, beforeExamDays: recipe.beforeExamDays, subject: profile.subjects[index % profile.subjects.length], minutes: recipe.minutes, agentId: "tutor", active, createdAt: SAMPLE_DAY, runs: 0 };
}
const SAMPLE_MEMORY: MemoryItem[] = [
  { id: "sample-weak", section: "learning", text: "Najwięcej pracy: Funkcja kwadratowa", source: "auto", key: "group:weak", updatedAt: SAMPLE_DAY },
  { id: "sample-weak-2", section: "learning", text: "Pomija dziedzinę w równaniach wymiernych", source: "auto", key: "group:weak", updatedAt: SAMPLE_DAY },
  { id: "sample-strong", section: "learning", text: "Najpewniej: Procenty", source: "auto", key: "group:strong", updatedAt: SAMPLE_DAY },
  { id: "sample-strong-2", section: "learning", text: "Pewnie liczy pochodne wielomianów", source: "auto", key: "group:strong", updatedAt: SAMPLE_DAY },
  { id: "sample-habit", section: "behavior", text: "Uczy się zwykle po 18:00", source: "auto", updatedAt: SAMPLE_DAY },
  { id: "sample-habit-2", section: "behavior", text: "Najdłużej skupia się w weekend", source: "auto", updatedAt: SAMPLE_DAY },
  { id: "sample-preference", section: "preferences", text: "Woli krótkie wyjaśnienia z przykładem", source: "auto", updatedAt: SAMPLE_DAY },
  { id: "sample-preference-2", section: "preferences", text: "Najpierw podpowiedź, potem rozwiązanie", source: "auto", updatedAt: SAMPLE_DAY },
];
/** The locked summary's facts: fixed, never the student's — except the exam line, which uses the same day count as Home (daysToExam). */
const sampleFacts = (exam: string): Array<{ icon: IconComponent; tone?: string; label: string; value: string }> => [
  { icon: CalendarClock, label: "Egzamin", value: exam },
  { icon: TrendingUp, tone: "text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]", label: "Najmocniej", value: "Procenty" },
  { icon: TrendingDown, tone: "text-[#ea580c] [html[data-dashboard-theme=dark]_&]:text-[#fb923c]", label: "Najwięcej pracy", value: "Funkcja kwadratowa" },
  { icon: Clock, label: "Uczy się", value: "po 18:00" },
];
const noop = () => {};

/**
 * dub's dark "Join the Dub Partner Network" card, as what the memory adds up
 * to: the title with how many notes, whether it is on and how fresh, then the
 * few facts that matter most — the exam, the strongest and the weakest topic,
 * when the student learns — on the card's inner panel. Literal colours: it
 * stays dark on both themes.
 */
function MemorySummary({ sample = false }: { /** The locked preview's: sample notes and facts in place of the student's. */ sample?: boolean }) {
  const { state: live, profile, stats } = useStudy();
  const state = sample ? { ...live, memory: SAMPLE_MEMORY, settings: { ...live.settings, ai: { ...live.settings.ai, useMemory: true } } } : live;
  const ai = state.settings.ai;
  const { strong, weak } = strengths(stats);
  const days = daysToExam(profile);
  const latest = state.memory.reduce<string | null>((last, item) => (!last || item.updatedAt > last ? item.updatedAt : last), null);
  const time = state.memory.find((item) => item.key === "behavior:time")?.text.replace(/^Najczęściej uczy się /, "").replace(/\.$/, "");
  const examLine = `${profile.exam === "exploring" ? "Matura" : examName(profile)}${days > 0 ? ` · za ${plural(days, "dzień", "dni", "dni")}` : ""}`;
  const facts: Array<{ icon: IconComponent; tone?: string; label: string; value: string }> = sample ? sampleFacts(examLine) : [
    ...(profile.exam !== "exploring" ? [{ icon: CalendarClock, label: "Egzamin", value: examLine }] : []),
    ...(strong[0] && TOPICS[strong[0].topicId] ? [{ icon: TrendingUp, tone: "text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]", label: "Najmocniej", value: TOPICS[strong[0].topicId].name }] : []),
    ...(weak[0] && TOPICS[weak[0].topicId] ? [{ icon: TrendingDown, tone: "text-[#ea580c] [html[data-dashboard-theme=dark]_&]:text-[#fb923c]", label: "Najwięcej pracy", value: TOPICS[weak[0].topicId].name }] : []),
    ...(time ? [{ icon: Clock, label: "Uczy się", value: time }] : []),
  ];

  return (
    <section aria-labelledby="memory-summary" className="relative overflow-hidden rounded-cards border border-ash bg-white p-2">
      <WashPanel colors={washOf(AI_TINT)} />
      <div className="relative flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 pb-4 pt-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="memory-summary" className="text-lg font-semibold text-charcoal">
              Co o Tobie wiem
            </h2>
            {/* The locked preview shows nothing that reads as live (B7, 2026-11-20): no count, no freshness, no switch. */}
            {sample ? null : <Badge>{plural(state.memory.length, "wpis", "wpisy", "wpisów")}</Badge>}
          </div>
          {sample ? null : <p className="mt-1 text-sm text-steel">{latest ? `Zaktualizowano ${timeAgo(latest)}.` : "Pamięć uzupełni się po pierwszych treningach."}</p>}
        </div>
        {sample ? null : (
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-charcoal max-sm:px-0 max-sm:py-0", GLASS)}>
            <span aria-hidden className={cn("size-1.5 rounded-full", ai.useMemory ? "bg-[#16a34a]" : "bg-fog")} />
            {ai.useMemory ? "Pamięć włączona" : "Pamięć wyłączona"}
          </span>
        )}
      </div>
      {facts.length ? (
        <dl className={cn("relative grid grid-cols-1 gap-x-8 rounded-xl px-4 py-2 sm:grid-cols-2", GLASS)}>
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-h-11 min-w-0 items-center gap-3 max-sm:py-2 sm:h-11">
              <fact.icon className={cn("size-4 shrink-0", fact.tone ?? "text-steel")} strokeWidth={1.75} aria-hidden />
              <dt className="shrink-0 text-sm text-steel">{fact.label}</dt>
              <dd className="min-w-0 text-sm font-medium text-charcoal sm:truncate">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

/** A setting as dub sets one: its name and what it does on the left, the switch on the right. */
function MemorySetting({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-ash/70 px-6 py-5 last:border-b-0 sm:px-8">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-charcoal">{title}</p>
        <p className="mt-0.5 text-[13px] text-steel">{detail}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * One section of the notes, as a row of dub's settings card: the group's
 * name and purpose on the left; on the right its notes in one hairline list
 * — or one quiet line of what will appear — and "Dodaj wpis" under it.
 * Hidden while a search finds nothing in it.
 */
function MemorySectionRow({ group, items, stats, needle, sample = false }: { group: (typeof GROUPS)[number]; items: MemoryItem[]; stats: ReturnType<typeof useStudy>["stats"]; needle: string; /** The locked preview's: no "Dodaj wpis". */ sample?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const add = () => {
    if (text.trim()) addMemory(group.section, text, group.key === "habits" || group.key === "preferences" ? undefined : `group:${group.key}`);
    setText("");
    setAdding(false);
  };
  if (needle && !items.length) return null;
  return (
    <section aria-label={group.title} className="grid grid-cols-1 gap-x-10 gap-y-4 border-b border-ash/70 px-6 py-6 last:border-b-0 sm:px-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div>
        <h3 className="text-[15px] font-semibold text-charcoal">{group.title}</h3>
        <p className="mt-0.5 text-[13px] text-steel">{group.about}</p>
      </div>
      <div className="min-w-0">
        {items.length ? (
          <ul className="divide-y divide-ash/70 overflow-hidden rounded-lg border border-ash">
            {items.map((item) => (
              <MemoryEntry key={item.id} item={item} group={group.key} stats={stats} />
            ))}
          </ul>
        ) : (
          <p className="flex h-10 items-center rounded-lg border border-dashed border-smoke px-3 text-[13px] text-fog">{group.empty}</p>
        )}
        {sample ? null : adding ? (
          <form
            className="mt-2 flex gap-2 motion-safe:animate-fade-in"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <input autoFocus aria-label={`Nowy wpis: ${group.title}`} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setAdding(false); }} onBlur={() => { if (!text.trim()) setAdding(false); }} placeholder={group.example} className={field({ size: "h-9 w-full px-3 text-sm" })} />
            <Button type="submit" size="sm" disabled={!text.trim()}>
              Dodaj
            </Button>
          </form>
        ) : (
          <Button variant="ghost" size="xs" icon={Plus} onClick={() => setAdding(true)} className="mt-2 -ml-1 text-steel">
            Dodaj wpis
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * One note on one line: a topic Examax wrote by its name with its real
 * accuracy on the right (a short bar in the group's colour and the share),
 * a frequent mistake by its concept, anything else as the sentence it is;
 * "Twój wpis" marks one's own. Edit and remove take the right-hand place on hover.
 */
function MemoryEntry({ item, group, stats }: { item: MemoryItem; group: MemoryGroup; stats: ReturnType<typeof useStudy>["stats"] }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(item.text);
  const key = item.key ?? "";
  const topicId = item.source === "auto" && (key.startsWith("weak:") || key.startsWith("strong:")) ? key.split(":")[1] : null;
  const topic = topicId ? TOPICS[topicId] : null;
  const accuracy = topicId && stats[topicId] ? Math.round(stats[topicId].accuracy * 100) : null;
  const mistake = item.source === "auto" && key.startsWith("mistake:") ? key.split(":").slice(2).join(":") : null;
  const label = topic?.name ?? mistake ?? item.text;

  if (editing) {
    return (
      <li className="p-1.5">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) updateMemory(item.id, value);
            setEditing(false);
          }}
        >
          <input autoFocus aria-label="Wpis" value={value} onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEditing(false); }} className={field({ size: "h-8 w-full px-3 text-sm" })} />
          <Button type="submit" size="sm">
            <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="group/entry relative flex h-10 items-center gap-3 px-3 transition-colors hover:bg-canvas-muted">
      <span title={item.text} className="min-w-0 flex-1 truncate text-[13.5px] text-charcoal">
        {label}
      </span>
      <span className="flex shrink-0 items-center gap-2 transition-opacity sm:group-hover/entry:opacity-0 sm:group-focus-within/entry:opacity-0">
        {topic && accuracy !== null ? (
          <>
            <span aria-hidden className="hidden h-1 w-12 overflow-hidden rounded-full bg-paper-mist sm:block">
              <span className={cn("block h-full rounded-full", group === "weak" ? "bg-[#f97316]" : "bg-[#22c55e]")} style={{ width: `${Math.max(accuracy, 4)}%` }} />
            </span>
            <span className="w-9 text-right text-xs tabular-nums text-steel">{accuracy}%</span>
          </>
        ) : mistake ? (
          <span className="rounded-md bg-soft-amber px-1.5 py-0.5 text-[11px] font-medium text-[#b45309] [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]/15 [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]">Częsty błąd</span>
        ) : item.source === "user" ? (
          <span className="text-xs text-fog">Twój wpis</span>
        ) : null}
      </span>
      {/* On touch screens the actions keep their own place at the row's end; with a pointer they take the facts' place on hover. */}
      <span className="-mr-1.5 flex shrink-0 transition-opacity sm:absolute sm:right-1.5 sm:top-1/2 sm:mr-0 sm:-translate-y-1/2 sm:opacity-0 sm:group-hover/entry:opacity-100 sm:group-focus-within/entry:opacity-100">
        <button type="button" onClick={() => { setValue(item.text); setEditing(true); }} aria-label="Edytuj wpis" className="grid size-7 place-items-center rounded-md text-fog outline-none hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          <PencilLine className="size-3.5" strokeWidth={1.75} aria-hidden />
        </button>
        <button type="button" onClick={() => removeMemory(item.id)} aria-label="Usuń wpis" className="grid size-7 place-items-center rounded-md text-fog outline-none hover:bg-paper-mist hover:text-alert-red focus-visible:ring-2 focus-visible:ring-black/50">
          <X className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      </span>
    </li>
  );
}
