"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bot, CalendarClock, Check, ChevronDown, EllipsisVertical, X } from "lucide-react";
import { REPEAT_LABEL, ScheduleDialog, useTrainingBuilder } from "@/components/dashboard/TrainingBuilder";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useRunTemplate } from "@/components/dashboard/useRunTemplate";
import { plannedNext } from "@/lib/planned";
import { usePracticeUsage } from "@/lib/dashboard/data/practiceUsage";
import { aiTrainingsMade } from "@/lib/dashboard/limits";
import { PLAN_LIMITS, TRAINING_LENGTHS } from "@/lib/dashboard/plans";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { useAttachables } from "@/components/dashboard/ai/Thread";
import { Starter, TutorPicker, useOneRow } from "@/components/dashboard/ai/Workspace";
import { Popover } from "@/components/dashboard/Floating";
import { HERO_TILE, SubjectIcon } from "@/components/dashboard/TrainingCards";
import type { NavIconName } from "@/components/dashboard/NavIcon";
import { Frost, MenuItem, SUBJECT_HUE, ScoreBadge, SubjectMark, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { Badge, CHECKBOX_ON, UpgradeLink } from "@/components/dashboard/kit";
import { Button, ButtonLink, EmptyState, GhostCard, PageContent } from "@/components/dashboard/ui";
import { coveredTopics } from "@/lib/dashboard/bank";
import { tasks, topicsCount } from "@/lib/dashboard/content";
import { SUBJECT_DATA, TOPICS } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, limitMessage, TRAINING_LEVELS, SUBJECT_GENITIVE, chaptersFor, practiceLimit, recommendations, scoreAnswers, sessionsLeft, sessionsLeftText, timeAgo } from "@/lib/dashboard/engine";
import { nextDue, planTemplate } from "@/lib/dashboard/store";
import { MINUTES_PER_TASK, practiceFromText } from "@/lib/dashboard/tutor";
import type { Difficulty, PracticeConfig, PracticeMode, PracticeTemplate, Routine, SubjectId } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Trening's agent pages:
 *
 *   Trening z agentem   a practice builder, not a chat (round 16): one
 *                       line to describe the training, the round-11
 *                       starters under it, "Ostatnio przygotowane"; beside
 *                       it the start popup's card, live as the student
 *                       types, every fact a chip to change, and the one
 *                       black "Rozpocznij trening". It never leaves Trening;
 *                       a question goes to the chat by a quiet link.
 *   Zaplanowane         the student's own trainings with a day and an hour
 *                       ("Zaplanuj" in Nowy trening), by day, soonest first;
 *                       one missed stays on top. Started, moved or taken off
 *                       here; nothing starts by itself. A routine's next runs
 *                       (Korepetytor AI › Rutyny) join the same days.
 */

