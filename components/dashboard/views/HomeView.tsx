"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection, OFFLINE_ROW } from "@/components/dashboard/OfflineBanner";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useMemo } from "react";
import Link from "next/link";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { BookOpen, Check, PencilLine, RotateCcw, ScanSearch, Timer } from "lucide-react";
import { Chip } from "@/components/dashboard/kit";
import { MiniTrend, TimeChart } from "@/components/dashboard/charts";
import { PaperThumb, nextPaper } from "@/components/dashboard/simulation/shared";
import { PAPER_BY_ID, paperName, paperTaskCount, type Paper } from "@/lib/dashboard/papers";
import { dataSource, paperForProfile, papersLevel } from "@/lib/dashboard/data/source";
import { useData } from "@/lib/dashboard/data/useData";
import { DataErrorLine, PIECE } from "@/components/dashboard/DashboardSkeleton";
import { simulationReview } from "@/lib/dashboard/tutor";
import { GLASS, ScoreBadge, SubjectMark, practiceName, WashPanel, useStartPractice, useStudy, BRAND_WASH } from "@/components/dashboard/pieces";
import { PageContent, buttonClass, Button, Spinner } from "@/components/dashboard/ui";
import { pluralWord, tasks } from "@/lib/dashboard/content";
import { SUBJECT_DATA, TOPICS } from "@/lib/dashboard/curriculum";
import { chaptersFor, inProfile, windowStart, daysToExam, helloFor, recommendations, scoreAnswers, timeAgo, daySeries, strengths, answersInLastDays, handedInSittings, satPapers, trainingLength } from "@/lib/dashboard/engine";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * Start › Dziś: the frost greeting, today's plan, then what is left open,
 * what is recommended, and a card per area.
 */

/** A card on the overview tray: a white sheet, its title, a small "Zobacz wszystkie" where the list goes on, the body filling the rest. */
function TrayCard({ title, href, linkLabel = "Zobacz wszystkie", children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col rounded-xl border border-ash bg-white px-4 py-3">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-charcoal">{title}</h2>
        {href ? (
          <Link href={href} className={cn(buttonClass("secondary", "xs"), "shrink-0")}>
            {linkLabel}
          </Link>
        ) : null}
      </div>
      <div className="mt-2 flex flex-1 flex-col">{children}</div>
    </section>
  );
}

type PlanTask = { key: string; icon: IconComponent; label: string; title: string; /** One short grey reason on the row's right. */ meta: string; minutes?: number; progress?: { done: number; total: number }; topicIds?: string[]; done: number; /** Opening it starts something on the server; a practice already open does not. */ starts?: boolean; open: () => Promise<string | null> | void };

/** A plan row's click: one that starts a training goes through the shared start (its loader, one at a time); the rest just open. */
const pickTask = (task: PlanTask, press: ReturnType<typeof useStartPress>["press"], key: string) => (task.starts ? void press(key, async () => (await task.open()) ?? null) : void task.open());

/**
 * Today's plan, the one source for its rows, the hero's minutes and what Polecane leaves out — built from the
 * roadmap and the history, in this order, three rows at most (2026-11-18):
 *   1. an unfinished practice to finish ("Dokończ · 6/12");
 *   2. "Do powtórki" when there are mistakes from the last week ("4 zadania");
 *   3. the next roadmap topic not mastered and not declared known ("Następny w roadmapie");
 *   4. a weak topic from the last simulation ("Z ostatniej symulacji").
 * On day one (no answers yet) the diagnostic follows the roadmap topic ("Na start").
 * A topic marked known in onboarding never leads unless its answers show it weak. With a daily goal (Cel nauki) the
 * list stops once its minutes reach it. The first row still to do is the hero's one black button.
 */
