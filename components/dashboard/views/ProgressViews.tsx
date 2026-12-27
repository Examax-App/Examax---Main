"use client";

import { PromptText } from "@/components/dashboard/practice/Question";
import { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, CalendarDays, ChartLine, Filter, ListChecks, ListFilter, MousePointerClick, Sparkles, Zap } from "lucide-react";
import { ActivityHeatmap, Funnel, MiniTrend, TimeChart } from "@/components/dashboard/charts";
import { CardHeader, ProGate, StatFigure, StatTabs, SubTabs, Tabs } from "@/components/dashboard/kit";
import { GLASS, SubjectMark, WashPanel, useStudy, washOf } from "@/components/dashboard/pieces";
import { SUBJECT_INK } from "@/components/dashboard/practice/Report";
import { AnswersGapLine, AnswersGapPage, useAnswersGap } from "@/components/dashboard/AnswersGap";
import { useTrainingBuilder } from "@/components/dashboard/TrainingBuilder";
import { Button, ButtonLink, Card, EmptyState, FilterMenu, GhostCard, ListFooter, MiniEmpty, PageContent, SelectMenu } from "@/components/dashboard/ui";
import { getQuestion } from "@/lib/dashboard/bank";
import { DAY_RANGES, pluralWord } from "@/lib/dashboard/content";
import { CHAPTER_BY_ID, SUBJECT_DATA, SUBJECT_SHORT, TOPICS } from "@/lib/dashboard/curriculum";
import { accuracyBetween, answersInLastDays, activityGrid, activityLevel, chaptersFor, rangeStart, dayKey, daySeries, formatDateTime, mistakesByConcept, practisedCount, readiness, scopeTopics, sessionLog, strengths, type AnswerRecord } from "@/lib/dashboard/engine";
import { useHeldSessions } from "@/lib/dashboard/history";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import type { SubjectId } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Postępy — "how am I improving?", not "how many hours" (fullPlatform.md
 * §41–47).
 *
 *   Postępy    dub's Analytics page (screenshots "analitics", 02, 03): three
 *              joined figures that pick the chart, the line or dub's funnel,
 *              then topic completion, accuracy over the last hundred
 *              answers and the month's improvement (§43), and two breakdown
 *              cards with tabs and sub-tabs.
 *   Aktywność  dub's Events page (screenshots "activity", 04): stat cards
 *              with small trends, the year's activity graph (§44), and the
 *              table of every answer.
 *   Wyniki     strong and weak topics (§45), the readiness estimate (§46,
 *              Pro), the mistake analysis (Pro), and "why?" put to the
 *              tutor (§47).
 */

const SUBJECT_GROUP = (subjects: SubjectId[]) => [{ label: "Przedmiot", options: subjects.map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name, icon: SUBJECT_DATA[subject].icon })) }];

function useFilteredLog(filters: string[]) {
  const study = useStudy();
  const subjects = filters.map((key) => key.split(":")[1]) as SubjectId[];
  const log = useMemo(() => {
    const picked = filters.map((key) => key.split(":")[1]);
    return picked.length ? study.log.filter((record) => picked.includes(record.subject)) : study.log;
  }, [study.log, filters]);
  return { ...study, log, subjects, gap: useAnswersGap(study.state, study.log.length) };
}

/* ── Postępy ─────────────────────────────────────────────────────────────── */

const METRICS = [
  { key: "answered", label: "Odpowiedzi", color: "#3b82f6", dot: "bg-[#60a5fa]" },
  { key: "correct", label: "Poprawne", color: "#a855f7", dot: "bg-[#c084fc]" },
  { key: "solo", label: "Bez podpowiedzi", color: "#14b8a6", dot: "bg-[#2dd4bf]" },
] as const;

type MetricKey = (typeof METRICS)[number]["key"];