export function TrainingAgentView() {
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const lists = useAttachables();
  const [agentId, setAgentId] = useState("tutor");
  const openBuilder = useTrainingBuilder();
  const [draft, setDraft] = useState("");
  // The card follows the field a moment after the last key; the student's own edits on the chips win until the request changes.
  const [request, setRequest] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setRequest(draft), 300);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const [edits, setEdits] = useState<{ request: string; patch: Partial<PracticeConfig> }>({ request: "", patch: {} });
  const agent = state.agents.find((candidate) => candidate.id === agentId) ?? null;
  const recs = useMemo(() => recommendations(state, profile, stats, log), [state, profile, stats, log]);
  const parsed = useMemo(() => practiceFromText(request, state, profile), [request, state, profile]);
  const patch = edits.request === request ? edits.patch : {};
  const config: PracticeConfig = { ...parsed.config, ...patch };
  const edit = (next: Partial<PracticeConfig>) => setEdits({ request, patch: { ...patch, ...next } });

  const usage = usePracticeUsage({ fresh: true }).data;
  const allowance = PLAN_LIMITS[state.plan].aiTrainings;
  const made = aiTrainingsMade(state, usage);
  const spent = allowance !== null && made >= allowance;
  const minutes = Math.round(config.count * MINUTES_PER_TASK);
  const topicNames = config.topicIds.map((id) => TOPICS[id]?.name).filter((name): name is string => !!name);
  const line =
    parsed.weakest && !patch.topicIds
      ? topicNames.length === 1
        ? `Dobrałem Twój najsłabszy temat z ${SUBJECT_GENITIVE[config.subject]}.`
        : `Dobrałem ${topicNames.length} najsłabsze tematy z ${SUBJECT_GENITIVE[config.subject]}.`
      : topicNames.length
        ? `Zadania z ${topicNames.length === 1 ? "tematu" : "tematów"}: ${topicNames.join(", ")}.`
        : `Zadania z całego przedmiotu: ${SUBJECT_DATA[config.subject].name.toLowerCase()}.`;
  const go = () => {
    if (spent) return;
    void press("go", () => start(config, "ai", request.trim() || line));
  };

  // The round-11 starters, one row: each fills the field, so the card shows what it would make before anything starts.
  const first = recs.find((rec) => rec.source !== "diagnostic");
  const weak = lists.topics[0];
  const starters: Array<{ icon: NavIconName; label: string; onPick: () => void }> = [];
  if (weak) starters.push({ icon: "refresh", label: `Poćwicz: ${weak.label}`, onPick: () => setDraft(`20 minut, ${weak.label}`) });
  starters.push({ icon: "pencil", label: "20 min ze słabych", onPick: () => setDraft("20 minut z moich słabych tematów") });
  if (first?.topicId && TOPICS[first.topicId]) starters.push({ icon: "book", label: TOPICS[first.topicId].name, onPick: () => setDraft(`${TOPICS[first.topicId!].name}, 10 zadań`) });
  starters.push({ icon: "timer", label: "Test jak na egzaminie", onPick: () => setDraft(`15 zadań z ${SUBJECT_GENITIVE[profile.subjects[0] ?? "math"]}, tryb testu`) });

  const { row, fits } = useOneRow(starters.length);

  const prepared = state.practices
    .filter((practice) => practice.profileId === profile.id && practice.origin === "ai")
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .slice(0, 5);

  // "Quizy od Korepetytora AI" are Pro (lib/pricing.ts): on Free the one gate, and the student's own builder — practice is never locked.
  if (allowance === 0)
    return (
      <PageContent title="Trening z Korepetytorem">
        <EmptyState
          title="Quizy od Korepetytora AI"
          description={
            <>
              Korepetytor układa trening z tematów, w których robisz najwięcej błędów.{" "}
              <button type="button" onClick={() => openBuilder()} className="font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                Ułóż trening sam
              </button>
            </>
          }
          card={() => <GhostCard icon={Bot} />}
          actions={<UpgradeLink>Przejdź na Pro</UpgradeLink>}
        />
      </PageContent>
    );

  return (
    <PageContent title="Trening z Korepetytorem" controls={<TutorPicker current={agentId} onPick={setAgentId} />} wide>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col">
          <h2 className="text-balance text-[26px] font-medium leading-9 tracking-[-0.02em] text-charcoal">Jaki trening przygotować?</h2>
          {/* One line, as the composer: what to practise, how long, how hard. Enter starts what the card shows. */}
          <form
            className="mt-5 flex items-center gap-2 rounded-2xl border border-ash bg-white p-1.5 pl-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-[border-color,box-shadow] focus-within:border-smoke focus-within:shadow-[0_0_0_4px_rgb(0_0_0/0.04)]"
            onSubmit={(event) => {
              event.preventDefault();
              go();
            }}
          >
            <label htmlFor="agent-request" className="sr-only">
              Opisz trening
            </label>
            <input id="agent-request" value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus autoComplete="off" placeholder="Na przykład: 30 minut, funkcja kwadratowa, poziom matury" className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-charcoal outline-none placeholder:text-silver" />
            {draft ? (
              <button type="button" onClick={() => setDraft("")} aria-label="Wyczyść" className="grid size-8 place-items-center rounded-lg text-fog outline-none hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </form>
          {/* The AI is counted in study sessions (engine `sessionsLeftText`, as the builder's Korepetytor AI). Only at the plan's monthly cap does the quiz count show, as it is why "Ułóż" is off. */}
          {allowance !== 0 ? (
            <p className="mt-2 px-1 text-[13px] tabular-nums text-fog">
              {spent ? `Quizy od AI: ${made} z ${allowance} w tym miesiącu · kolejne od 1. dnia następnego miesiąca` : sessionsLeftText(sessionsLeft(state)) ? `Sesje nauki: ${sessionsLeftText(sessionsLeft(state))}` : limitMessage(sessionsLeft(state).by, state)}
            </p>
          ) : null}
          <ul ref={row} aria-label="Na początek" className="mt-4 flex flex-wrap gap-2">
            {starters.map((starter, index) => (
              <li key={starter.label} hidden={index >= fits}>
                <Starter {...starter} />
              </li>
            ))}
          </ul>

        </div>

        {/* The training as it will start: the start popup's card, every fact a chip that opens its own choice. */}
        <aside aria-label="Podgląd treningu" className="overflow-hidden rounded-largecards border border-ash bg-white lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="relative isolate flex h-40 items-center justify-center overflow-hidden bg-canvas-muted">
            <Frost tint={SUBJECT_HUE[config.subject]} from="below" />
            <div className={cn(HERO_TILE, "!size-[96px] !rounded-[24px]")}>
              <SubjectIcon spec={{ subject: config.subject }} />
            </div>
          </div>
          <div className="flex flex-col p-5">
            <p className="flex items-center gap-2 text-[13px] text-steel">
              <AgentFace agent={agent} size={20} still />
              <span className="min-w-0">{line}</span>
            </p>
            <h3 className="mt-3 text-lg font-semibold text-charcoal">{config.title}</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <ChipMenu label={SUBJECT_DATA[config.subject].name} title="Przedmiot" options={profile.subjects.map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name }))} value={config.subject} onPick={(subject) => edit({ subject: subject as SubjectId, topicIds: [], title: SUBJECT_DATA[subject as SubjectId].name })} />
              <TopicsChip subject={config.subject} chosen={config.topicIds} onChange={(topicIds) => edit({ topicIds, title: topicIds.length === 1 ? (TOPICS[topicIds[0]]?.name ?? config.title) : topicIds.length ? "Wybrane tematy" : SUBJECT_DATA[config.subject].name })} />
              <ChipMenu label={tasks(config.count)} title="Liczba zadań" options={[...new Set([...TRAINING_LENGTHS, config.count])].filter((value) => value <= practiceLimit(state)).sort((a, b) => a - b).map((value) => ({ value: String(value), label: tasks(value) }))} value={String(config.count)} onPick={(value) => edit({ count: Number(value) })} />
              <ChipMenu label={`Poziom: ${DIFFICULTY_LABEL[config.difficulty].toLowerCase()}`} title="Poziom" options={TRAINING_LEVELS.map((value) => ({ value, label: DIFFICULTY_LABEL[value] }))} value={config.difficulty} onPick={(value) => edit({ difficulty: value as Difficulty })} />
              <ChipMenu label={MODE_LABEL[config.mode]} title="Tryb" options={(Object.keys(MODE_LABEL) as PracticeMode[]).map((value) => ({ value, label: MODE_LABEL[value] }))} value={config.mode} onPick={(value) => edit({ mode: value as PracticeMode })} />
              <span className="inline-flex h-7 items-center rounded-md px-2 text-[13px] tabular-nums text-fog">około {minutes} min</span>
            </div>
            <Button size="lg" className="mt-5 w-full" shortcut="↵" busy={busy("go")} disabled={spent} onClick={go}>
              Rozpocznij trening
            </Button>
            <Link href={`/dashboard/tutor?q=${encodeURIComponent(request.trim() || `Ułóż mi trening: ${config.title}`)}`} className="mt-3 self-center rounded-sm text-[13px] text-steel underline decoration-ash underline-offset-4 outline-none hover:text-charcoal hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
              Omów w rozmowie →
            </Link>
          </div>
        </aside>

        {/* Below the card on a phone, under the field on a wide screen. */}
        {prepared.length ? (
          <section aria-labelledby="agent-recent" className="min-w-0 lg:col-start-1 lg:mt-4">
            <h3 id="agent-recent" className="text-[15px] font-medium text-charcoal">
              Ostatnio przygotowane
            </h3>
            <ul className="mt-3 flex flex-col divide-y divide-ash rounded-xl border border-ash bg-white">
              {prepared.map((practice) => {
                const live = practice.status === "in_progress";
                const score = scoreAnswers(practice.questionIds, practice.answers);
                return (
                  <li key={practice.id}>
                    <Link href={live ? `/dashboard/training/session/${practice.id}` : `/dashboard/training/${practice.id}`} className="flex h-12 items-center gap-3 px-4 outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted">
                      <SubjectMark subject={practice.subject} />
                      <span className="min-w-0 flex-1 truncate text-sm text-charcoal">
                        {practice.title}
                        <span className="text-[13px] text-fog"> · {tasks(practice.questionIds.length)}</span>
                      </span>
                      {live ? (
                        <Badge tone="blue">
                          W toku · {Object.keys(practice.answers).length}/{practice.questionIds.length}
                        </Badge>
                      ) : (
                        <ScoreBadge percent={score.percent} />
                      )}
                      <span className="hidden w-24 shrink-0 text-right text-[13px] tabular-nums text-fog sm:block">{timeAgo(practice.createdAt)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </PageContent>
  );
}

/** One fact of the card as a chip: a click opens its choices in a small popover. */
function ChipMenu({ label, title, options, value, onPick }: { label: string; title: string; options: Array<{ value: string; label: string }>; value: string; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={title}
      className="w-48 p-1"
      trigger={(props) => (
        <button type="button" {...props} className={cn("inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[13px] text-charcoal outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", open ? "border-smoke bg-paper-mist" : "border-ash bg-white hover:border-smoke")}>
          {label}
          <ChevronDown className="size-3 text-fog" aria-hidden />
        </button>
      )}
    >
      <div role="listbox" aria-label={title} className="flex flex-col">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={option.value === value}
            onClick={() => {
              onPick(option.value);
              setOpen(false);
            }}
            className="flex h-8 items-center justify-between gap-2 rounded-md px-2 text-left text-sm text-charcoal outline-none hover:bg-paper-mist focus-visible:bg-paper-mist"
          >
            {option.label}
            {option.value === value ? <Check className="size-3.5 text-electric-blue" aria-hidden /> : null}
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** The topics chip: the subject's topics that have tasks, as checkboxes; none means the whole subject. */
function TopicsChip({ subject, chosen, onChange }: { subject: SubjectId; chosen: string[]; onChange: (topicIds: string[]) => void }) {
  const { state, profile, stats } = useStudy();
  const [open, setOpen] = useState(false);
  const covered = useMemo(() => coveredTopics(subject), [subject]);
  const options = chaptersFor(profile, state, stats, subject)
    .flatMap((chapter) => chapter.topics)
    .filter((topic) => covered.has(topic.id))
    .slice(0, 12);
  const label = chosen.length === 0 ? "Cały przedmiot" : chosen.length === 1 ? (TOPICS[chosen[0]]?.name ?? "1 temat") : topicsCount(chosen.length);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Tematy"
      className="w-64 p-1"
      trigger={(props) => (
        <button type="button" {...props} className={cn("inline-flex h-7 max-w-full items-center gap-1 rounded-md border px-2 text-[13px] text-charcoal outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", open ? "border-smoke bg-paper-mist" : "border-ash bg-white hover:border-smoke")}>
          <span className="truncate">{label}</span>
          <ChevronDown className="size-3 shrink-0 text-fog" aria-hidden />
        </button>
      )}
    >
      <div role="group" aria-label="Tematy" className="flex max-h-72 flex-col overflow-y-auto">
        {options.map((topic) => {
          const on = chosen.includes(topic.id);
          return (
            <button key={topic.id} type="button" role="checkbox" aria-checked={on} onClick={() => onChange(on ? chosen.filter((id) => id !== topic.id) : [...chosen, topic.id])} className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm text-charcoal outline-none hover:bg-paper-mist focus-visible:bg-paper-mist">
              <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded border", on ? CHECKBOX_ON : "border-smoke bg-white [html[data-dashboard-theme=dark]_&]:bg-transparent")}>{on ? <Check className="size-3" strokeWidth={3} /> : null}</span>
              <span className="truncate">{topic.name}</span>
            </button>
          );
        })}
      </div>
    </Popover>
  );
}

const WEEKDAY_LONG = new Intl.DateTimeFormat("pl-PL", { weekday: "long" });
const DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });
const ROUTINE_LABEL: Record<Exclude<Routine["type"], "reminder">, string> = { study: "Nauka", review: "Powtórka" };

/** A row of Zaplanowane: a planned training, or a routine's run. */
type PlanEntry = { key: string; at: Date } & ({ template: PracticeTemplate; past: boolean } | { routine: Routine });

export function ScheduledView() {
  const { state, profile } = useStudy();
  const openBuilder = useTrainingBuilder();
  const now = new Date();
  const templates = state.templates.filter((template) => template.planned && (!template.profileId || template.profileId === profile.id));
  // The last start of each planned training: a repeating one already done today shows its next time.
  const startedAt = new Map<string, string>();
  for (const { templateId, createdAt } of state.practices) if (templateId && createdAt > (startedAt.get(templateId) ?? "")) startedAt.set(templateId, createdAt);
  const planned = templates.flatMap((template): PlanEntry[] => {
    const at = plannedNext(template.planned!, now, startedAt.get(template.id));
    // A one-off that wasn't started stays, marked as past, until it is started, moved or removed.
    return at ? [{ key: template.id, at, template, past: !template.planned!.repeat && at < now }] : [];
  });
  const routines = state.routines.filter((routine) => routine.profileId === profile.id && routine.active && routine.type !== "reminder");
  const runs = routines.flatMap((routine): PlanEntry[] => {
    // The next seven days' runs, as before: one a day the routine is on, or the one before the exam.
    const next = nextDue(routine, profile, now);
    if (routine.beforeExamDays !== undefined) return next && next.getTime() < now.getTime() + 7 * 86_400_000 ? [{ key: routine.id, at: next, routine }] : [];
    const [hours, minutes] = routine.time.split(":").map(Number);
    return Array.from({ length: 7 }, (_, ahead) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hours, minutes))
      .filter((at) => at > now && routine.days.includes(((at.getDay() + 6) % 7) + 1))
      .map((at) => ({ key: `${routine.id}-${at.getTime()}`, at, routine }));
  });
  // dub's calendar list: what was missed first, then every day that has something.
  const entries = [...planned, ...runs].sort((a, b) => a.at.getTime() - b.at.getTime());
  const missed = entries.filter((entry) => "past" in entry && entry.past);
  const days = new Map<string, PlanEntry[]>();
  for (const entry of entries) if (!missed.includes(entry)) days.set(entry.at.toDateString(), [...(days.get(entry.at.toDateString()) ?? []), entry]);

  return (
    <PageContent
      title="Zaplanowane"
      wide
      controls={
        <ButtonLink href="/dashboard/tutor/routines" variant="secondary" icon={CalendarClock}>
          Rutyny
        </ButtonLink>
      }
    >
      {entries.length ? (
        <div className="flex flex-col gap-5">
          {missed.length ? <PlanGroup title="Po terminie" entries={missed} /> : null}
          {[...days].map(([day, own]) => {
            const today = day === now.toDateString();
            return <PlanGroup key={day} title={today ? "Dziś" : WEEKDAY_LONG.format(own[0].at).replace(/^./, (letter) => letter.toUpperCase())} date={DAY.format(own[0].at)} today={today} entries={own} />;
          })}
        </div>
      ) : (
        <EmptyState
          title="Nic nie jest jeszcze zaplanowane"
          description="Ustaw dzień i godzinę w nowym treningu, a pojawi się tutaj."
          card={() => <GhostCard icon={CalendarClock} />}
          actions={
            <Button icon={CalendarClock} onClick={() => openBuilder()}>
              Nowy trening
            </Button>
          }
        />
      )}
    </PageContent>
  );
}

function PlanGroup({ title, date, today = false, entries }: { title: string; date?: string; today?: boolean; entries: PlanEntry[] }) {
  return (
    <section>
      <h2 className={cn("flex items-baseline gap-2 text-sm", today ? "font-medium text-electric-blue" : "text-charcoal")}>
        {title}
        {date ? <span className="text-xs font-normal tabular-nums text-fog">{date}</span> : null}
      </h2>
      <ul className="mt-2 flex flex-col gap-2">
        {entries.map((entry) => ("template" in entry ? <PlannedTraining key={entry.key} template={entry.template} at={entry.at} past={entry.past} today={today} /> : <RoutineRun key={entry.key} routine={entry.routine} at={entry.at} today={today} />))}
      </ul>
    </section>
  );
}

const planRow = (today: boolean) => cn("flex items-center gap-4 rounded-cards border bg-white px-4 py-3", today ? "border-electric-blue/40" : "border-ash");

/** A planned training: started, moved or taken off the plan. The saved training itself stays in Zapisane. */
function PlannedTraining({ template, at, past, today }: { template: PracticeTemplate; at: Date; past: boolean; today: boolean }) {
  const { state } = useStudy();
  const { notify } = useDashboard();
  const run = useRunTemplate();
  const [menu, setMenu] = useState(false);
  // Each opening starts the dialog from the plan as it is now.
  const [moving, setMoving] = useState<number | null>(null);
  const { press, busy } = useStartPress();
  const unplan = () => {
    planTemplate(template.id, null);
    notify("Usunięto z planu.");
  };
  return (
    <li className={planRow(today)}>
      <span className={cn("shrink-0 text-sm tabular-nums", past ? "text-fog" : "w-12 text-charcoal")}>{past ? `${DAY.format(at)}, ${TIME.format(at)}` : TIME.format(at)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-charcoal">{template.title}</span>
        <span className="mt-0.5 block truncate text-xs text-fog">
          {SUBJECT_DATA[template.subject].name} · {tasks(template.count)}
        </span>
      </span>
      {template.planned?.repeat ? <Badge>{REPEAT_LABEL[template.planned.repeat]}</Badge> : null}
      <NeedsConnection>
        <Button variant="secondary" size="sm" busy={busy("go")} onClick={() => void press("go", () => run(template))}>
          Rozpocznij
        </Button>
      </NeedsConnection>
      <Popover
        open={menu}
        onOpenChange={setMenu}
        label="Opcje"
        className="w-48 p-1"
        trigger={(props) => (
          <button type="button" {...props} aria-label={`Opcje: ${template.title}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <EllipsisVertical className="size-4" aria-hidden />
          </button>
        )}
      >
        <div role="menu">
          <MenuItem
            icon={CalendarClock}
            onClick={() => {
              setMenu(false);
              setMoving(Date.now());
            }}
          >
            Zmień termin
          </MenuItem>
          <MenuItem
            icon={X}
            onClick={() => {
              setMenu(false);
              unplan();
            }}
          >
            Usuń z planu
          </MenuItem>
        </div>
      </Popover>
      <ScheduleDialog move key={moving} open={moving !== null} onClose={() => setMoving(null)} value={template.planned ? { ...template.planned, at: at.toISOString() } : null} plan={state.plan} onSave={(planned) => (planned ? planTemplate(template.id, planned) : unplan())} />
    </li>
  );
}

function RoutineRun({ routine, at, today }: { routine: Routine; at: Date; today: boolean }) {
  const { state } = useStudy();
  const agent = state.agents.find((candidate) => candidate.id === routine.agentId) ?? null;
  return (
    <li className={planRow(today)}>
      <span className="w-12 shrink-0 text-sm tabular-nums text-charcoal">{TIME.format(at)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-charcoal">{routine.title}</span>
        <span className="mt-0.5 block truncate text-xs text-fog">
          {SUBJECT_DATA[routine.subject].name} · {routine.minutes} min · {agent?.name ?? "Korepetytor AI"}
        </span>
      </span>
      <Badge>{ROUTINE_LABEL[routine.type as Exclude<Routine["type"], "reminder">]}</Badge>
    </li>
  );
}