function useTodayPlan() {
  const { state, profile, log, stats } = useStudy();
  const start = useStartPractice();
  const router = useDashboardRouter();
  const recs = useMemo(() => recommendations(state, profile, stats, log), [state, profile, stats, log]);
  const chapters = useMemo(() => chaptersFor(profile, state, stats), [profile, state, stats]);
  const prefs = state.topicPrefs[profile.id] ?? {};
  const today = new Date().toDateString();
  const mine = state.practices.filter((practice) => practice.profileId === profile.id);
  const todays = mine.filter((practice) => new Date(practice.createdAt).toDateString() === today);
  const share = (practice?: (typeof mine)[number]) => (practice ? (practice.status === "completed" ? 1 : Object.keys(practice.answers).length / Math.max(1, practice.questionIds.length)) : 0);
  // A topic's practice made today: its row is done, or picks up where it stopped.
  const madeFor = (topicId: string) => todays.filter((practice) => practice.origin !== "review" && practice.topicIds.includes(topicId)).sort((x, y) => share(y) - share(x))[0];
  const topicRow = (key: string, topicId: string, meta: string, icon: IconComponent): PlanTask => {
    const topic = TOPICS[topicId];
    const made = madeFor(topicId);
    const config = { title: topic.name, subject: topic.subject, topicIds: [topicId], difficulty: state.settings.difficulty, mode: "learning" as const, count: trainingLength(state) };
    return { key, icon, label: topic.name, title: topic.name, meta, minutes: Math.max(10, Math.round((config.count * 2) / 5) * 5), topicIds: [topicId], done: share(made), starts: !(made && made.status !== "completed"), open: () => (made && made.status !== "completed" ? router.push(`/dashboard/training/session/${made.id}`) : start(config, "recommended", meta)) };
  };
  // Known by the student's own word, and not shown weak by their answers.
  const knownOnly = (topicId: string) => {
    const entry = stats[topicId];
    if (!prefs[topicId]?.familiar) return false;
    return !entry?.answered || entry.accuracy >= 0.6;
  };

  const planned: PlanTask[] = [];
  const open = mine.filter((practice) => practice.status === "in_progress").sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
  const unfinished = open[0];
  // The next subject's diagnostic heads the plan until every subject has a finished one (5b), one row at a time.
  // A diagnostic already under way is the "Dokończ" row below instead.
  const diagnostic = recs.find((item) => item.source === "diagnostic");
  if (diagnostic && unfinished?.origin !== "diagnostic") planned.push({ key: "diagnostic", icon: ScanSearch, label: diagnostic.title, title: diagnostic.title, meta: "Na start", minutes: 10, done: 0, starts: true, open: () => start(diagnostic.config, "diagnostic", diagnostic.reason) });
  if (unfinished) {
    const answered = Object.keys(unfinished.answers).length;
    planned.push({ key: "unfinished", icon: PencilLine, label: practiceName(unfinished), title: practiceName(unfinished), meta: `Dokończ · ${answered} z ${unfinished.questionIds.length} ${unfinished.questionIds.length === 1 ? "zadania" : "zadań"}`, progress: { done: answered, total: unfinished.questionIds.length }, done: 0, open: () => router.push(`/dashboard/training/session/${unfinished.id}`) });
  }
  const wrongIds = [...new Set(log.filter((record) => !record.correct && new Date(record.at).getTime() >= windowStart(7)).map((record) => record.questionId))].slice(-5);
  if (wrongIds.length && unfinished?.origin !== "review") {
    const subject = log.find((record) => record.questionId === wrongIds[0])?.subject ?? profile.subjects[0];
    const made = todays.filter((practice) => practice.origin === "review").sort((x, y) => share(y) - share(x))[0];
    // What the row starts, five tasks at most; Do powtórki counts every mistake.
    const meta = tasks(wrongIds.length);
    planned.push({ key: "review", icon: RotateCcw, label: "Do powtórki", title: "Do powtórki", meta, minutes: Math.max(3, wrongIds.length * 2), done: share(made), starts: !(made && made.status !== "completed"), open: () => (made && made.status !== "completed" ? router.push(`/dashboard/training/session/${made.id}`) : start({ title: "Powtórka błędnych odpowiedzi", subject, topicIds: [], difficulty: state.settings.difficulty, mode: "review", count: wrongIds.length }, "review", "Zadania, w których była błędna odpowiedź.", wrongIds)) });
  }
  const busy = new Set(unfinished?.topicIds ?? []);
  const next = chapters.flatMap((chapter) => chapter.topics).find((topic) => !busy.has(topic.id) && stats[topic.id]?.status !== "mastered" && !knownOnly(topic.id));
  if (next) planned.push(topicRow("roadmap", next.id, "Następny w roadmapie", BookOpen));
  // The last handed-in sitting of this exam: its weakest topic on the roadmap's subjects.
  const last = profile.exam === "e8" || profile.exam === "matura" ? handedInSittings(state, profile.id, profile.exam).at(-1) : undefined;
  const sitting = last && state.simulations.find((attempt) => attempt.id === last.id);
  const fromSitting = sitting ? simulationReview(sitting).topicIds.find((topicId) => TOPICS[topicId] && profile.subjects.includes(TOPICS[topicId].subject) && topicId !== next?.id && !busy.has(topicId) && !knownOnly(topicId)) : undefined;
  if (fromSitting) planned.push(topicRow("simulation", fromSitting, "Z ostatniej symulacji", Timer));
  // Preferencje nauki › Cel nauki (E9b): the rows in order until their minutes reach the goal; no goal, all three.
  const goal = state.settings.dailyGoal;
  let planMinutes = 0;
  const rows = planned.slice(0, 3).filter((task) => {
    if (goal && planMinutes >= goal) return false;
    planMinutes += task.minutes ?? 0;
    return true;
  });

  const lead = rows.find((task) => task.done < 1);
  const topicIds = new Set(rows.flatMap((task) => task.topicIds ?? []));
  return { planned: rows, lead, open, recs, minutes: rows.reduce((sum, task) => sum + (task.minutes ?? 0), 0), inPlan: (item: (typeof recs)[number]) => !!item.topicId && topicIds.has(item.topicId) };
}