export function ProgressView() {
  const [filters, setFilters] = useState<string[]>([]);
  const [range, setRange] = useState("30");
  const [metric, setMetric] = useState<MetricKey>("answered");
  const [view, setView] = useState<"line" | "funnel">("line");
  const { state, profile, log, subjects, gap } = useFilteredLog(filters);
  const days = Number(range);
  const windowed = answersInLastDays(log, days);
  const totals = { answered: windowed.length, correct: windowed.filter((record) => record.correct).length, solo: windowed.filter((record) => record.correct && !record.hints).length };
  // §43: the share of correct answers against the equal period before this one, in the rounded figures the student sees.
  const previous = accuracyBetween(log, days, days * 2).accuracy;
  const improvement = previous !== null && totals.answered ? Math.round((totals.correct / totals.answered) * 100) - Math.round(previous * 100) : null;

  const base = daySeries(state, profile.id, days, subjects.length === 1 ? subjects[0] : undefined);
  const solo = new Map<string, number>();
  for (const record of windowed) if (record.correct && !record.hints) solo.set(dayKey(record.at), (solo.get(dayKey(record.at)) ?? 0) + 1);
  const series = base.map((point) => (metric === "answered" ? point.answered : metric === "correct" ? point.correct : (solo.get(point.day) ?? 0)));
  const max = Math.max(4, Math.ceil(Math.max(...series) / 4) * 4);
  const current = METRICS.find((entry) => entry.key === metric)!;

  if (gap === "loading" || gap === "failed") return <AnswersGapPage title="Postępy" gap={gap} />;

  // Day one: no zero KPIs or flat charts — the page's own empty state, the diagnostic as its one action.
  if (!log.length && !filters.length) {
    return (
      <PageContent title="Postępy" wide>
        <EmptyState title="Postępy pojawią się po pierwszych zadaniach" description="Po kilku treningach zobaczysz tu aktywność, poprawność i to, jak rośnie Twoja gotowość." card={() => <GhostCard icon={BarChart3} />} actions={<ButtonLink href="/dashboard/training/recommended">Zacznij od quizu diagnostycznego</ButtonLink>} />
      </PageContent>
    );
  }

  return (
    <PageContent title="Postępy" wide>
      <AnswersGapLine gap={gap} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <FilterMenu icon={ListFilter} groups={SUBJECT_GROUP(profile.subjects)} value={filters} onChange={setFilters} />
          <SelectMenu icon={CalendarDays} label="Okres" options={DAY_RANGES} value={range} onChange={setRange} />
        </div>
        <div className="flex gap-2">
          <ButtonLink href={`/dashboard/tutor?q=${encodeURIComponent("Jak mi idzie i co poprawić?")}`} variant="secondary" size="lg" icon={Zap}>
            Zapytaj o postępy
          </ButtonLink>
        </div>
      </div>

      <Card className="mt-3 overflow-hidden">
        <StatTabs
          label="Wskaźnik"
          className="border-b border-ash"
          steps
          indicator={view === "line"}
          value={metric}
          onChange={setMetric}
          tabs={METRICS.map((candidate) => ({
            value: candidate.key,
            label: candidate.label,
            dot: candidate.dot,
            figure: (
              <StatFigure
                note={
                  candidate.key === "correct" ? (
                    <>
                      {totals.answered ? <span className="text-sm tabular-nums text-fog">{Math.round((totals.correct / totals.answered) * 100)}%</span> : null}
                      {improvement !== null ? <span className="whitespace-nowrap text-xs tabular-nums text-fog">{improvement === 0 ? "bez zmian" : `${improvement > 0 ? "+" : "−"}${Math.abs(improvement)} pkt proc.`}</span> : null}
                    </>
                  ) : null
                }
              >
                {totals[candidate.key]}
              </StatFigure>
            ),
          }))}
        />
        <div className="relative p-5 sm:p-7">
          <div role="group" aria-label="Widok wykresu" className="absolute right-4 top-4 z-10 flex gap-0.5 rounded-lg border border-ash bg-canvas-muted p-0.5">
            {[
              { value: "line" as const, icon: ChartLine, label: "Wykres" },
              { value: "funnel" as const, icon: Filter, label: "Lejek" },
            ].map((option) => (
              <button key={option.value} type="button" aria-pressed={view === option.value} aria-label={option.label} onClick={() => setView(option.value)} className={cn("grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", view === option.value ? "bg-white text-charcoal shadow-subtle ring-1 ring-ash" : "text-fog hover:text-charcoal")}>
                <option.icon className="size-3.5" strokeWidth={1.75} aria-hidden />
              </button>
            ))}
          </div>
          {view === "line" ? (
            <TimeChart key={`${metric}-${days}`} values={series} max={max} ticks={[max, (max * 3) / 4, max / 2, max / 4, 0].map((tick) => String(Math.round(tick)))} label={current.label} color={current.color} className="pt-6" />
          ) : totals.answered ? (
            <Funnel className="pt-6" stages={METRICS.map((entry) => ({ label: entry.label, value: totals[entry.key], color: entry.color }))} />
          ) : (
            <MiniEmpty icon={Filter}>Lejek pojawi się po pierwszych odpowiedziach w wybranym okresie.</MiniEmpty>
          )}
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TopicBreakdown log={windowed} subjects={profile.subjects} />
        <SourceBreakdown log={windowed} subjects={profile.subjects} />
      </div>
    </PageContent>
  );
}

