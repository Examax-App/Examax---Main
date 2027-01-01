"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { PromptText } from "@/components/dashboard/practice/PromptText";
import { DataErrorLine, SectionSkeleton, TopicRowsSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { dataSource } from "@/lib/dashboard/data/source";
import { useData } from "@/lib/dashboard/data/useData";
import { useMemo, useState } from "react";
import { pluralWord, tasks, topicsCount } from "@/lib/dashboard/content";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, BadgeCheck, BookOpen, CalendarDays, ChartLine, Check, ChevronRight, CircleDashed, Compass, CornerDownRight, EllipsisVertical, Filter, GraduationCap, Layers, ListChecks, ListFilter, MessageSquareText, Play, Plus, RotateCcw, Route, Search, Shapes, Trash2, Undo2, X, Zap } from "lucide-react";
import { Funnel, TimeChart } from "@/components/dashboard/charts";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Popover } from "@/components/dashboard/Floating";
import { Badge, CardHeader, ConfirmDialog, Dialog, ProgressCell, StatFigure, StatStrip, StatTabs, StatusBadge } from "@/components/dashboard/kit";
import { Frost, MenuItem, SUBJECT_HUE, SUBJECT_WASH, SubjectMark, WashMark, WashPanel, useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { SubjectIcon, TrainingPreview, type Choice, type Preview } from "@/components/dashboard/TrainingCards";
import { Button, ButtonLink, Card, EmptyState, FilterMenu, GhostCard, ListFooter, MiniEmpty, PageContent, SearchField, Segmented, SelectMenu } from "@/components/dashboard/ui";
import { accentStyles } from "@/components/ui/FeaturePill";
import { allQuestions, coveredTopics } from "@/lib/dashboard/bank";
import { PAPER_BY_ID, paperName } from "@/lib/dashboard/papers";
import { CHAPTER_BY_ID, SUBJECT_DATA, TOPICS, addableTopics, examName, removedTopics, subjectLevel } from "@/lib/dashboard/curriculum";
import { MASTERED_ACCURACY, MASTERED_ANSWERS, STATUS_LABEL, STATUS_ORDER, chaptersFor, formatDate, formatDateLong, groupProgress, isPractised, practisedCount, recommendations, recordTopics, scopeTopics, sessionLog, statusSeries, strengths, trainingLength } from "@/lib/dashboard/engine";
import { addTopic, completeLesson, moveTopic, removeTopics, resetRoadmap, restoreTopics, setFamiliar } from "@/lib/dashboard/store";
import { LESSONS } from "@/lib/dashboard/lessons";
import type { SubjectId, TopicStatus } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * Roadmapa — the student's learning plan (fullPlatform.md §31–40).
 *
 *   Przegląd   dub's partner Analytics (screenshot 08): pill tabs — Postęp,
 *              W nauce, Do odkrycia, Opanowane — over three joined figures,
 *              the chart they pick (the roadmap replayed day by day) and
 *              the table of what they count.
 *   Przedmioty dub's Folders page: a card per subject.
 *   Działy     dub's Links page: every topic as a link card under its
 *              chapter, with a status filter and search, and the editor
 *              (§37): mark a topic familiar, reorder within a chapter,
 *              remove a topic or a whole chapter (with a confirmation), add
 *              topics from outside the exam's scope, restore, reset.
 *   Ukończone  dub's Payouts page: the totals, then the mastered topics.
 *   Temat      one topic down to its concepts (§34) with its tags (§40), on
 *              dub's customer page: a strip of figures, the topic's tasks
 *              and concepts as tabs, its answers as an activity feed, and a
 *              profile card with the details and where it sits.
 *
 * Nothing is locked (PRODUCT.md): every topic opens and can be practised.
 */

function useSubjectTab(subject: string | undefined) {
  const { profile } = useStudy();
  return (profile.subjects.includes(subject as SubjectId) ? subject : profile.subjects[0]) as SubjectId;
}

const STATUS_FILL: Record<TopicStatus, string> = {
  not_started: "bg-smoke",
  learning: "bg-[#f59e0b]",
  practiced: "bg-electric-blue",
  mastered: "bg-vivid-green",
};

/** Bottom to top in a chapter's bar: the furthest status at its foot. */
const topicHref = (topicId: string) => `/dashboard/roadmap/topics/${encodeURIComponent(topicId)}`;

/** A subject switcher for the toolbar: the subject's own icon, its name, and the others in the menu. */
function SubjectSelect({ subject, href }: { subject: SubjectId; href: (subject: SubjectId) => string }) {
  const router = useDashboardRouter();
  const { profile } = useStudy();
  return (
    <SelectMenu
      icon={SUBJECT_DATA[subject].icon}
      label="Przedmiot"
      value={subject}
      onChange={(next) => router.replace(href(next as SubjectId), { scroll: false })}
      options={profile.subjects.map((candidate) => ({ value: candidate, label: SUBJECT_DATA[candidate].name, icon: SUBJECT_DATA[candidate].icon }))}
    />
  );
}

/* ── Przegląd ────────────────────────────────────────────────────────────── */

/** dub's analytics colours (screenshots 03, 04, 08): blue, violet, teal, and the events cards' pink. */
const NEO = {
  blue: { color: "#3b82f6", dot: "bg-[#60a5fa]" },
  violet: { color: "#a855f7", dot: "bg-[#c084fc]" },
  teal: { color: "#14b8a6", dot: "bg-[#2dd4bf]" },
  pink: { color: "#ec4899", dot: "bg-[#f472b6]" },
} as const;

type Neo = keyof typeof NEO;

/** The tabs on the D-1 ladder, in its order. */
const VIEWS = [
  { id: "progress", label: "Postęp", icon: ChartLine },
  { id: "explore", label: "Do odkrycia", icon: Compass },
  { id: "doing", label: "W nauce", icon: CircleDashed },
  { id: "practised", label: "Przećwiczone", icon: Check },
  { id: "done", label: "Opanowane", icon: BadgeCheck },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

type Figure = { key: string; label: string; value: number; of?: number; suffix?: string; tone: Neo };

/** A table row: a topic, or a chapter on "Postęp". */
type Row = { key: string; href: string; cells: React.ReactNode[]; action?: React.ReactNode };

/**
 * dub's partner Analytics (Design/platform/dashboardScreens/screenshot-08):
 * the toolbar, then a grey tray whose pill tabs pick the view — Postęp,
 * W nauce, Do odkrycia, Opanowane — and the white sheet under them: three
 * joined figures in dub's colours that pick the chart, the chart (dub's
 * curve, or its funnel on "Postęp"), and the table of what the figure
 * counts. The day's figures are replayed from the answers, so the curve is
 * how the roadmap actually filled in.
 */
export function RoadmapOverviewView({ subject: requested }: { subject?: string }) {
  const offline = useOffline();
  const topicStart = useTopicStart();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const subject = useSubjectTab(requested);
  const [view, setView] = useState<ViewId>("progress");
  const [picked, setPicked] = useState<Record<ViewId, string>>({ progress: "progress", doing: "learning", practised: "practiced", explore: "fresh", done: "mastered" });
  const [chart, setChart] = useState<"line" | "funnel">("line");

  const prefs = state.topicPrefs[profile.id] ?? {};
  const chapters = useMemo(() => chaptersFor(profile, state, stats, subject), [profile, state, stats, subject]);
  const topics = useMemo(() => chapters.flatMap((chapter) => chapter.topics), [chapters]);
  const subjectLog = useMemo(() => log.filter((record) => record.subject === subject), [log, subject]);
  const replay = useMemo(() => statusSeries(state, profile, subjectLog, topics.map((topic) => topic.id), 30), [state, profile, subjectLog, topics]);
  const statusOf = (topicId: string) => stats[topicId]?.status ?? "not_started";
  const next = recommendations(state, profile, stats, log).find((item) => item.config.subject === subject && item.source !== "diagnostic");
  // Recommendations name one roadmap topic across all subjects, so this subject can have none while it still has topics to practise.
  const nextTopic = next ? undefined : topics.find((topic) => !["practiced", "mastered"].includes(statusOf(topic.id)));
  const nextName = nextTopic ? nextTopic.name : next?.topicId ? (TOPICS[next.topicId]?.name ?? next.title) : next?.title;
  const covered = coveredTopics(subject);

  const started = topics.filter((topic) => statusOf(topic.id) !== "not_started");
  // At least practised: the four statuses' upper half (D-1), counted as everywhere (engine `practisedCount`) over the subject's roadmap.
  const practisedUp = topics.filter((topic) => isPractised(statusOf(topic.id)));
  const practisedScope = practisedCount(scopeTopics(profile, state, subject), stats);
  // Mastered by answers; a topic only declared known waits under "Znane z góry".
  const mastered = topics.filter((topic) => statusOf(topic.id) === "mastered" && !stats[topic.id]?.declared);
  const learning = topics.filter((topic) => statusOf(topic.id) === "learning");
  const practiced = topics.filter((topic) => statusOf(topic.id) === "practiced");
  const weakIds = new Set(strengths(stats).weak.map((entry) => entry.topicId));
  const weak = topics.filter((topic) => weakIds.has(topic.id));
  const fresh = topics.filter((topic) => statusOf(topic.id) === "not_started");
  const untouched = chapters.filter((chapter) => chapter.topics.every((topic) => statusOf(topic.id) === "not_started"));
  const outside = addableTopics(profile, prefs).filter((topic) => topic.subject === subject);
  const familiar = topics.filter((topic) => prefs[topic.id]?.familiar);

  const figures: Record<ViewId, Figure[]> = {
    progress: [
      { key: "progress", label: "Postęp", value: groupProgress(topics, stats), suffix: "%", tone: "blue" },
      { key: "practiced", label: "Przećwiczone", value: practisedScope.done, of: practisedScope.of, tone: "violet" },
      { key: "mastered", label: "Opanowane", value: mastered.length, of: topics.length, tone: "teal" },
    ],
    doing: [
      { key: "learning", label: "W nauce", value: learning.length, of: topics.length, tone: "violet" },
      { key: "weak", label: "Do poprawy", value: weak.length, tone: "pink" },
    ],
    practised: [
      { key: "practiced", label: "Przećwiczone", value: practisedScope.done, of: practisedScope.of, tone: "blue" },
      { key: "weak", label: "Do poprawy", value: weak.length, tone: "pink" },
    ],
    explore: [
      { key: "fresh", label: "Do odkrycia", value: fresh.length, of: topics.length, tone: "blue" },
      { key: "untouched", label: "Działy bez startu", value: untouched.length, of: chapters.length, tone: "violet" },
      { key: "outside", label: "Spoza zakresu", value: outside.length, tone: "teal" },
    ],
    done: [
      { key: "mastered", label: "Opanowane", value: mastered.length, tone: "teal" },
      { key: "familiar", label: "Znane z góry", value: familiar.length, tone: "blue" },
    ],
  };
  const figure = figures[view].find((entry) => entry.key === picked[view]) ?? figures[view][0];
  const tone = NEO[figure.tone];

  const setFigure = (key: string) => setPicked((current) => ({ ...current, [view]: key }));

  // What the chart draws for the picked figure: the subject replayed day by day — its progress, or a count — and on "W nauce" the progress of the picked set.
  const series: { values: number[]; max: number; label: string; percent?: boolean } | null = (() => {
    if (view === "progress" && figure.key === "progress") return { values: replay.map((point) => point.progress), max: 100, label: "Postęp", percent: true };
    if (view === "progress" || (view === "done" && figure.key !== "familiar")) {
      const field = figure.key === "started" ? "started" : figure.key === "mastered" ? "mastered" : "practiced";
      const values = replay.map((point) => point[field]);
      // "Postęp" measures against the whole subject; "Opanowane" scales to its own counts, so the line is not pressed to the floor.
      const top = view === "progress" ? topics.length : Math.max(...values) + 2;
      return { values, max: Math.max(4, Math.ceil(top / 4) * 4), label: figure.label };
    }
    if (view === "doing" || view === "practised") {
      const set = figure.key === "learning" ? learning : figure.key === "practiced" ? practiced : weak;
      if (!set.length) return null;
      return { values: statusSeries(state, profile, subjectLog, set.map((topic) => topic.id), 30).map((point) => point.progress), max: 100, label: "Postęp", percent: true };
    }
    return null;
  })();

  const practise = (topicId: string, name: string) =>
    covered.has(topicId) ? (
      <Button variant="secondary" size="xs" aria-label={`Ćwicz: ${name}`} onClick={() => topicStart.open(topicId)}>
        {statusOf(topicId) === "not_started" ? "Zacznij" : "Ćwicz"}
      </Button>
    ) : null;
  const topicCell = (name: string) => <span className="font-medium text-charcoal">{name}</span>;
  const lastCell = (topicId: string) => (stats[topicId]?.lastAt ? formatDate(stats[topicId].lastAt as string) : "—");

  const table: { columns: string[]; rows: Row[]; empty: string } = (() => {
    if (view === "progress") {
      return {
        columns: ["Dział", "Tematy", "Przećwiczone", "Opanowane", "Postęp"],
        empty: "Brak działów na roadmapie.",
        rows: chapters.map((chapter) => ({
          key: chapter.id,
          href: `/dashboard/roadmap/chapters?subject=${subject}#${chapter.id}`,
          cells: [
            <span key="name" className="font-medium text-charcoal">{chapter.name}</span>,
            chapter.topics.length,
            chapter.topics.filter((topic) => ["practiced", "mastered"].includes(statusOf(topic.id))).length,
            chapter.topics.filter((topic) => statusOf(topic.id) === "mastered" && !stats[topic.id]?.declared).length,
            <ToneBar key="bar" value={chapter.progress} color={tone.color} />,
          ],
        })),
      };
    }
    if (view === "doing" || view === "practised") {
      const set = figure.key === "learning" ? learning : figure.key === "practiced" ? practiced : weak;
      return {
        columns: ["Temat", "Dział", "Status", "Postęp", "Ostatnio"],
        empty: figure.key === "weak" ? "Brak słabych tematów — tak trzymaj." : "Nic w tym miejscu.",
        rows: set.map((topic) => ({
          key: topic.id,
          href: topicHref(topic.id),
          cells: [topicCell(topic.name), topic.chapterName, <StatusBadge key="status" status={statusOf(topic.id)} declared={stats[topic.id]?.declared} />, <ToneBar key="bar" value={stats[topic.id]?.progress ?? 0} color={tone.color} declared={stats[topic.id]?.declared} />, lastCell(topic.id)],
          action: practise(topic.id, topic.name),
        })),
      };
    }
    if (view === "explore") {
      if (figure.key === "outside") {
        return {
          columns: ["Temat", "Dział", "Poziom"],
          empty: "Wszystkie tematy tego przedmiotu są już na roadmapie.",
          rows: outside.map((topic) => ({
            key: topic.id,
            href: topicHref(topic.id),
            cells: [topicCell(topic.name), topic.chapterName, topic.exams.includes("mr") ? "Rozszerzenie" : topic.exams.includes("e8") ? "Ósma klasa" : "Matura"],
            action: (
              <Button variant="secondary" size="xs" icon={Plus} onClick={() => addTopic(topic.id)}>
                Dodaj
              </Button>
            ),
          })),
        };
      }
      const set = figure.key === "untouched" ? untouched.flatMap((chapter) => chapter.topics) : fresh;
      return {
        columns: ["Temat", "Dział", "Opis"],
        empty: "Wszystkie tematy są już rozpoczęte.",
        rows: set.map((topic) => ({
          key: topic.id,
          href: topicHref(topic.id),
          cells: [topicCell(topic.name), topic.chapterName, <span key="about" className="block max-w-80 truncate">{topic.concepts.length ? topic.concepts.join(", ") : topic.description}</span>],
          action: practise(topic.id, topic.name),
        })),
      };
    }
    const set = figure.key === "familiar" ? familiar : mastered;
    return {
      columns: ["Temat", "Dział", "Status", "Poprawność", "Ostatnio"],
      empty: "Opanowane tematy pojawią się tutaj.",
      rows: set
        .slice()
        .sort((a, b) => (stats[b.id]?.lastAt ?? "").localeCompare(stats[a.id]?.lastAt ?? ""))
        .map((topic) => ({
          key: topic.id,
          href: topicHref(topic.id),
          cells: [topicCell(topic.name), topic.chapterName, <StatusBadge key="status" status={statusOf(topic.id)} declared={stats[topic.id]?.declared} />, stats[topic.id]?.answered ? `${Math.round((stats[topic.id]?.accuracy ?? 0) * 100)}%` : "—", lastCell(topic.id)],
        })),
    };
  })();
  // On a phone the table keeps the name and the one column that says the most (Postęp, else Status, else the last), so nothing scrolls sideways.
  const phoneColumn = [table.columns.indexOf("Postęp"), table.columns.indexOf("Status"), table.columns.length - 1].find((index) => index > 0) ?? 0;
  const phoneColumns = new Set([0, phoneColumn]);

  // Day one: no zeros and no flat chart — a banner to the diagnostic and the chapters listed plainly, until there is data.
  if (!log.length) {
    const diagnostic = recommendations(state, profile, stats, log).find((item) => item.source === "diagnostic");
    return (
      <PageContent title="Roadmapa" info="Cały materiał z wymagań egzaminu, ułożony w działy i tematy. Żaden temat nie jest zablokowany." wide>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-cards border border-electric-blue/20 bg-soft-blue/50 px-5 py-4 [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/10">
          <p className="min-w-0 flex-1 text-sm text-charcoal">
            <span className="font-semibold">Zrób quiz diagnostyczny</span>, a roadmapa zacznie się we właściwym miejscu.
          </p>
          {diagnostic ? (
            <NeedsConnection>
              <Button busy={busy("diagnostic")} disabled={offline} onClick={() => void press("diagnostic", () => start(diagnostic.config, "diagnostic", diagnostic.reason))}>Zacznij</Button>
            </NeedsConnection>
          ) : null}
        </section>
        <Card className="mt-4 p-4" as="section">
          <CardHeader title="Działy" />
          {/* Every subject of the profile, each under its own small heading. */}
          <div className="flex flex-col gap-5">
            {profile.subjects.map((id) => (
              <section key={id} aria-label={SUBJECT_DATA[id].name}>
                <p className="flex items-center gap-2 text-xs font-medium text-steel">
                  <SubjectMark subject={id} size="xs" />
                  {SUBJECT_DATA[id].name}
                </p>
                <ul className="mt-1 flex flex-col">
                  {chaptersFor(profile, state, stats, id).map((chapter) => (
                    <li key={chapter.id} className="flex items-center gap-3 border-b border-ash/70 py-2.5 last:border-b-0">
                      <chapter.icon className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-sm text-charcoal">{chapter.name}</span>
                      <span className="text-xs tabular-nums text-fog">{topicsCount(chapter.topics.length)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      </PageContent>
    );
  }

  return (
    <PageContent
      title="Roadmapa"
      info="Cały materiał z wymagań egzaminu, ułożony w działy i tematy. Żaden temat nie jest zablokowany."
      controls={
        <ButtonLink href={`/dashboard/roadmap/chapters?subject=${subject}`} variant="secondary" icon={Layers}>
          Edytuj roadmapę
        </ButtonLink>
      }
      wide
    >
      <SubjectSelect subject={subject} href={(candidate) => `/dashboard/roadmap?subject=${candidate}`} />

      {/* The page's one frost: the subject hub's hero — where this subject stands and what comes next, its chip on glass over its light. */}
      <section aria-labelledby="roadmap-next" className="relative mt-3 overflow-hidden rounded-cards border border-ash bg-white">
        <WashPanel colors={SUBJECT_WASH[subject]}>
          <WashMark subject={subject} />
        </WashPanel>
        {/* B3d (2026-11-20): room to breathe — 32/28 padding, at least 192px so the art keeps 24px clear above and below —
            the label in fog, then the topic and its meta with the button beside them, 32px after the text, centred on it. */}
        <div className="relative flex min-h-[192px] w-full flex-col justify-center px-8 py-7 md:max-w-[min(600px,58%)]">
          <h2 id="roadmap-next" className="text-[13px] font-medium text-fog">
            Następny krok
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-8 gap-y-3">
            <div className="min-w-0">
              {next || nextTopic ? (
                <p title={nextName} className="truncate text-lg font-medium text-charcoal">
                  {nextName}
                </p>
              ) : (
                <p className="text-pretty text-lg font-medium leading-7 text-charcoal">Cały materiał tego przedmiotu jest przećwiczony</p>
              )}
              <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-fog">
                <CalendarDays className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="truncate">
                  {examName(profile)} · {formatDateLong(profile.examDate)}
                </span>
              </p>
            </div>
            {next || nextTopic ? (
              <Button size="md" className="shrink-0" busy={busy("next")} onClick={() => (nextTopic ? topicStart.open(nextTopic.id) : next?.topicId ? topicStart.open(next.topicId) : next ? void press("next", () => start(next.config, "recommended", next.reason)) : undefined)}>
                Ćwicz dalej
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      <div className="mt-3 overflow-hidden rounded-cards border border-ash bg-canvas-muted">
        <div role="tablist" aria-label="Widok roadmapy" className="flex gap-1 overflow-x-auto p-1.5 [scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)]">
          {VIEWS.map((entry) => {
            const on = entry.id === view;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setView(entry.id)}
                className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-sm outline-none transition-[background-color,color,box-shadow] focus-visible:ring-2 focus-visible:ring-black/50", on ? "bg-white font-medium text-charcoal shadow-subtle ring-1 ring-ash" : "text-steel hover:text-charcoal")}
              >
                <entry.icon className="size-4" strokeWidth={1.75} aria-hidden />
                {entry.label}
              </button>
            );
          })}
        </div>

        <div className="border-t border-ash bg-white">
          <StatTabs
            label="Wskaźnik"
            className="border-b border-ash"
            steps
            indicator={!(view === "progress" && chart === "funnel")}
            value={figure.key}
            onChange={setFigure}
            tabs={figures[view].map((entry) => ({
              value: entry.key,
              label: entry.label,
              dot: NEO[entry.tone].dot,
              figure: (
                <StatFigure note={entry.of !== undefined ? <span className="text-sm tabular-nums text-fog">z {entry.of}</span> : null}>
                  {entry.value}
                  {entry.suffix}
                </StatFigure>
              ),
            }))}
          />

          {series ? (
            <div className="relative p-5 sm:p-7">
              {view === "progress" ? (
                <div role="group" aria-label="Widok wykresu" className="absolute right-4 top-4 z-10 flex gap-0.5 rounded-lg border border-ash bg-canvas-muted p-0.5">
                  {[
                    { value: "line" as const, icon: ChartLine, label: "Wykres" },
                    { value: "funnel" as const, icon: Filter, label: "Lejek" },
                  ].map((option) => (
                    <button key={option.value} type="button" aria-pressed={chart === option.value} aria-label={option.label} onClick={() => setChart(option.value)} className={cn("grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", chart === option.value ? "bg-white text-charcoal shadow-subtle ring-1 ring-ash" : "text-fog hover:text-charcoal")}>
                      <option.icon className="size-3.5" strokeWidth={1.75} aria-hidden />
                    </button>
                  ))}
                </div>
              ) : null}
              {view === "progress" && chart === "funnel" ? (
                started.length ? (
                  <Funnel
                    className="pt-6"
                    stages={[
                      { label: "Odkryte", value: started.length, color: NEO.blue.color },
                      { label: "Przećwiczone", value: practisedUp.length, color: NEO.violet.color },
                      { label: "Opanowane", value: mastered.length, color: NEO.teal.color },
                    ]}
                  />
                ) : (
                  <MiniEmpty icon={Filter}>Lejek pojawi się po pierwszym rozpoczętym temacie.</MiniEmpty>
                )
              ) : (
                <TimeChart key={`${subject}-${view}-${figure.key}`} values={series.values} max={series.max} ticks={[series.max, (series.max * 3) / 4, series.max / 2, series.max / 4, 0].map((tick) => `${Math.round(tick)}${series.percent ? "%" : ""}`)} format={series.percent ? (value) => `${value}%` : undefined} label={series.label} color={tone.color} className="pt-6" />
              )}
            </div>
          ) : null}

          <div className={cn("overflow-x-auto", series && "border-t border-ash")}>
            {table.rows.length ? (
              <table className="w-full text-left text-sm sm:min-w-[640px]">
                <thead>
                  <tr className="border-b border-ash text-charcoal">
                    {table.columns.map((column, index) => (
                      <th key={column} scope="col" className={cn("px-5 py-3 font-medium first:pl-7", !phoneColumns.has(index) && "max-sm:hidden")}>
                        {column}
                      </th>
                    ))}
                    <th scope="col" className="w-0 px-5 py-3">
                      <span className="sr-only">Akcja</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.key} className="group relative border-b border-ash/70 transition-colors last:border-b-0 hover:bg-canvas-muted">
                      {row.cells.map((cell, index) => (
                        <td key={index} className={cn("px-5 py-3 tabular-nums text-steel first:pl-7", !phoneColumns.has(index) && "max-sm:hidden")}>
                          {index === 0 ? (
                            <Link href={row.href} className="outline-none after:absolute after:inset-0 focus-visible:underline">
                              {cell}
                            </Link>
                          ) : (
                            cell
                          )}
                        </td>
                      ))}
                      <td className="relative z-10 px-5 py-2 text-right">{row.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-7 py-10">
                <p className="text-center text-sm text-fog">{table.empty}</p>
              </div>
            )}
          </div>
        </div>
      </div>
      {topicStart.popup}
    </PageContent>
  );
}

/** A progress cell in the table: a thin bar in the picked figure's colour and its figure. */
function ToneBar({ value, color, declared = false }: { value: number; color: string; declared?: boolean }) {
  if (declared)
    return (
      <span className="flex min-w-32 items-center gap-3">
        <span aria-hidden className="h-1.5 flex-1 rounded-full border border-dashed border-smoke" />
        <span className="w-9 text-right text-xs tabular-nums text-steel">—</span>
      </span>
    );
  return (
    <span className="flex min-w-32 items-center gap-3">
      <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-mist">
        <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${value}%`, backgroundColor: color }} />
      </span>
      <span className="w-9 text-right text-xs tabular-nums text-steel">{value}%</span>
    </span>
  );
}

/* ── Przedmioty ──────────────────────────────────────────────────────────── */

/** The D-1 ladder in reading order, for the status bar and its one legend. */
const LADDER: TopicStatus[] = ["not_started", "learning", "practiced", "mastered"];

/**
 * Przedmioty: a card per subject in the Trening library's shape with the
 * subject hub's frost on top — the subject's chip on a glass tile over its
 * light — then the name with the exam, how much is practised, the progress
 * (the same helper as the hub and Wyniki) and the D-1 ladder as one bar,
 * explained once above the grid. Subjects still to come are one quiet line.
 */
export function RoadmapSubjectsView() {
  const { profile } = useStudy();
  return (
    <PageContent title="Przedmioty" info="Każdy przedmiot ma własną roadmapę, ułożoną z wymagań egzaminu." wide>
      <ul aria-label="Status tematów" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-steel">
        {LADDER.map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", STATUS_FILL[status])} />
            {STATUS_LABEL[status]}
          </li>
        ))}
      </ul>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {profile.subjects.map((subject) => (
          <SubjectFolder key={subject} subject={subject} />
        ))}
      </ul>
    </PageContent>
  );
}

function SubjectFolder({ subject }: { subject: SubjectId }) {
  const router = useDashboardRouter();
  const { state, profile, stats } = useStudy();
  const [menu, setMenu] = useState(false);
  const data = SUBJECT_DATA[subject];
  const chapters = chaptersFor(profile, state, stats, subject);
  const topics = chapters.flatMap((chapter) => chapter.topics);
  const progress = groupProgress(topics, stats);
  const statusOf = (id: string) => stats[id]?.status ?? "not_started";
  // The one "Przećwiczone" (engine `practisedCount`), as Wyniki and Przegląd count it for this subject.
  const practised = practisedCount(scopeTopics(profile, state, subject), stats);
  const href = `/dashboard/roadmap/chapters?subject=${subject}`;
  return (
    <li className="relative flex flex-col overflow-hidden rounded-xl border border-ash bg-white transition-[filter] duration-150 hover:drop-shadow-[0_2px_4px_#222a350d]">
      <Link href={href} aria-label={`Działy: ${data.name}`} className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50 focus-visible:ring-offset-2" />
      <div aria-hidden className="pointer-events-none relative isolate grid h-[140px] place-items-center overflow-hidden border-b border-ash bg-canvas-muted">
        <Frost tint={SUBJECT_HUE[subject]} from="below" />
        <span className="grid size-[76px] place-items-center rounded-[20px] border border-white/70 bg-white/45 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.14)] backdrop-blur-sm [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.1)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.05)]">
          <span className={cn("grid size-12 place-items-center rounded-[13px] border border-black/5", accentStyles[data.accent].chip)}>
            <data.icon className="size-7" strokeWidth={2.5} />
          </span>
        </span>
      </div>
      <div className="pointer-events-none relative flex flex-1 flex-col p-5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-base font-semibold text-charcoal">{data.name}</span>
          <Badge>{profile.exam === "e8" ? "E8" : profile.exam === "matura" ? (subjectLevel(profile, subject) === "extended" ? "Matura rozszerzona" : "Matura podstawowa") : "Ogólny"}</Badge>
        </span>
        <span className="mt-1.5 flex items-baseline justify-between gap-3 text-sm text-steel">
          <span>
            {practised.done} z {practised.of} przećwiczonych
          </span>
          <span className="tabular-nums text-charcoal">{progress}%</span>
        </span>
        <span aria-hidden className="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
          {LADDER.map((status) => {
            const count = topics.filter((topic) => statusOf(topic.id) === status).length;
            return count ? <span key={status} className={cn("h-full first:rounded-l-full last:rounded-r-full", STATUS_FILL[status])} style={{ width: `${(count / Math.max(1, topics.length)) * 100}%` }} /> : null;
          })}
        </span>
        <span className="pointer-events-auto mt-5 flex items-center justify-between gap-2">
          <ButtonLink href={href} variant="secondary" size="sm">
            Otwórz
          </ButtonLink>
          <Popover
            open={menu}
            onOpenChange={setMenu}
            label={`Opcje: ${data.name}`}
            className="w-56 p-1"
            trigger={(props) => (
              <button type="button" {...props} aria-label={`Opcje: ${data.name}`} className="relative grid size-8 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                <EllipsisVertical className="size-4" aria-hidden />
              </button>
            )}
          >
            <div role="menu">
              <MenuItem icon={Route} onClick={() => router.push(`/dashboard/roadmap?subject=${subject}`)}>
                Przegląd roadmapy
              </MenuItem>
              <MenuItem icon={Layers} onClick={() => router.push(href)}>
                Działy i tematy
              </MenuItem>
              <MenuItem icon={data.icon} onClick={() => router.push(`/dashboard/subjects/${subject}`)}>
                Strona przedmiotu
              </MenuItem>
            </div>
          </Popover>
        </span>
      </div>
    </li>
  );
}

/* ── Działy: the list and the editor ─────────────────────────────────────── */

const STATUS_FILTER = [{ label: "Status", options: STATUS_ORDER.map((status) => ({ value: status, label: STATUS_LABEL[status] })) }];

/**
 * dub's Links page (screenshot 01): the toolbar — the subject where dub
 * switches the list, the status filter, search — then every topic as dub's
 * link card: a round mark with the topic's icon, the name with its badges,
 * "↳" and its concepts under it, the status and progress on the right, and
 * a "⋮" with what can be done to it. Topics sit under their chapter's name.
 * "Edytuj" adds the editor (§37): order, "znam", remove, add, restore, reset.
 */
export function ChaptersView({ subject: requested }: { subject?: string }) {
  const topicStart = useTopicStart();
  const { notify } = useDashboard();
  const { state, profile, stats } = useStudy();
  const subject = useSubjectTab(requested);
  const [mode, setMode] = useState("browse");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ chapterId: string; topicIds: string[] } | null>(null);
  const [resetting, setResetting] = useState(false);
  const editing = mode === "edit";
  const prefs = state.topicPrefs[profile.id] ?? {};
  const chapters = chaptersFor(profile, state, stats, subject);
  // The curriculum comes from the data source (`topics`); the rows below still merge the student's stats locally.
  const level = subjectLevel(profile, subject);
  const topicRows = useData(() => dataSource.getTopics({ subject, ...(profile.exam === "exploring" ? {} : { exam: profile.exam }), ...(profile.exam === "matura" ? { level } : {}) }), [subject, profile.exam, level], "topics");
  const needle = query.trim().toLowerCase();
  const statuses = filters.map((key) => key.split(":")[1]);
  const removed = removedTopics(profile, prefs).filter((topic) => topic.subject === subject);
  const addable = addableTopics(profile, prefs).filter((topic) => topic.subject === subject);
  const narrowed = !!needle || statuses.length > 0;
  const sections = chapters
    .map((chapter) => ({ chapter, topics: chapter.topics.filter((topic) => (!needle || topic.name.toLowerCase().includes(needle)) && (!statuses.length || statuses.includes(stats[topic.id]?.status ?? "not_started"))) }))
    .filter((section) => section.topics.length);

  // D1: the first read shows the section's loading screen, the same as this segment's loading.tsx, so the route's skeleton never hands over to another shape.
  if (topicRows.initial) return <SectionSkeleton shape="rows" />;
  return (
    <PageContent
      title="Działy"
      info="Wszystkie działy i tematy roadmapy. W trybie edycji oznaczysz znane tematy, zmienisz kolejność, dodasz albo usuniesz tematy."
      controls={
        <Segmented
          label="Tryb"
          defaultValue={mode}
          onChange={setMode}
          options={[
            { value: "browse", label: "Przeglądaj" },
            { value: "edit", label: "Edytuj" },
          ]}
        />
      }
      wide
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SubjectSelect subject={subject} href={(next) => `/dashboard/roadmap/chapters?subject=${next}`} />
          <FilterMenu icon={ListFilter} groups={STATUS_FILTER} value={filters} onChange={setFilters} />
          {editing ? (
            <>
              <Button variant="secondary" size="toolbar" icon={Plus} onClick={() => setAdding(true)} disabled={!addable.length}>
                Dodaj temat
              </Button>
              <Button variant="ghost" size="toolbar" icon={RotateCcw} onClick={() => setResetting(true)}>
                Przywróć domyślną
              </Button>
            </>
          ) : null}
        </div>
        <SearchField label="Szukaj tematu" placeholder="Szukaj tematu…" className="w-full sm:w-72" value={query} onChange={setQuery} />
      </div>

      {narrowed && sections.length ? <p className="mt-3 text-sm text-steel">{sections.reduce((sum, section) => sum + section.topics.length, 0)} z {topicsCount(chapters.reduce((sum, chapter) => sum + chapter.topics.length, 0))}</p> : null}
      {topicRows.status === "loading" ? (
        <div className="mt-5">
          <TopicRowsSkeleton rows={8} />
        </div>
      ) : topicRows.status === "error" ? (
        <DataErrorLine className="mt-5" onRetry={topicRows.retry} />
      ) : sections.length ? (
        <div className="mt-5 flex flex-col gap-7">
          {sections.map(({ chapter, topics }) => (
            <section key={chapter.id} id={chapter.id} aria-labelledby={`${chapter.id}-name`} className="scroll-mt-6">
              <div className="mb-2.5 flex items-center gap-3 px-1">
                <h2 id={`${chapter.id}-name`} className="flex min-w-0 flex-1 gap-1 text-sm font-semibold text-charcoal">
                  <span className="truncate">{chapter.name}</span>
                  {/* One quiet count in the header line (E5): the section's topics mastered, of all its topics. */}
                  <span className="shrink-0 font-normal tabular-nums text-fog">
                    · {chapter.done}/{chapter.topics.length} opanowane
                  </span>
                </h2>
                <span className="hidden w-36 sm:block">
                  <ProgressCell value={chapter.progress} />
                </span>
                {editing ? (
                  <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setRemoving({ chapterId: chapter.id, topicIds: chapter.topics.map((topic) => topic.id) })}>
                    Usuń dział
                  </Button>
                ) : null}
              </div>
              <ul className="flex flex-col gap-2">
                {topics.map((topic, index) => (
                  <TopicCard key={topic.id} topic={topic} first={index === 0} last={index === topics.length - 1} editing={editing} locked={narrowed} onPractise={topicStart.open} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState className="mt-5" title={needle ? `Brak tematów dla „${query.trim()}”` : "Nic nie pasuje do filtrów"} description={needle ? "Sprawdź pisownię albo wyczyść wyszukiwanie." : "Zmień status albo wyczyść filtr."} card={() => <GhostCard icon={Layers} />} />
      )}


      {removed.length ? (
        <Card className="mt-6 p-4" as="section">
          <CardHeader title="Usunięte z roadmapy" action={<Button variant="secondary" size="xs" onClick={() => restoreTopics(removed.map((topic) => topic.id))}>Przywróć wszystkie</Button>} />
          <ul className="flex flex-wrap gap-1.5">
            {removed.map((topic) => (
              <li key={topic.id}>
                <button type="button" onClick={() => restoreTopics([topic.id])} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-smoke px-2.5 text-xs text-steel outline-none transition-colors hover:border-charcoal hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
                  <Undo2 className="size-3" strokeWidth={2} aria-hidden />
                  {topic.name}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Dodaj temat" description="Tematy spoza zakresu Twojego egzaminu — na przykład z poziomu rozszerzonego." size="lg">
        <ul className="flex flex-col">
          {addable.map((topic) => (
            <li key={topic.id} className="flex items-center gap-3 border-b border-ash/70 py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-charcoal">{topic.name}</span>
                <span className="block truncate text-xs text-fog">
                  {topic.chapterName} · {topic.exams.includes("mr") ? "rozszerzenie" : topic.exams.includes("e8") ? "egzamin ósmoklasisty" : "matura"}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={Plus}
                onClick={() => {
                  addTopic(topic.id);
                  notify(`Dodano: ${topic.name}.`);
                }}
              >
                Dodaj
              </Button>
            </li>
          ))}
        </ul>
        {!addable.length ? <MiniEmpty icon={Search}>Wszystkie tematy tego przedmiotu są już na roadmapie.</MiniEmpty> : null}
      </Dialog>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Usunąć dział „${removing ? CHAPTER_BY_ID[removing.chapterId]?.name : ""}”?`}
        description={`${topicsCount(removing?.topicIds.length ?? 0)} zniknie z roadmapy i rekomendacji. Wyniki zostaną zachowane, a dział przywrócisz w sekcji „Usunięte z roadmapy”.`}
        confirmLabel="Usuń dział"
        danger
        onConfirm={() => {
          if (removing) removeTopics(removing.topicIds);
          setRemoving(null);
          notify("Usunięto dział z roadmapy.");
        }}
      />
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        title="Przywrócić domyślną roadmapę?"
        description="Cofniesz wszystkie zmiany w tym profilu: oznaczenia „znam”, kolejność, dodane i usunięte tematy. Wyniki zostają."
        confirmLabel="Przywróć"
        onConfirm={() => {
          resetRoadmap();
          setResetting(false);
          notify("Przywrócono domyślną roadmapę.");
        }}
      />
      {topicStart.popup}
    </PageContent>
  );
}

/** One topic as dub's link card; the whole card opens the topic, the controls on it sit above that link. */
function TopicCard({ topic, first, last, editing, locked, onPractise }: { topic: ReturnType<typeof chaptersFor>[number]["topics"][number]; first: boolean; last: boolean; editing: boolean; locked: boolean; onPractise: (topicId: string) => void }) {
  const router = useDashboardRouter();
  const { notify } = useDashboard();
  const { state, profile, stats } = useStudy();
  const [menu, setMenu] = useState(false);
  const entry = stats[topic.id];
  const pref = (state.topicPrefs[profile.id] ?? {})[topic.id];
  const accent = SUBJECT_DATA[topic.subject].accent;
  const practicable = coveredTopics(topic.subject).has(topic.id);
  const control = "relative grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:pointer-events-none disabled:opacity-30";
  return (
    <li className="relative flex items-center gap-3 rounded-xl border border-ash bg-white px-3 py-3 transition-[filter] duration-150 hover:drop-shadow-[0_2px_4px_#222a350d] sm:px-4">
      <Link href={topicHref(topic.id)} aria-label={topic.name} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-black/50 focus-visible:ring-offset-2" />
      {editing ? (
        <span className="relative flex flex-col">
          <button type="button" disabled={first || locked} onClick={() => moveTopic(topic.id, -1)} aria-label={`Przesuń wyżej: ${topic.name}`} className={cn(control, "size-5 rounded")}>
            <ArrowUp className="size-3" strokeWidth={2.25} aria-hidden />
          </button>
          <button type="button" disabled={last || locked} onClick={() => moveTopic(topic.id, 1)} aria-label={`Przesuń niżej: ${topic.name}`} className={cn(control, "size-5 rounded")}>
            <ArrowDown className="size-3" strokeWidth={2.25} aria-hidden />
          </button>
        </span>
      ) : null}
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full border border-ash bg-gradient-to-b from-white to-paper-mist">
        <topic.icon className={cn("size-[18px]", accentStyles[accent].text)} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-charcoal">{topic.name}</span>
          {pref?.added ? <Badge tone="violet">Dodany</Badge> : null}
          {topic.exams.includes("mr") && !topic.exams.includes("mp") ? <Badge>Rozszerzenie</Badge> : null}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-sm text-fog">
          <CornerDownRight className="size-3.5 shrink-0 text-silver" strokeWidth={1.75} aria-hidden />
          <span className="truncate">{topic.concepts.length ? topic.concepts.join(", ") : topic.description}</span>
          {entry?.lastAt ? <span className="hidden shrink-0 text-silver md:inline">· {formatDate(entry.lastAt)}</span> : null}
        </span>
      </span>
      <span className="hidden sm:block">
        <StatusBadge status={entry?.status ?? "not_started"} declared={entry?.declared} />
      </span>
      {editing ? (
        <>
          <button
            type="button"
            aria-pressed={!!pref?.familiar}
            onClick={() => setFamiliar([topic.id], !pref?.familiar)}
            className={cn("relative inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", pref?.familiar ? "border-[#bbf7d0] [html[data-dashboard-theme=dark]_&]:border-[#22c55e]/30 bg-soft-mint text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "border-ash bg-white text-steel hover:border-smoke")}
          >
            <Check className="size-3" strokeWidth={2.5} aria-hidden />
            Znam
          </button>
          <button type="button" onClick={() => removeTopics([topic.id])} aria-label={`Usuń z roadmapy: ${topic.name}`} className={cn(control, "hover:bg-[#fee2e2] [html[data-dashboard-theme=dark]_&]:hover:bg-[#ef4444]/15 hover:text-alert-red")}>
            <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden />
          </button>
        </>
      ) : (
        <Popover
          open={menu}
          onOpenChange={setMenu}
          label={`Opcje: ${topic.name}`}
          className="w-56 p-1"
          trigger={(props) => (
            <button type="button" {...props} aria-label={`Opcje: ${topic.name}`} className={control}>
              <EllipsisVertical className="size-4" aria-hidden />
            </button>
          )}
        >
          <div role="menu">
            {practicable ? (
              <MenuItem
                icon={Play}
                onClick={() => {
                  setMenu(false);
                  onPractise(topic.id);
                }}
              >
                Ćwicz ten temat
              </MenuItem>
            ) : null}
            <MenuItem icon={MessageSquareText} onClick={() => router.push(`/dashboard/tutor?q=${encodeURIComponent(`Wytłumacz mi temat: ${topic.name}`)}`)}>
              Zapytaj Korepetytora
            </MenuItem>
            <MenuItem
              icon={Check}
              onClick={() => {
                setFamiliar([topic.id], !pref?.familiar);
                setMenu(false);
                notify(pref?.familiar ? `„${topic.name}” wraca do nauki.` : `Oznaczono „${topic.name}” jako znany.`);
              }}
            >
              {pref?.familiar ? "Usuń oznaczenie „znam”" : "Znam ten temat"}
            </MenuItem>
            <MenuItem
              icon={Trash2}
              danger
              onClick={() => {
                removeTopics([topic.id]);
                setMenu(false);
                notify(`Usunięto „${topic.name}” z roadmapy.`);
              }}
            >
              Usuń z roadmapy
            </MenuItem>
          </div>
        </Popover>
      )}
    </li>
  );
}

/* ── Ukończone ───────────────────────────────────────────────────────────── */

const PAGE = 20;

/**
 * dub's Payouts page (screenshot 09): the two totals in a grey strip with
 * their actions, the filter, and the table with its pager.
 */
export function CompletedTopicsView() {
  const { state, stats, profile } = useStudy();
  const [filters, setFilters] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const subjects = filters.map((key) => key.split(":")[1]);
  const all = Object.values(stats).filter((entry) => TOPICS[entry.topicId] && entry.status === "mastered" && !entry.declared && profile.subjects.includes(TOPICS[entry.topicId].subject));
  const done = all.filter((entry) => !subjects.length || subjects.includes(TOPICS[entry.topicId].subject)).sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
  const pages = Math.max(1, Math.ceil(done.length / PAGE));
  const shown = done.slice(page * PAGE, page * PAGE + PAGE);
  const mastered = all.length;
  // The same count as Wyniki's (engine `practisedCount`): Przećwiczony or Opanowany, over every subject's roadmap.
  const practised = practisedCount(scopeTopics(profile, state), stats);

  return (
    <PageContent title="Ukończone tematy" info="Tematy o statusie Opanowany — także te oznaczone jako znane." wide>
      <div className="grid grid-cols-1 divide-y divide-ash overflow-hidden rounded-cards border border-ash bg-canvas-muted sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="flex items-start justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-sm text-steel">Opanowane</p>
            <p className="mt-1 text-2xl font-medium tabular-nums text-charcoal">{topicsCount(mastered)}</p>
          </div>
          <ButtonLink href="/dashboard/training/review" size="xs" variant="secondary">
            Powtórki
          </ButtonLink>
        </div>
        <div className="flex items-start justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-sm text-steel">Przećwiczone</p>
            <p className="mt-1 text-2xl font-medium tabular-nums text-charcoal">
              {practised.done} z {practised.of}
            </p>
          </div>
          <ButtonLink href="/dashboard/roadmap" variant="secondary" size="xs">
            Roadmapa
          </ButtonLink>
        </div>
      </div>

      <div className="mt-4">
        <FilterMenu icon={ListFilter} groups={[{ label: "Przedmiot", options: profile.subjects.map((subject) => ({ value: subject, label: SUBJECT_DATA[subject].name, icon: SUBJECT_DATA[subject].icon })) }]} value={filters} onChange={(value) => { setFilters(value); setPage(0); }} />
      </div>
      <Card className="mt-3 overflow-hidden">
        {/* Below md the table's columns become rows, as on Historia, so nothing is cut off. */}
        {shown.length ? (
          <ul className="divide-y divide-ash/70 md:hidden">
            {shown.map((entry) => {
              const topic = TOPICS[entry.topicId];
              return (
                <li key={entry.topicId}>
                  <Link href={topicHref(topic.id)} className="flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
                    <SubjectMark subject={topic.subject} size="xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-charcoal">{topic.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-fog">{topic.chapterName}</span>
                      <span className="block truncate text-xs tabular-nums text-fog">
                        {entry.answered} odp. · {entry.lastAt ? formatDate(entry.lastAt) : "—"}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="flex items-center gap-1.5">
                        <StatusBadge status={entry.status} declared={entry.declared} />
                        {entry.familiar && !entry.declared ? <Badge>Znany</Badge> : null}
                      </span>
                      <span className="text-xs tabular-nums text-steel">{entry.answered ? `${Math.round(entry.accuracy * 100)}%` : "—"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        {shown.length ? (
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-ash text-charcoal">
                  {["Temat", "Dział", "Status", "Odpowiedzi", "Poprawność", "Ostatnio"].map((column) => (
                    <th key={column} scope="col" className="px-4 py-2.5 font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((entry) => {
                  const topic = TOPICS[entry.topicId];
                  return (
                    <tr key={entry.topicId} className="border-b border-ash/70 transition-colors last:border-b-0 hover:bg-canvas-muted">
                      <td className="px-4 py-3">
                        <Link href={topicHref(topic.id)} className="flex items-center gap-2.5 font-medium text-charcoal hover:underline">
                          <SubjectMark subject={topic.subject} size="xs" />
                          {topic.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-steel">{topic.chapterName}</td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-1.5">
                          <StatusBadge status={entry.status} declared={entry.declared} />
                          {entry.familiar && !entry.declared ? <Badge>Znany</Badge> : null}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-steel">{entry.answered}</td>
                      <td className="px-4 py-3 tabular-nums text-steel">{entry.answered ? `${Math.round(entry.accuracy * 100)}%` : "—"}</td>
                      <td className="px-4 py-3 text-steel">{entry.lastAt ? formatDate(entry.lastAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState bordered={false} className="md:min-h-[360px]" title="Jeszcze nic ukończonego" description={`Temat trafia tutaj, gdy rozwiązujesz go pewnie: co najmniej ${MASTERED_ANSWERS} odpowiedzi, w tym ${Math.round(MASTERED_ACCURACY * 100)}% poprawnych.`} card={() => <GhostCard icon={Check} />} actions={<ButtonLink href="/dashboard/roadmap">Otwórz roadmapę</ButtonLink>} />
        )}
        {done.length ? <ListFooter summary={<>Wyświetlasz <span className="font-semibold">{done.length}</span> {pluralWord(done.length, "temat", "tematy", "tematów")}</>} page={page} pages={pages} onPage={setPage} /> : null}
      </Card>
    </PageContent>
  );
}

/**
 * "Ćwicz" on a topic never starts a quiz on one click: it opens the start
 * popup (TrainingPreview) for that topic with the ways in as rows — its
 * lesson while unread, a training, and a review of its misses when there
 * are some — the one that fits the topic's state picked and marked
 * "Polecane". `onLesson` replaces the lesson's link where the lesson is
 * already on the page.
 */
function useTopicStart() {
  const { state, profile, stats, log } = useStudy();
  const start = useStartPractice();
  const router = useDashboardRouter();
  const [picked, setPicked] = useState<Preview | null>(null);
  const open = (topicId: string, onLesson?: () => void) => {
    const topic = TOPICS[topicId];
    if (!topic) return;
    const count = Math.min(10, trainingLength(state));
    const lesson = !!LESSONS[topicId] && !(state.topicPrefs[profile.id] ?? {})[topicId]?.lessonDone;
    const practicable = coveredTopics(topic.subject).has(topicId);
    const misses = [...new Set(log.filter((record) => recordTopics(record).includes(topicId) && !record.correct).map((record) => record.questionId))].slice(-10);
    const status = stats[topicId]?.status ?? "not_started";
    const recommended = lesson && status === "not_started" ? "lesson" : misses.length >= 3 ? "review" : practicable ? "training" : "lesson";
    const choices: Choice[] = [];
    if (lesson) choices.push({ id: "lesson", label: "Lekcja", detail: "8 min", recommended: recommended === "lesson", run: onLesson ?? (() => router.push(`/dashboard/roadmap/topics/${encodeURIComponent(topicId)}`)) });
    if (practicable) choices.push({ id: "training", label: "Trening", detail: `${tasks(count)} · ok. ${Math.round(count * 2.5)} min`, recommended: recommended === "training", start: () => start({ title: topic.name, subject: topic.subject, topicIds: [topicId], difficulty: state.settings.difficulty, mode: "learning", count }, "custom", undefined, undefined, undefined, true) });
    if (practicable && misses.length) choices.push({ id: "review", label: "Powtórz błędne", detail: tasks(misses.length), recommended: recommended === "review", start: () => start({ title: `Powtórka: ${topic.name}`, subject: topic.subject, topicIds: [topicId], difficulty: state.settings.difficulty, mode: "review", count: misses.length }, "review", "Zadania z tego tematu z błędną odpowiedzią.", misses) });
    if (!choices.length) return;
    if (!choices.some((entry) => entry.recommended)) choices[0].recommended = true;
    setPicked({ title: topic.name, description: topic.description, spec: { subject: topic.subject, topics: [topic.name], mode: "learning", count }, mark: <SubjectIcon spec={{ subject: topic.subject }} size="md" />, choices });
  };
  return { open, popup: <TrainingPreview picked={picked} onClose={() => setPicked(null)} /> };
}

/* ── Temat ───────────────────────────────────────────────────────────────── */

/**
 * A topic's lesson as a docs article (PRODUCT.md: "a roadmap node is a full
 * learning module"): the introduction, the rules that matter, one worked
 * example, a way to remember it, three tasks to check yourself and the
 * summary, which marks the lesson read — the topic is under way from then.
 * Topics without a written lesson say so and offer practice.
 */
function LessonPanel({ topicId, hasQuestions, done, starting, onPractice, onChoose }: { starting: boolean; topicId: string; hasQuestions: boolean; done: boolean; onPractice: (count: number) => void; onChoose: () => void }) {
  const lesson = LESSONS[topicId];
  const math = TOPICS[topicId]?.subject === "math";
  if (!lesson)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <span aria-hidden className="grid size-11 place-items-center rounded-xl border border-ash bg-white">
          <BookOpen className="size-5 text-steel" strokeWidth={1.75} />
        </span>
        <p className="text-sm font-semibold text-charcoal">Lekcji do tego tematu jeszcze nie ma</p>
        <p className="max-w-sm text-sm text-steel">{hasQuestions ? "Na razie poznasz ten temat w treningu, z podpowiedziami i rozwiązaniami." : "Ten temat nie ma jeszcze zadań."}</p>
        {hasQuestions ? <Button variant="secondary" onClick={onChoose}>Ćwicz ten temat</Button> : null}
      </div>
    );
  const section = "text-base font-semibold text-charcoal";
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-7 py-2">
      <header>
        <p className="text-pretty text-[15px] leading-7 text-charcoal">{lesson.intro}</p>
      </header>
      <section>
        <h3 className={section}>Najważniejsze</h3>
        <ul className="mt-3 flex flex-col gap-2">
          {lesson.rules.map((rule) => (
            <li key={rule} className={cn("rounded-lg border border-ash bg-white px-4 py-2.5 text-charcoal", math ? "font-serif text-[17px] [font-variant-numeric:lining-nums]" : "text-[15px]")}>
              {rule}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className={section}>Przykład krok po kroku</h3>
        <p className="mt-3 text-[15px] font-medium text-charcoal">{lesson.example.task}</p>
        <ol className="mt-3 flex flex-col gap-2.5">
          {lesson.example.steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-[15px] leading-6 text-charcoal">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-paper-mist text-xs font-semibold tabular-nums text-steel">
                {index + 1}
              </span>
              <span className="pt-px">{step}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="rounded-xl border border-electric-blue/20 bg-soft-blue/50 px-4 py-3.5 [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/10">
        <h3 className="text-sm font-semibold text-charcoal">Jak zapamiętać</h3>
        <p className="mt-1 text-pretty text-[15px] leading-6 text-charcoal">{lesson.tip}</p>
      </section>
      <section>
        <h3 className={section}>Sprawdź się</h3>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ash bg-white px-4 py-3">
          <p className="text-sm text-steel">{hasQuestions ? "Trzy zadania z tego tematu, z podpowiedziami." : "Ten temat nie ma jeszcze zadań."}</p>
          {hasQuestions ? (
            <Button variant="secondary" icon={Play} busy={starting} onClick={() => onPractice(3)}>
              Sprawdź się · 3 zadania
            </Button>
          ) : null}
        </div>
      </section>
      <section className="border-t border-ash pt-6">
        <h3 className={section}>Podsumowanie</h3>
        <p className="mt-2 text-pretty text-[15px] leading-7 text-charcoal">{lesson.summary}</p>
        {done ? (
          <p className="mt-4 flex items-center gap-2 text-sm font-medium text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]">
            <Check className="size-4" strokeWidth={2.5} aria-hidden />
            Lekcja przerobiona
          </p>
        ) : (
          <Button variant="secondary" icon={Check} className="mt-4" onClick={() => completeLesson(topicId)}>
            Lekcja przerobiona
          </Button>
        )}
      </section>
    </article>
  );
}

export function TopicView({ id }: { id: string }) {
  const { notify } = useDashboard();
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const [tab, setTab] = useState<"lesson" | "questions" | "concepts">("lesson");
  const topicStart = useTopicStart();
  const choose = () => topicStart.open(id, () => setTab("lesson"));
  const [allActivity, setAllActivity] = useState(false);
  const topic = TOPICS[id];
  if (!topic) {
    return (
      <PageContent title="Temat">
        <EmptyState title="Nie ma takiego tematu" description="Sprawdź roadmapę." card={() => <GhostCard icon={Layers} />} actions={<ButtonLink href="/dashboard/roadmap">Roadmapa</ButtonLink>} />
      </PageContent>
    );
  }
  const entry = stats[topic.id];
  const pref = state.topicPrefs[profile.id]?.[topic.id];
  const records = log.filter((record) => recordTopics(record).includes(topic.id));
  const questions = allQuestions().filter((question) => question.topicId === topic.id);
  const concepts = (topic.concepts.length ? topic.concepts : Array.from(new Set(questions.map((question) => question.concept.trim() || question.topicName).filter(Boolean)))).map((concept) => {
    const own = records.filter((record) => (record.concept.trim() || topic.name) === concept);
    return { concept, answered: own.length, correct: own.filter((record) => record.correct).length };
  });
  const exams = topic.exams.map((tag) => ({ e8: "Egzamin ósmoklasisty", mp: "Matura podstawowa", mr: "Matura rozszerzona", mu: "Matura ustna" })[tag]);
  const status = entry?.status ?? "not_started";
  const nextStatus = STATUS_ORDER[STATUS_ORDER.indexOf(status) + 1];
  const correct = records.filter((record) => record.correct).length;
  const chaptersHref = `/dashboard/roadmap/chapters?subject=${topic.subject}`;
  const next = Object.values(TOPICS)
    .filter((candidate) => candidate.subject === topic.subject && candidate.order > topic.order)
    .sort((a, b) => a.order - b.order)[0];
  const activity = records.slice().reverse();
  const shownActivity = allActivity ? activity : activity.slice(0, 5);
  const sessions = new Map(sessionLog(state, profile.id).map((session) => [session.id, session]));
  const sourceName = (record: (typeof records)[number]) => {
    const session = sessions.get(record.sourceId);
    if (record.source === "practice") return session?.title ?? state.practices.find((practice) => practice.id === record.sourceId)?.title ?? "Trening";
    const paper = session?.paperId ? PAPER_BY_ID[session.paperId] : undefined;
    return `Symulacja${paper ? ` · ${paperName(paper)}` : ""}`;
  };

  return (
    <PageContent
      title={
        <span className="flex min-w-0 items-center gap-2">
          <Link href={chaptersHref} aria-label={`Działy: ${topic.chapterName}`} className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-ash text-steel outline-none transition-colors hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            <Layers className="size-4" strokeWidth={1.75} aria-hidden />
          </Link>
          <ChevronRight className="size-3.5 shrink-0 text-silver" aria-hidden />
          <span className="hidden sm:contents">
            <SubjectMark subject={topic.subject} size="xs" />
          </span>
          {/* On phones the header can't hold the name: it keeps the way back, and the name reads in full above the stats. */}
          <span className="truncate max-sm:sr-only">{topic.name}</span>
          <span aria-hidden className="truncate text-steel sm:hidden">{topic.chapterName}</span>
        </span>
      }
      controls={
        <>
          <ButtonLink href={`/dashboard/tutor?q=${encodeURIComponent(`Wytłumacz mi temat: ${topic.name}`)}`} variant="secondary" icon={Zap}>
            Zapytaj
          </ButtonLink>
          {questions.length ? (
            <span className="hidden sm:contents">
              <Button onClick={choose}>Ćwicz ten temat</Button>
            </span>
          ) : null}
        </>
      }
    >
      <div className="mb-3 flex flex-col gap-3 sm:hidden">
        <p aria-hidden className="flex items-start gap-2 text-lg font-semibold leading-7 text-charcoal">
          <span className="mt-1.5 shrink-0">
            <SubjectMark subject={topic.subject} size="xs" />
          </span>
          <span className="min-w-0 text-pretty">{topic.name}</span>
        </p>
        {questions.length ? <Button className="w-full" onClick={choose}>Ćwicz ten temat</Button> : null}
      </div>
      <StatStrip
        size="sm"
        items={[
          { label: "Postęp", value: entry?.declared ? "Do potwierdzenia" : `${entry?.progress ?? 0}%` },
          { label: "Odpowiedzi", value: records.length, note: records.length ? `(${correct} dobrze)` : undefined },
          { label: "Poprawność", value: entry?.answered ? `${Math.round(entry.accuracy * 100)}%` : "—" },
          { label: "Ostatnio", value: entry?.lastAt ? formatDate(entry.lastAt) : "—" },
        ]}
      />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {/* dub's customer page: tabs on a grey tray, the open tab's table on a white sheet inside it */}
          <section className="rounded-cards border border-ash bg-canvas-muted">
            <div role="tablist" aria-label="Zawartość tematu" className="flex gap-1 p-1.5">
              {(
                [
                  { value: "lesson", label: "Lekcja", icon: BookOpen },
                  { value: "questions", label: "Zadania", icon: ListChecks },
                  { value: "concepts", label: "Pojęcia", icon: Shapes },
                ] as const
              ).map((item) => {
                const selected = tab === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setTab(item.value)}
                    className={cn(
                      "flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm outline-none transition-[background-color,border-color,color] duration-150 focus-visible:ring-2 focus-visible:ring-black/50",
                      selected ? "border-ash bg-white font-medium text-charcoal shadow-subtle" : "border-transparent text-steel hover:text-charcoal",
                    )}
                  >
                    <item.icon className="size-4" strokeWidth={1.75} aria-hidden />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="-mx-px -mb-px rounded-cards border border-ash bg-white p-4">
              {tab === "lesson" ? (
                <LessonPanel topicId={topic.id} hasQuestions={questions.length > 0} done={!!pref?.lessonDone} onChoose={choose} starting={busy("check")} onPractice={(count) => void press("check", () => start({ title: topic.name, subject: topic.subject, topicIds: [topic.id], difficulty: state.settings.difficulty, mode: "learning", count }, "custom", undefined, undefined, undefined, true))} />
              ) : (
              <>
              <h2 className="text-base font-semibold text-charcoal">{tab === "questions" ? "Zadania" : "Pojęcia"}</h2>
              <div className="mt-3 overflow-hidden rounded-lg border border-ash">
                <div className="overflow-x-auto">
                  {tab === "questions" ? (
                    questions.length ? (
                      <table className="w-full min-w-[520px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-ash text-charcoal">
                            {["Zadanie", "Pojęcie", "Wynik"].map((column) => (
                              <th key={column} scope="col" className="px-3 py-2.5 font-medium">
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {questions.map((question) => {
                            const own = records.filter((record) => record.questionId.split("~")[0] === question.base);
                            return (
                              <tr key={question.id} className="border-b border-ash">
                                <td className="max-w-0 truncate px-3 py-2.5 text-charcoal"><PromptText question={question} /></td>
                                <td className="w-44 truncate px-3 py-2.5 text-steel">{question.concept.trim() || question.topicName}</td>
                                <td className="w-28 px-3 py-2.5 tabular-nums text-steel">{own.length ? `${own.filter((record) => record.correct).length} z ${own.length}` : "—"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <MiniEmpty icon={Layers}>Ten temat nie ma jeszcze zadań.</MiniEmpty>
                    )
                  ) : concepts.length ? (
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-ash text-charcoal">
                          {["Pojęcie", "Odpowiedzi", "Poprawność"].map((column) => (
                            <th key={column} scope="col" className="px-3 py-2.5 font-medium">
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {concepts.map((concept) => (
                          <tr key={concept.concept} className="border-b border-ash">
                            <td className="px-3 py-2.5 text-charcoal">{concept.concept}</td>
                            <td className="w-32 px-3 py-2.5 tabular-nums text-steel">{concept.answered || "—"}</td>
                            <td className="w-32 px-3 py-2.5 tabular-nums text-steel">{concept.answered ? `${Math.round((concept.correct / concept.answered) * 100)}%` : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <MiniEmpty icon={Shapes}>Pojęcia tego tematu pojawią się wraz z zadaniami.</MiniEmpty>
                  )}
                </div>
                {(tab === "questions" ? questions.length : concepts.length) ? (
                  <p className="px-3 py-2.5 text-sm text-steel">
                    {tab === "questions" ? `${questions.length} z ${questions.length} zadań` : `${concepts.length} z ${concepts.length} pojęć`}
                  </p>
                ) : null}
              </div>
              </>
              )}
            </div>
          </section>

          <section className="mt-6 px-4">
            <div className="flex min-h-8 items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-charcoal">Aktywność</h2>
              {activity.length > 5 ? (
                <Button size="xs" variant="secondary" onClick={() => setAllActivity(!allActivity)}>
                  {allActivity ? "Pokaż mniej" : "Pokaż wszystko"}
                </Button>
              ) : null}
            </div>
            {activity.length ? (
              <ol className="mt-3">
                {shownActivity.map((record, index) => {
                  const Icon = record.correct ? Check : X;
                  return (
                    <li key={`${record.sourceId}-${record.questionId}`} className="relative flex gap-3 pb-5 last:pb-0">
                      {index < shownActivity.length - 1 ? <span aria-hidden className="absolute bottom-0 left-2 top-6 w-px bg-ash" /> : null}
                      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-steel">
                        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-4">
                          <Link href={record.source === "practice" ? `/dashboard/training/${record.sourceId}` : `/dashboard/simulations/attempt/${record.sourceId}/report`} className="truncate text-sm text-charcoal outline-none hover:underline focus-visible:underline">
                            {record.correct ? "Poprawna odpowiedź" : "Błędna odpowiedź"}
                          </Link>
                          <span className="shrink-0 text-sm tabular-nums text-fog">{formatDate(record.at)}</span>
                        </div>
                        <div className="mt-1.5 flex min-w-0 flex-wrap gap-1.5">
                          {/* A CKE task has no concept of its own. */}
                          {[record.concept, sourceName(record), `${record.points} z ${record.max} pkt`].filter(Boolean).map((detail) => (
                            <span key={detail} className="max-w-64 truncate rounded-md border border-ash bg-canvas-muted px-1.5 py-0.5 text-xs text-steel">
                              {detail}
                            </span>
                          ))}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-fog">Tu pojawi się każda odpowiedź z tego tematu — z treningów i symulacji.</p>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-4">
          <Card as="section">
            <div className="p-4">
              <div className="flex items-start justify-between gap-3">
                <SubjectMark subject={topic.subject} size="lg" />
                <Button
                  size="xs"
                  variant="secondary"
                  icon={Check}
                  aria-pressed={!!pref?.familiar}
                  onClick={() => {
                    setFamiliar([topic.id], !pref?.familiar);
                    notify(pref?.familiar ? "Cofnięto oznaczenie." : "Oznaczono jako znany.");
                  }}
                >
                  {pref?.familiar ? "Znany" : "Znam ten temat"}
                </Button>
              </div>
              <h2 className="mt-3 text-base font-semibold text-charcoal">{topic.name}</h2>
            </div>
            <ul className="flex flex-col gap-2 border-t border-ash p-4 text-sm text-steel">
              {[
                { icon: GraduationCap, text: examName(profile) },
                { icon: BookOpen, text: SUBJECT_DATA[topic.subject].name },
                { icon: Layers, text: topic.chapterName },
                { icon: CalendarDays, text: records.length ? `Od ${formatDate(records[0].at)}` : "Jeszcze bez odpowiedzi" },
              ].map((row) => (
                <li key={row.text} className="flex min-w-0 items-center gap-2">
                  <row.icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                  <span className="truncate">{row.text}</span>
                </li>
              ))}
            </ul>
            <dl className="flex flex-col gap-4 border-t border-ash p-4 text-sm">
              <div>
                <dt className="font-semibold text-charcoal">Szczegóły</dt>
                <dd className="mt-1.5 text-pretty text-steel">{topic.description}</dd>
              </div>
              <div>
                <dt className="font-semibold text-charcoal">Egzaminy</dt>
                {exams.map((exam) => (
                  <dd key={exam} className="mt-1.5 text-steel">
                    {exam}
                  </dd>
                ))}
              </div>
              <div>
                <dt className="font-semibold text-charcoal">Status</dt>
                <dd className="mt-1.5 grid grid-cols-[72px_1fr] gap-y-1.5 text-steel">
                  <span className="text-fog">Teraz</span>
                  <span>{STATUS_LABEL[status]}</span>
                  <span className="text-fog">Dalej</span>
                  <span>{nextStatus ? STATUS_LABEL[nextStatus] : "—"}</span>
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="flex flex-col gap-4 p-4 text-sm" as="section">
            <div>
              <h2 className="font-semibold text-charcoal">Dział</h2>
              <Link href={chaptersHref} className="mt-1.5 flex min-w-0 items-center gap-2 text-steel outline-none hover:text-charcoal hover:underline focus-visible:underline">
                <Layers className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
                <span className="truncate">{topic.chapterName}</span>
              </Link>
            </div>
            {next ? (
              <div>
                <h2 className="font-semibold text-charcoal">Następny temat</h2>
                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-steel">
                    <SubjectMark subject={next.subject} size="xs" />
                    <span className="truncate">{next.name}</span>
                  </span>
                  <ButtonLink href={`/dashboard/roadmap/topics/${encodeURIComponent(next.id)}`} size="xs" variant="secondary" icon={ArrowRight}>
                    Przejdź
                  </ButtonLink>
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
      {topicStart.popup}
    </PageContent>
  );
}