/** The plan's rows on the hero's glass: a hover that reads on glass in both themes. */
const PLAN_ROW = "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]";

/**
 * Today's plan as a checklist (dub's task list in its profile banner): up to
 * four rows, a dashed circle for what is open and a green disc with a check
 * for what is done, the task, and its minutes or progress. A click starts it.
 */
function PlanList({ planned, lead }: { planned: PlanTask[]; lead?: PlanTask }) {
  const offline = useOffline();
  const { press, busy } = useStartPress();
  return (
    <ul className="-mx-2 flex flex-col gap-0.5">
      {planned.slice(0, 3).map((task) => {
        const complete = task.done >= 1;
        const waits = offline && !!task.starts;
        return (
          <li key={task.key}>
            <NeedsConnection className="flex w-full rounded-lg" needed={!!task.starts}>
            <button type="button" aria-disabled={waits || undefined} aria-busy={busy(task.key) || undefined} onClick={waits ? undefined : () => pickTask(task, press, task.key)} className={cn(PLAN_ROW, waits && OFFLINE_ROW)}>
              {complete ? (
                <span className="grid size-[18px] shrink-0 place-items-center rounded-full bg-vivid-green">
                  <Check className="size-3 text-[#ffffff]" strokeWidth={3} aria-hidden />
                  <span className="sr-only">zrobione</span>
                </span>
              ) : busy(task.key) ? (
                <Spinner className="size-[18px] shrink-0 text-steel" />
              ) : (
                <span aria-hidden className="size-[18px] shrink-0 rounded-full border-[1.5px] border-dashed border-silver" />
              )}
              {/* On a phone the reason goes under the title, so the title has the row's width (POL 17). */}
              <span className="flex min-w-0 flex-1 flex-col max-sm:py-1.5 sm:flex-row sm:items-center sm:gap-2.5">
                <span className={cn("min-w-0 truncate text-sm sm:flex-1", complete ? "text-fog" : "text-charcoal", task.key === lead?.key && "font-medium")}>{task.label}</span>
                {complete ? null : <span data-plan-meta className="shrink-0 text-xs tabular-nums text-fog">{task.meta}</span>}
              </span>
            </button>
            </NeedsConnection>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Start: the greeting beside a glass card with today's first step and the page's one black button, then the tray
 * (the answers chart beside today's plan and Polecane) and three lists:
 * Przedmioty, Ostatnio, Do powtórki.
 */
export function HomeView() {
  const { state, profile, stats, log } = useStudy();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const { planned, lead, open, recs, minutes, inPlan } = useTodayPlan();
  const offline = useOffline();
  const chapters = useMemo(() => chaptersFor(profile, state, stats), [profile, state, stats]);
  const month = useMemo(() => daySeries(state, profile.id, 30), [state, profile.id]);
  // The chart's ten points: thirty days in threes, as the subject hub draws them, so a day off isn't a fall to zero.
  const series = useMemo(() => Array.from({ length: 10 }, (_, index) => month.slice(index * 3, index * 3 + 3).reduce((sum, point) => sum + point.answered, 0)), [month]);
  // Each day's share of correct answers; a day without answers holds the last one, so the line doesn't fall to zero.
  const accuracy = useMemo(() => month.reduce<number[]>((line, point) => [...line, point.answered ? Math.round((point.correct / point.answered) * 100) : (line.at(-1) ?? 0)], []), [month]);
  const correct = month.reduce((sum, point) => sum + point.correct, 0);
  const studied = useMemo(() => month.map((point) => point.minutes), [month]);
  // The exam's simulation papers from the data source (the bank's while it is on): only a whole exam paper is a simulation.
  const homeExam = profile.exam === "e8" ? "e8" : "matura";
  const homeLevel = papersLevel(profile);
  const paperRows = useData(() => dataSource.getPapers({ exam: homeExam, level: homeLevel }), [homeExam, homeLevel], "papers");
  const simulationPapers = useMemo(() => (paperRows.data ?? []).filter((row) => row.simulation && paperForProfile(row, profile)).map((row) => PAPER_BY_ID[row.slug]).filter((candidate): candidate is Paper => !!candidate), [paperRows.data, profile]);
  const paper = nextPaper(simulationPapers, profile, satPapers(state, profile.id));
  const chats = state.chats.filter((chat) => inProfile(chat, profile.id)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).slice(0, 3);
  const tallRow = "-mx-2 flex h-11 items-center gap-3 rounded-lg px-2 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-electric-blue/50";
  const name = state.profile.firstName.trim();
  const left = daysToExam(profile);
  const recent = answersInLastDays(log, 30);
  const answered = recent.length;
  const studyMinutes = Math.round(recent.reduce((sum, record) => sum + record.ms, 0) / 60_000);
  const top = Math.ceil(Math.max(4, ...series) / 4) * 4;

  const mine = state.practices.filter((practice) => practice.profileId === profile.id);
  // Polecane never repeats what the plan or unfinished work already holds.
  const suggested = recs.filter((item) => item.source !== "diagnostic" && !inPlan(item) && !open.some((practice) => practice.title === item.config.title || (item.topicId && practice.topicIds.includes(item.topicId)))).slice(0, 5);
  const latest = mine.filter((practice) => practice.status === "completed" && practice.completedAt).sort((x, y) => (y.completedAt ?? "").localeCompare(x.completedAt ?? "")).slice(0, 5);
  const toReview = strengths(stats).weak.slice(0, 5);
  const listRow = "-mx-2 flex h-9 items-center gap-3 rounded-lg px-2 outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-electric-blue/50";
  const subjectRows = profile.subjects.map((id) => {
    const topics = chapters.filter((chapter) => chapter.subject === id).flatMap((chapter) => chapter.topics);
    const mastered = topics.filter((topic) => stats[topic.id]?.status === "mastered" && !stats[topic.id]?.declared).length;
    return (
      <li key={id} className="border-b border-ash/70 last:border-b-0">
        <Link href={`/dashboard/subjects/${id}`} className={listRow}>
          <SubjectMark subject={id} size="xs" />
          <span className="min-w-0 flex-1 truncate text-[13px] text-charcoal">{SUBJECT_DATA[id].name}</span>
          <span className="shrink-0 text-[13px] tabular-nums text-steel">
            {mastered} z {topics.length}
          </span>
        </Link>
      </li>
    );
  });
  const onlySubjects = !latest.length && !toReview.length;
  // The next paper, a card of its own: beside the charts once there are answers, in the tray before (E5).
  const paperCard = (
    <TrayCard title="Arkusze" href="/dashboard/simulations">
      {paper ? (
        <Link href="/dashboard/simulations" className="group flex flex-1 flex-col rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-electric-blue/50">
          <PaperThumb paper={paper} />
          <span className="mt-3 truncate text-sm font-medium text-charcoal">{paperName(paper)}</span>
          <span className="truncate text-[13px] tabular-nums text-fog">
            {paper.minutes} min · {tasks(paperTaskCount(paper))}
          </span>
        </Link>
      ) : paperRows.status === "loading" ? (
        // The paper's own shape while it is read, so the card never stands empty.
        <div aria-hidden className="flex flex-1 flex-col">
          <span className={cn("h-[124px] w-full", PIECE)} />
          <span className={cn("mt-4 h-4 w-3/5", PIECE)} />
          <span className={cn("mt-2 h-3 w-2/5", PIECE)} />
        </div>
      ) : paperRows.status === "error" ? (
        <DataErrorLine onRetry={paperRows.retry} />
      ) : (
        <p className="text-sm text-fog">Brak arkuszy dla Twojego egzaminu.</p>
      )}
    </TrayCard>
  );


  return (
    <PageContent title="Dziś" wide>
      <section aria-labelledby="home-hello" className="relative overflow-hidden rounded-cards border border-ash bg-white">
        <WashPanel colors={BRAND_WASH} />
        <div className="relative flex min-h-[200px] flex-col gap-5 p-6 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 id="home-hello" className="text-balance font-satoshi text-display-sm font-medium leading-tight text-charcoal">
              {helloFor(new Date())}
              {name ? `, ${name}` : ""}.
            </h2>
            {left > 0 ? (
              <p className="mt-2 text-base text-steel">
                Zostało {left} {pluralWord(left, "dzień", "dni", "dni")} do {profile.exam === "e8" ? "egzaminu" : "matury"}.
              </p>
            ) : null}
          </div>
          {planned.length ? (
            <div className={cn("flex w-full shrink-0 flex-col gap-3 rounded-2xl p-4 lg:w-[380px]", GLASS, "max-lg:border-ash max-lg:bg-white max-lg:shadow-none max-lg:backdrop-blur-none")}>
              <p className="flex items-center justify-between gap-3 text-[13px] text-steel">
                Plan na dziś
                {minutes ? <span className="tabular-nums">około {minutes} min</span> : null}
              </p>
              <PlanList planned={planned} lead={lead} />
              {lead ? (
                // Starting asks the server (E8); continuing one already open does not.
                <NeedsConnection className="flex w-full rounded-lg" needed={!lead.progress?.done}>
                  <Button className="w-full" busy={busy("lead")} onClick={() => pickTask(lead, press, "lead")} disabled={offline && !lead.progress?.done}>
                    {lead.progress?.done ? "Kontynuuj" : "Zacznij"}
                  </Button>
                </NeedsConnection>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* Before the first answer the charts have nothing to draw: they stay out, and "Na start" in the plan is the one thing to do (E5). */}
      <div className={cn("mt-3 grid grid-cols-1 gap-2 rounded-2xl border border-ash bg-canvas-muted p-2", answered > 0 && "xl:grid-cols-[minmax(0,1fr)_340px]")}>
        {answered ? (
        <section aria-labelledby="home-answers" className="flex min-w-0 flex-col rounded-xl border border-ash bg-white px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="home-answers" className="text-sm text-steel">
                Odpowiedzi · 30 dni
              </h2>
              <p className="mt-0.5 text-2xl font-medium tabular-nums text-charcoal">{answered}</p>
            </div>
            <Link href="/dashboard/progress" className={cn(buttonClass("secondary", "xs"), "shrink-0")}>
              Zobacz wszystkie
            </Link>
          </div>
          <TimeChart key={series.length} className="mt-2 min-h-52 flex-1" step={3} values={series} max={top} ticks={[top, (top * 3) / 4, top / 2, top / 4, 0].map((tick) => String(Math.round(tick)))} label="Odpowiedzi" />
        </section>
        ) : null}
        <div className={cn("min-w-0 gap-2", answered ? "flex flex-col" : cn("grid grid-cols-1", suggested.length ? "md:grid-cols-3" : "md:grid-cols-2"))}>
          {suggested.length ? (
            <TrayCard title="Polecane" href="/dashboard/training/recommended">
              <ul className="flex flex-col">
                {suggested.map((item) => (
                  <li key={item.id} className="border-b border-ash/70 last:border-b-0">
                    <NeedsConnection className="flex w-full rounded-lg">
                    <button type="button" aria-disabled={offline || undefined} aria-busy={busy(item.id) || undefined} onClick={offline ? undefined : () => void press(item.id, () => start(item.config, "recommended", item.reason))} className={cn(tallRow, "w-[calc(100%+1rem)] text-left", offline && OFFLINE_ROW)}>
                      {busy(item.id) ? <Spinner className="size-5 shrink-0 p-0.5 text-steel" /> : <SubjectMark subject={item.config.subject} size="xs" />}
                      <span className="min-w-0 flex-1 truncate text-[13px] text-charcoal">{item.topicId ? (TOPICS[item.topicId]?.name ?? item.title) : item.title}</span>
                      <Chip>
                        <span className="sr-only">Zadań: </span>
                        {item.config.count}
                      </Chip>
                    </button>
                    </NeedsConnection>
                  </li>
                ))}
              </ul>
            </TrayCard>
          ) : null}
          <TrayCard title="Korepetytor" href="/dashboard/tutor" linkLabel="Nowa rozmowa">
            <ul className="flex flex-col">
              {chats.map((chat) => (
                <li key={chat.id} className="border-b border-ash/70 last:border-b-0">
                  <Link href={`/dashboard/tutor/chat/${chat.id}`} className={tallRow}>
                    <AgentFace agent={state.agents.find((agent) => agent.id === chat.agentId) ?? null} size={20} still />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-charcoal">{chat.title}</span>
                      <span className="block truncate text-xs tabular-nums text-fog">{timeAgo(chat.updatedAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {!chats.length ? (
                <li>
                  <Link href="/dashboard/tutor" className={tallRow}>
                    <AgentFace size={20} still />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-charcoal">Zapytaj o cokolwiek</span>
                  </Link>
                </li>
              ) : null}
            </ul>
          </TrayCard>
          {answered ? null : paperCard}
        </div>
      </div>

      <div className={cn("mt-3 grid grid-cols-1 gap-3", onlySubjects ? null : latest.length && toReview.length ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
        <TrayCard title="Przedmioty" href="/dashboard/subjects">
          <ul className={cn("flex flex-1 flex-col", onlySubjects ? "sm:grid sm:grid-cols-3 sm:gap-x-8 sm:[&>li]:border-b-0" : null)}>{subjectRows}</ul>
        </TrayCard>
        {latest.length ? (
          <TrayCard title="Ostatnio" href="/dashboard/recent">
            <ul className="flex flex-col">
              {latest.map((practice) => (
                <li key={practice.id} className="border-b border-ash/70 last:border-b-0">
                  <Link href={`/dashboard/training/${practice.id}`} className={listRow}>
                    <SubjectMark subject={practice.subject} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-charcoal">{practiceName(practice)}</span>
                    <ScoreBadge percent={scoreAnswers(practice.questionIds, practice.answers).percent} />
                  </Link>
                </li>
              ))}
            </ul>
          </TrayCard>
        ) : null}
        {toReview.length ? (
          <TrayCard title="Do powtórki" href="/dashboard/training/review">
            <ul className="flex flex-col">
              {toReview.map((entry) => (
                <li key={entry.topicId} className="border-b border-ash/70 last:border-b-0">
                  <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(entry.topicId)}`} className={listRow}>
                    <SubjectMark subject={TOPICS[entry.topicId].subject} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-charcoal">{TOPICS[entry.topicId].name}</span>
                    {entry.lastAt ? <span className="shrink-0 text-[13px] tabular-nums text-fog">{timeAgo(entry.lastAt)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </TrayCard>
        ) : null}
      </div>

      {answered ? (
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <TrayCard title="Poprawność · 30 dni" href="/dashboard/progress">
          <p className="-mt-1 text-xl font-semibold tabular-nums text-charcoal">{Math.round((correct / answered) * 100)}%</p>
          <MiniTrend fill values={accuracy} color="#ea580c" className="mt-3" />
        </TrayCard>
        <TrayCard title="Czas nauki · 30 dni" href="/dashboard/progress/activity">
          <p className="-mt-1 text-xl font-semibold tabular-nums text-charcoal">{studyMinutes} min</p>
          <MiniTrend fill values={studied} color="#2563eb" className="mt-3" />
        </TrayCard>
        {paperCard}
      </div>
      ) : null}
    </PageContent>
  );
}