/**
 * dub's breakdown row: a tinted bar behind the label, sized by its share, and
 * the figure on the right. `display` replaces the bare value ("88%",
 * "5 z 13"), `sub` follows the label in grey, and `after` sits beside a
 * linked row without being part of its link.
 */
function BarRow({ label, sub, value, top, display, href, tint, mark, after }: { label: string; sub?: string; value: number; top: number; display?: string; href?: string; tint: string; mark?: React.ReactNode; after?: React.ReactNode }) {
  const body = (
    <>
      <span className="relative flex h-full min-w-0 flex-1 items-center">
        <span aria-hidden className={cn("absolute inset-y-0 left-0 rounded-md transition-[width] duration-500", tint)} style={{ width: `${Math.max(6, (value / Math.max(1, top)) * 100)}%` }} />
        <span className="relative flex min-w-0 flex-1 items-center gap-2 px-2">
          {mark}
          <span className="truncate text-sm text-charcoal">
            {label}
            {sub ? <span className="text-fog"> · {sub}</span> : null}
          </span>
        </span>
      </span>
      <span className="min-w-12 shrink-0 pl-3 text-right text-sm tabular-nums text-steel">{display ?? value}</span>
    </>
  );
  return (
    <li className={after ? "group/row relative" : undefined}>
      {href ? (
        <Link href={href} className="relative flex h-8 min-w-0 flex-1 items-center rounded-md outline-none hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50">
          {body}
        </Link>
      ) : (
        <div className="relative flex h-8 items-center">{body}</div>
      )}
      {after ? <span className="absolute right-14 top-1/2 -translate-y-1/2">{after}</span> : null}
    </li>
  );
}

function TopicBreakdown({ log, subjects }: { log: AnswerRecord[]; subjects: SubjectId[] }) {
  const [tab, setTab] = useState<"topics" | "chapters">("topics");
  const [subject, setSubject] = useState<SubjectId>(subjects[0]);
  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of log) {
      if (record.subject !== subject) continue;
      const key = tab === "topics" ? record.topicId : (TOPICS[record.topicId]?.chapterId ?? record.topicId);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [log, subject, tab]);
  return (
    <Card className="flex min-h-80 flex-col overflow-hidden" as="section">
      <div className="flex items-center justify-between border-b border-ash pl-2 pr-4">
        <Tabs label="Podział" size="sm" className="border-b-0" value={tab} onChange={setTab} tabs={[{ value: "topics", label: "Tematy" }, { value: "chapters", label: "Działy" }]} />
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-fog">
          <ListChecks className="size-3.5" strokeWidth={1.75} aria-hidden />
          Odpowiedzi
        </span>
      </div>
      <div className="border-b border-ash bg-canvas-muted px-4 py-2">
        <SubTabs label="Przedmiot" value={subject} onChange={setSubject} tabs={subjects.map((candidate) => ({ value: candidate, label: SUBJECT_SHORT[candidate] }))} />
      </div>
      <div className="flex flex-1 flex-col p-3">
        {rows.length ? (
          <ul className="flex flex-col gap-1">
            {/* A task can be tagged with a whole chapter: its name, and no topic page to open. */}
            {rows.map(([key, value]) => (
              <BarRow key={key} label={(tab === "topics" ? TOPICS[key]?.name : undefined) ?? CHAPTER_BY_ID[key]?.name ?? key} value={value} top={rows[0][1]} tint="bg-[#dbeafe] [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/20" href={tab === "topics" && TOPICS[key] ? `/dashboard/roadmap/topics/${encodeURIComponent(key)}` : undefined} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
            <BarChart3 className="size-5 text-silver" strokeWidth={1.75} aria-hidden />
            <p className="max-w-60 text-pretty text-sm text-fog">Brak odpowiedzi w wybranym okresie.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

function SourceBreakdown({ log, subjects }: { log: AnswerRecord[]; subjects: SubjectId[] }) {
  const [tab, setTab] = useState<"subjects" | "sources">("subjects");
  const rows =
    tab === "subjects"
      ? subjects.map((subject) => ({ key: subject, label: SUBJECT_DATA[subject].name, value: log.filter((record) => record.subject === subject).length, mark: <SubjectMark subject={subject} size="xs" /> }))
      : [
          { key: "practice", label: "Treningi", value: log.filter((record) => record.source === "practice").length, mark: null },
          { key: "simulation", label: "Symulacje", value: log.filter((record) => record.source === "simulation").length, mark: null },
          { key: "hints", label: "Z podpowiedzią", value: log.filter((record) => record.hints > 0).length, mark: null },
          { key: "ai", label: "Z wyjaśnieniem AI", value: log.filter((record) => record.ai).length, mark: null },
        ];
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Card className="flex min-h-80 flex-col overflow-hidden" as="section">
      <div className="flex items-center justify-between border-b border-ash pl-2 pr-4">
        <Tabs label="Podział" size="sm" className="border-b-0" value={tab} onChange={setTab} tabs={[{ value: "subjects", label: "Przedmioty" }, { value: "sources", label: "Źródła" }]} />
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-fog">
          <ListChecks className="size-3.5" strokeWidth={1.75} aria-hidden />
          Odpowiedzi
        </span>
      </div>
      <div className="flex flex-1 flex-col p-3">
        {log.length ? (
          <ul className="flex flex-col gap-1">
            {rows.map((row) => (
              <BarRow key={row.key} label={row.label} value={row.value} top={top} tint="bg-[#ede9fe] [html[data-dashboard-theme=dark]_&]:bg-[#a78bfa]/20" mark={row.mark} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
            <BarChart3 className="size-5 text-silver" strokeWidth={1.75} aria-hidden />
            <p className="max-w-60 text-pretty text-sm text-fog">Brak odpowiedzi w wybranym okresie.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ── Aktywność ───────────────────────────────────────────────────────────── */

const RANGES = [
  { value: "1", label: "Ostatnie 24 godziny" },
  { value: "7", label: "Ostatnie 7 dni" },
  { value: "30", label: "Ostatnie 30 dni" },
  { value: "90", label: "Ostatnie 3 miesiące" },
  { value: "3650", label: "Od początku" },
];

const PAGE = 25;

export function ActivityView() {
  const openBuilder = useTrainingBuilder();
  const [filters, setFilters] = useState<string[]>([]);
  const [range, setRange] = useState("30");
  const [stat, setStat] = useState<"answered" | "practices" | "minutes">("answered");
  const [page, setPage] = useState(0);
  const { state, profile, log, subjects, gap } = useFilteredLog(filters);
  const days = Number(range);
  const since = rangeStart(days);
  const rows = log.filter((record) => new Date(record.at).getTime() >= since).reverse();
  const trend = daySeries(state, profile.id, Math.min(days, 30), subjects.length === 1 ? subjects[0] : undefined);
  const practices = sessionLog(state, profile.id).filter((session) => session.kind === "practice" && new Date(session.finishedAt).getTime() >= since && (!subjects.length || subjects.includes(session.subject)));
  const minutes = Math.round(rows.reduce((sum, record) => sum + record.ms, 0) / 60_000);
  const stats = [
    { key: "answered" as const, label: "Odpowiedzi", value: String(rows.length), trend: trend.map((point) => point.answered) },
    { key: "practices" as const, label: "Treningi", value: String(practices.length), trend: trend.map((point) => point.practices) },
    { key: "minutes" as const, label: "Czas nauki", value: `${minutes} min`, trend: trend.map((point) => point.minutes) },
  ];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  useHeldSessions(shown.filter((record) => !getQuestion(record.questionId)).map((record) => record.sourceId));
  const GRID = "grid-cols-[1fr_1.6fr_1.2fr_0.9fr_0.6fr_0.9fr]";

  if (gap === "loading" || gap === "failed") return <AnswersGapPage title="Aktywność" gap={gap} />;

  return (
    <PageContent title="Aktywność" wide>
      <AnswersGapLine gap={gap} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <FilterMenu icon={ListFilter} groups={SUBJECT_GROUP(profile.subjects)} value={filters} onChange={(value) => { setFilters(value); setPage(0); }} />
          <SelectMenu icon={CalendarDays} label="Okres" options={RANGES} value={range} onChange={(value) => { setRange(value); setPage(0); }} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map((item) => {
          const selected = item.key === stat;
          return (
            <button key={item.key} type="button" aria-pressed={selected} onClick={() => setStat(item.key)} className={cn("flex items-end justify-between gap-4 rounded-cards border bg-white px-5 py-4 text-left outline-none transition-[border-color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-black/50", selected ? "border-charcoal ring-1 ring-charcoal" : "border-ash hover:border-smoke")}>
              <span className="shrink-0 whitespace-nowrap">
                <span className="block text-sm text-steel">{item.label}</span>
                <span className="mt-2 block text-2xl font-medium tabular-nums text-charcoal">{item.value}</span>
              </span>
              <MiniTrend values={item.trend} className="min-w-0 max-w-36 flex-1" />
            </button>
          );
        })}
      </div>

      <Card className="mt-4 p-4" as="section">
        <CardHeader title="Ostatni rok" />
        <ActivityHeatmap cells={activityGrid(state, profile.id, 53)} level={activityLevel} />
      </Card>

      <Card className="relative mt-4 overflow-hidden">
        {/* Below md the table's columns become rows, as on Historia, so nothing is cut off. */}
        <ul className="divide-y divide-ash/70 md:hidden">
          {shown.map((record) => {
            const question = getQuestion(record.questionId);
            return (
              <li key={`${record.sourceId}-${record.questionId}`}>
                <Link href={record.source === "practice" ? `/dashboard/training/${record.sourceId}` : `/dashboard/simulations/attempt/${record.sourceId}/report`} className="flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
                  <SubjectMark subject={record.subject} size="xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-charcoal"><PromptText question={question} /></span>
                    <span className="mt-0.5 block truncate text-xs text-fog">
                      {question?.topicName ?? TOPICS[record.topicId]?.name} · {SUBJECT_SHORT[record.subject]}
                    </span>
                    <span className="block truncate text-xs tabular-nums text-fog">
                      {formatDateTime(record.at)} · {record.source === "practice" ? "Trening" : "Symulacja"}
                    </span>
                  </span>
                  <span className={cn("shrink-0 text-sm tabular-nums", record.correct ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]")}>
                    {record.points}/{record.max}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <div className="min-w-[760px]">
            <div className={cn("grid items-center border-b border-ash text-sm font-medium text-charcoal", GRID)}>
              {["Data", "Zadanie", "Temat", "Przedmiot", "Wynik", "Źródło"].map((column, index) => (
                <span key={column} className={cn("px-4 py-3", index > 0 && "border-l border-ash")}>
                  {column}
                </span>
              ))}
            </div>
            {shown.map((record) => {
              const question = getQuestion(record.questionId);
              return (
                <Link key={`${record.sourceId}-${record.questionId}`} href={record.source === "practice" ? `/dashboard/training/${record.sourceId}` : `/dashboard/simulations/attempt/${record.sourceId}/report`} className={cn("grid items-center border-b border-ash/70 text-sm outline-none transition-colors last:border-b-0 hover:bg-canvas-muted focus-visible:bg-canvas-muted", GRID)}>
                  <span className="truncate px-4 py-2.5 tabular-nums text-steel">{formatDateTime(record.at)}</span>
                  <span className="truncate border-l border-ash/70 px-4 py-2.5 text-charcoal"><PromptText question={question} /></span>
                  <span className="truncate border-l border-ash/70 px-4 py-2.5 text-steel">{question?.topicName ?? TOPICS[record.topicId]?.name}</span>
                  <span className="flex items-center gap-2 truncate border-l border-ash/70 px-4 py-2.5 text-steel">
                    <SubjectMark subject={record.subject} size="xs" />
                    {SUBJECT_SHORT[record.subject]}
                  </span>
                  <span className={cn("border-l border-ash/70 px-4 py-2.5 tabular-nums", record.correct ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]")}>
                    {record.points}/{record.max}
                  </span>
                  <span className="truncate border-l border-ash/70 px-4 py-2.5 text-steel">{record.source === "practice" ? "Trening" : "Symulacja"}</span>
                </Link>
              );
            })}
          </div>
        </div>
        {!rows.length ? (
          <div className="flex flex-col items-center px-4 pb-14 pt-10 text-center">
            <span aria-hidden className="grid size-14 place-items-center rounded-cards border border-ash bg-canvas-muted">
              <MousePointerClick className="size-6 text-charcoal" strokeWidth={1.5} />
            </span>
            <p className="mt-5 text-base font-medium text-charcoal">Historia rozwiązań</p>
            <p className="mt-2 max-w-sm text-pretty text-sm text-fog">Każde rozwiązane zadanie trafi tutaj: kiedy, z jakiego tematu i z jakim wynikiem.</p>
            <Button className="mt-5" onClick={() => openBuilder()}>
              Rozpocznij trening
            </Button>
          </div>
        ) : null}
        <ListFooter summary={<>Wyświetlasz {rows.length ? page * PAGE + 1 : 0}–{page * PAGE + shown.length} z <span className="font-semibold">{rows.length}</span> odpowiedzi</>} page={page} pages={pages} onPage={setPage} />
      </Card>
    </PageContent>
  );
}

/* ── Wyniki ──────────────────────────────────────────────────────────────── */

/** Postępy's accent, for the page's one frost. */
const PROGRESS_TINT = "#ea580c";

const STRONG_BAR = "bg-[#dcfce7] [html[data-dashboard-theme=dark]_&]:bg-[#22c55e]/20";
const WEAK_BAR = "bg-[#ffedd5] [html[data-dashboard-theme=dark]_&]:bg-[#f97316]/20";
const WRONG_BAR = "bg-[#fee2e2] [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/15";
/** A chapter's bar in its subject's colour: maths blue, Polish green, English lavender. */
const SUBJECT_BAR: Record<SubjectId, string> = {
  math: "bg-[#dbeafe] [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/20",
  polish: "bg-[#dcfce7] [html[data-dashboard-theme=dark]_&]:bg-[#22c55e]/20",
  english: "bg-[#ede9fe] [html[data-dashboard-theme=dark]_&]:bg-[#a78bfa]/20",
};

type SubjectScore = { subject: SubjectId; score: number };
type MistakeRow = { key: string; label: string; sub?: string; wrong: number; total: number };
type ChapterGroup = { subject: SubjectId; chapters: Array<{ id: string; name: string; progress: number }> };

/** The readiness estimate as the page's hero: the figure on the left, a subject per row on glass over the frost. */
function ReadinessHero({ score, practised, bySubject }: { score: number; practised: string; bySubject: SubjectScore[] }) {
  return (
    <section aria-labelledby="readiness" className="@container relative overflow-hidden rounded-cards border border-ash bg-white">
      <WashPanel colors={washOf(PROGRESS_TINT)} />
      <div className="relative flex flex-col gap-8 px-6 py-8 sm:px-8 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:py-7">
        <div className="min-w-0">
          <h2 id="readiness" className="text-sm text-fog">
            Gotowość do egzaminu
          </h2>
          <p className="mt-2 font-satoshi text-5xl font-medium leading-none tabular-nums text-charcoal">{score}%</p>
          <p className="mt-4 text-sm text-steel">{practised}</p>
          <p className="mt-1 text-xs text-fog">Szacunek, nie gwarancja wyniku.</p>
        </div>
        <ul className={cn("flex w-full shrink-0 flex-col gap-3.5 rounded-2xl p-5 @3xl:w-[24rem]", GLASS, "max-md:border-ash max-md:bg-white max-md:shadow-none max-md:backdrop-blur-none")}>
          {bySubject.map((entry) => (
            <li key={entry.subject} className="flex items-center gap-3">
              <SubjectMark subject={entry.subject} size="xs" />
              <span className="w-24 shrink-0 truncate text-sm font-medium text-charcoal">{SUBJECT_SHORT[entry.subject]}</span>
              <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-black/10 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.12)]">
                <span className="block h-full rounded-full" style={{ width: `${entry.score}%`, backgroundColor: SUBJECT_INK[entry.subject] }} />
              </span>
              <span className="w-10 shrink-0 text-right text-sm tabular-nums text-charcoal">{entry.score}%</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Where the wrong answers gather: a concept and its topic, the bar as wide as the share answered wrong. */
function MistakesCard({ rows }: { rows: MistakeRow[] }) {
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Analiza błędów" />
      {rows.length ? (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => (
            <BarRow key={row.key} label={row.label} sub={row.sub} value={row.wrong} top={row.total} display={`${row.wrong} z ${row.total}`} tint={WRONG_BAR} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fog">Bez błędów.</p>
      )}
    </Card>
  );
}

/** Each chapter's progress, one subject at a time behind the page's small switch, in that subject's colour. */
function ChaptersCard({ groups }: { groups: ChapterGroup[] }) {
  const [picked, setPicked] = useState<SubjectId | null>(null);
  const group = groups.find((candidate) => candidate.subject === picked) ?? groups[0];
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Działy" />
      {group ? (
        <>
          {groups.length > 1 ? (
            <div className="mb-3">
              <SubTabs label="Przedmiot" value={group.subject} onChange={setPicked} tabs={groups.map((candidate) => ({ value: candidate.subject, label: SUBJECT_SHORT[candidate.subject] }))} />
            </div>
          ) : null}
          <ul className="flex flex-col gap-1">
            {group.chapters.map((chapter) => (
              <BarRow key={chapter.id} label={chapter.name} value={chapter.progress} top={100} display={`${Math.round(chapter.progress)}%`} tint={SUBJECT_BAR[group.subject]} />
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}

/** What the plan gate shows of the paid page: fixed figures over the profile's own subjects and chapters, never the student's results. */
const SAMPLE_MISTAKES: Array<[number, number]> = [[5, 13], [4, 11], [4, 12], [3, 10], [2, 9]];
const SAMPLE_PROGRESS = [78, 64, 52, 45, 31, 24];

/** The Free preview's sample weak topics: fixed names, figures and trends — a picture of the Pro card, never the student's own. */
const SAMPLE_WEAK: Array<{ name: string; accuracy: number; trend: number[] }> = [
  { name: "Funkcja kwadratowa", accuracy: 38, trend: [52, 47, 44, 41, 40, 38] },
  { name: "Ciąg geometryczny", accuracy: 44, trend: [40, 42, 39, 43, 45, 44] },
  { name: "Trygonometria", accuracy: 47, trend: [35, 38, 41, 43, 46, 47] },
  { name: "Procenty", accuracy: 53, trend: [61, 58, 57, 55, 54, 53] },
];

/**
 * "Słabe tematy" on Free: a locked Pro preview, not the list. Four sample topics with their accuracy bars and a
 * small trend, on a lifted sheet over a soft grey glint (the panel's grey-tint rule: no mask, the picture whole).
 * Inert and hidden from screen readers. The page's one way to the plans is the gate at its foot (C6, 2026-11-21).
 */
function WeakTopicsPreview() {
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Słabe tematy" />
      <div aria-hidden inert className="relative isolate select-none px-2 pb-1 pt-2">
        <span className="absolute inset-x-6 inset-y-2 -z-10 rounded-[50%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.08),transparent)] [html[data-dashboard-theme=dark]_&]:bg-[radial-gradient(closest-side,rgb(255_255_255/0.05),transparent)]" />
        <ul className="flex flex-col divide-y divide-ash rounded-xl border border-ash bg-white px-3 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-14px_rgb(0_0_0/0.22)] [html[data-dashboard-theme=dark]_&]:shadow-none">
          {SAMPLE_WEAK.map((topic) => (
            <li key={topic.name} className="flex items-center gap-3 py-2.5">
              <span className="w-36 shrink-0 truncate text-sm text-charcoal">{topic.name}</span>
              <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-mist">
                <span className="block h-full rounded-full bg-[#fb923c] [html[data-dashboard-theme=dark]_&]:bg-[#f97316]" style={{ width: `${topic.accuracy}%` }} />
              </span>
              <span className="w-9 shrink-0 text-right text-xs tabular-nums text-steel">{topic.accuracy}%</span>
              <span className="w-14 shrink-0">
                {/* The trend's shape, not its height: drawn from the lowest point up. */}
                <MiniTrend values={topic.trend.map((value) => value - Math.min(...topic.trend) + 2)} color="var(--color-fog)" className="h-5" />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export function PerformanceView() {
  const { state, profile, log, stats } = useStudy();
  const limits = PLAN_LIMITS[state.plan];
  const ready = readiness(profile, state, stats);
  const { strong: judged, weak } = strengths(stats);
  // "Najpewniejsze" needs enough answers to mean it (20), ties broken by how many — so six topics at 100% from three answers each don't crowd the list.
  const strong = judged.filter((entry) => entry.answered >= 20).sort((a, b) => b.accuracy - a.accuracy || b.answered - a.answered);
  const concepts = mistakesByConcept(log).slice(0, 8);
  // One topic total across the panel: readiness leaves out extended-only topics, so its count would read differently from the roadmap's.
  const roadmap = chaptersFor(profile, state, stats).flatMap((chapter) => chapter.topics);

  const gap = useAnswersGap(state, log.length);
  if (gap === "loading" || gap === "failed") return <AnswersGapPage title="Wyniki" gap={gap} />;

  if (!log.length) {
    return (
      <PageContent title="Wyniki" wide>
        <EmptyState title="Wyniki pojawią się po pierwszych zadaniach" description="Po kilku treningach zobaczysz tu mocne i słabe tematy, gotowość do egzaminu i analizę błędów." card={() => <GhostCard icon={BarChart3} />} actions={<ButtonLink href="/dashboard/training/recommended">Zacznij od quizu diagnostycznego</ButtonLink>} />
      </PageContent>
    );
  }

  const topicHref = (topicId: string) => `/dashboard/roadmap/topics/${encodeURIComponent(topicId)}`;
  const percent = (accuracy: number) => Math.round(accuracy * 100);
  const chapterGroups = (sample: boolean): ChapterGroup[] =>
    profile.subjects
      .map((subject) => ({
        subject,
        chapters: chaptersFor(profile, state, stats, subject)
          .filter((chapter) => sample || chapter.topics.some((topic) => stats[topic.id]?.answered))
          .slice(0, sample ? SAMPLE_PROGRESS.length : undefined)
          .map((chapter, index) => ({ id: chapter.id, name: chapter.name, progress: sample ? SAMPLE_PROGRESS[index] : chapter.progress })),
      }))
      .filter((group) => group.chapters.length);

  return (
    <PageContent title="Wyniki" info="Najpewniejsze i najsłabsze tematy, szacunek gotowości do egzaminu i analiza błędów." wide>
      <AnswersGapLine gap={gap} />
      {limits.readiness ? <ReadinessHero score={ready.score} practised={(({ done, of }) => `${done} z ${of} ${pluralWord(of, "tematu", "tematów", "tematów")} przećwiczonych`)(practisedCount(scopeTopics(profile, state), stats))} bySubject={ready.bySubject} /> : null}

      <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-2", limits.readiness && "mt-4")}>
        <Card className="p-4" as="section">
          <CardHeader title="Najpewniejsze tematy" />
          {strong.length ? (
            <ul className="flex flex-col gap-1">
              {strong.slice(0, 6).map((entry) => (
                <BarRow key={entry.topicId} label={TOPICS[entry.topicId].name} value={percent(entry.accuracy)} top={100} display={`${percent(entry.accuracy)}%`} href={topicHref(entry.topicId)} tint={STRONG_BAR} />
              ))}
            </ul>
          ) : (
            <MiniEmpty icon={Sparkles}>Pojawią się, gdy w jednym temacie będzie co najmniej 20 odpowiedzi.</MiniEmpty>
          )}
        </Card>
        {state.plan === "free" ? (
          <WeakTopicsPreview />
        ) : (
        <Card className="p-4" as="section">
          <CardHeader title="Słabe tematy" />
          {weak.length ? (
            <ul className="flex flex-col gap-1">
              {[...weak].sort((a, b) => a.accuracy - b.accuracy).slice(0, 6).map((entry) => (
                <BarRow
                  key={entry.topicId}
                  label={TOPICS[entry.topicId].name}
                  value={percent(entry.accuracy)}
                  top={100}
                  display={`${percent(entry.accuracy)}%`}
                  href={topicHref(entry.topicId)}
                  tint={WEAK_BAR}
                  after={
                    <Link href={`/dashboard/tutor?q=${encodeURIComponent(`Dlaczego mam trudności z tematem ${TOPICS[entry.topicId].name}?`)}`} className="block rounded-md border border-ash bg-white px-2 py-0.5 text-xs text-steel outline-none transition-[border-color,color,opacity] hover:border-smoke hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50 group-focus-within/row:opacity-100 group-hover/row:opacity-100 md:[@media(hover:hover)]:opacity-0">
                      Dlaczego?
                    </Link>
                  }
                />
              ))}
            </ul>
          ) : (
            <MiniEmpty icon={Sparkles}>Brak słabych tematów.</MiniEmpty>
          )}
        </Card>
        )}
      </div>

      {limits.deepAnalytics ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <MistakesCard rows={concepts.map((entry) => ({ key: `${entry.topicId}${entry.concept}`, label: entry.concept, sub: TOPICS[entry.topicId]?.name === entry.concept ? undefined : TOPICS[entry.topicId]?.name, wrong: entry.wrong, total: entry.total }))} />
          <ChaptersCard groups={chapterGroups(false)} />
        </div>
      ) : null}

      {!limits.readiness || !limits.deepAnalytics ? (
        <ProGate
          className="mt-4"
          title="Gotowość i analiza błędów"
          description="Gotowość do egzaminu i tematy, w których tracisz punkty."
          preview={
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <MistakesCard rows={roadmap.slice(0, SAMPLE_MISTAKES.length).map((topic, index) => ({ key: topic.id, label: topic.name, wrong: SAMPLE_MISTAKES[index][0], total: SAMPLE_MISTAKES[index][1] }))} />
              <ChaptersCard groups={chapterGroups(true)} />
            </div>
          }
        />
      ) : null}
    </PageContent>
  );
}
