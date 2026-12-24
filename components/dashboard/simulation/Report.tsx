"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { ckeRenderText } from "@/components/dashboard/practice/ckeText";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { CalendarDays, Check, ChevronDown, ChevronRight, ChevronUp, Clock, ListChecks, Minus, Route, Sparkles, Timer, X } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { sittingAttachment, useDiscuss } from "@/components/dashboard/ai/ask";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { AiTeaser, Badge, Chip } from "@/components/dashboard/kit";
import { SUBJECT_HUE, SUBJECT_TINT, WashPanel, useStartPractice, useStudy, washOf } from "@/components/dashboard/pieces";
import { AiExplanation, Explanation, QuestionBody, PromptText } from "@/components/dashboard/practice/Question";
import { Em, PANE, PaperName, PaperTiles, SIM_TINT, STATUS, ScoreBar, cleared, formatSpent, paperSections, spentMs } from "@/components/dashboard/simulation/shared";
import { Button, ButtonLink, Card, EmptyState, GhostCard, MiniEmpty, PageContent, Segmented, ToggleGroup } from "@/components/dashboard/ui";
import { Sheet } from "@/components/ui/Sheet";
import { PaperSheets, useZoom } from "@/components/dashboard/simulation/PaperView";
import { questionOf } from "@/lib/dashboard/bank";
import { unreachedPoints } from "@/lib/dashboard/bank/cke";
import { DataErrorLine, SectionSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { useSessionById, useSittingTasks } from "@/lib/dashboard/history";
import { useSolutions } from "@/lib/dashboard/solutions";
import { SolutionsLine } from "@/components/dashboard/practice/SolutionsLine";
import { TOPICS } from "@/lib/dashboard/curriculum";
import { formatDateTime, scoreAnswers, timeAnalysis } from "@/lib/dashboard/engine";
import { PAPER_BY_ID, paperName, passMark, type Paper } from "@/lib/dashboard/papers";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { openTaskChat, selfMarkSimulation, prioritize, useDashboardState } from "@/lib/dashboard/store";
import { simulationReview } from "@/lib/dashboard/tutor";
import type { Answer, SimulationAttempt } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { MathAnswer } from "@/components/dashboard/practice/MathField";
import { tasks } from "@/lib/dashboard/content";
import { SelfMark } from "@/components/dashboard/practice/Workings";

/*
 * The report (fullPlatform.md §54–55), laid out after dub's bounty page: the paper's card
 * in the right-hand column where dub keeps the bounty's, and on the left
 * the sections dub stacks under 18px headings —
 *
 *   Wynik       dub's progress card: the points, then the track with the
 *               pass mark on it and the margin over (or under) it.
 *   Działy      dub's analytics bar list: each section of the paper with
 *               its points, a bar of the subject's colour behind it, the
 *               weakest first, the points lost beside it.
 *   Przebieg    the time each task took, or the points secured minute by
 *               minute against the pass mark.
 *   Zadania     dub's table, every task in a row; a row opens the task in
 *               dub's submission sheet — the task, both answers, the
 *               solution and an explanation — with ↑ ↓ to the next.
 *
 * Under the paper's card, Korepetytor AI's next step: what it read in the
 * sitting, the topics it would put first, onto the roadmap or into a
 * practice. Straight after handing in, the marking plays first: each task
 * marked in turn while the score rolls up.
 */

/** A section's heading as dub's bounty page sets its own: 18px semibold, tracked in. */
function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="text-lg font-semibold leading-7 tracking-[-0.02em] text-charcoal">
      {children}
    </h2>
  );
}

/** How a task went: full marks, some, none, no answer, or an open answer still to be self-marked. */
type Mark = "right" | "part" | "wrong" | "empty" | "pending";

function markOf(answer: Answer | undefined, max: number): Mark {
  if (!answer) return "empty";
  // An open answer waiting for the student's self-mark is neither right nor wrong yet (B6).
  if (answer.pending) return "pending";
  if (answer.points >= max) return "right";
  return answer.points > 0 ? "part" : "wrong";
}

/** The mark as the step rail's disc: a tick on green, on amber for part marks, a cross on red, a dash for no answer. */
function MarkDot({ mark, className }: { mark: Mark; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full", mark === "right" ? "bg-vivid-green text-[#ffffff] [html[data-dashboard-theme=dark]_&]:text-[#0a0a0a]" : mark === "part" ? "bg-[#f59e0b] text-[#ffffff]" : mark === "wrong" ? "bg-alert-red text-[#ffffff]" : "bg-ash text-fog", className)}>
      {mark === "right" || mark === "part" ? <Check className="size-3" strokeWidth={3} /> : mark === "wrong" ? <X className="size-3" strokeWidth={3} /> : mark === "pending" ? <span className="size-1.5 rounded-full bg-fog" /> : <Minus className="size-3" strokeWidth={2.5} />}
    </span>
  );
}

const MARK_LABEL: Record<Mark, string> = { right: "Pełna liczba punktów", part: "Część punktów", wrong: "Błędna odpowiedź", empty: "Bez odpowiedzi", pending: "Do oceny" };

/**
 * The paper's result out of the paper's own max (B6, 2026-11-27): an open answer still to be self-marked adds nothing
 * to the points and stays in the max; `toMark` counts them, and until it is 0 no percentage or pass mark is judged.
 */
function paperScore(attempt: SimulationAttempt) {
  const score = scoreAnswers(attempt.questionIds, attempt.answers);
  const max = attempt.questionIds.reduce((sum, questionId) => sum + (questionOf(attempt, questionId)?.points ?? unreachedPoints(questionId) ?? 0), 0);
  const toMark = attempt.questionIds.filter((questionId) => attempt.answers[questionId]?.pending).length;
  return { ...score, max, percent: max ? Math.round((score.points / max) * 100) : 0, toMark };
}

/* ── The page ────────────────────────────────────────────────────────────── */

export function ReportView({ id, marking = false }: { id: string; marking?: boolean }) {
  const router = useDashboardRouter();
  const reduce = useReducedMotion();
  const { state } = useStudy();
  const { here: attempt, loading } = useSessionById(id, state.simulations);
  const sheet = useSittingTasks(attempt);
  const [phase, setPhase] = useState<"marking" | "report">(marking ? "marking" : "report");
  const reveal = useCallback(() => {
    setPhase("report");
    router.replace(`/dashboard/simulations/attempt/${id}/report`, { scroll: false });
  }, [id, router]);

  if (loading || sheet.status === "loading") return <SectionSkeleton shape="rows" />;
  if (!attempt) {
    return (
      <PageContent title="Wynik symulacji">
        <EmptyState title="Nie ma takiej symulacji" description="Wróć do listy symulacji." card={() => <GhostCard icon={Timer} />} actions={<ButtonLink href="/dashboard/simulations">Symulacje</ButtonLink>} />
      </PageContent>
    );
  }
  if (attempt.status === "in_progress") {
    return (
      <PageContent title="Wynik symulacji">
        <EmptyState title="Symulacja jeszcze trwa" description="Wynik będzie gotowy po oddaniu arkusza." card={() => <GhostCard icon={Clock} />} actions={<ButtonLink href={`/dashboard/simulations/attempt/${id}`}>Wróć do arkusza</ButtonLink>} />
      </PageContent>
    );
  }

  const paper = PAPER_BY_ID[attempt.paperId];
  const crumbs = (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link href="/dashboard/simulations" aria-label="Symulacje" title="Symulacje" className="grid size-8 shrink-0 place-items-center rounded-lg bg-paper-mist text-charcoal outline-none transition-[transform,background-color] duration-150 hover:bg-ash focus-visible:ring-2 focus-visible:ring-black/50 active:scale-95">
        <Timer className="size-4" strokeWidth={1.75} aria-hidden />
      </Link>
      <ChevronRight className="size-3 shrink-0 text-fog" strokeWidth={2.5} aria-hidden />
      <span className="truncate">{phase === "marking" && !reduce ? "Sprawdzanie arkusza" : paperName(paper)}</span>
    </span>
  );

  if (sheet.status === "failed") {
    return (
      <PageContent title={crumbs} wide>
        <DataErrorLine onRetry={sheet.retry} />
      </PageContent>
    );
  }
  if (phase === "marking" && !reduce) {
    return (
      <PageContent title={crumbs} wide>
        <Marking attempt={attempt} paper={paper} onDone={reveal} />
      </PageContent>
    );
  }
  return <Report attempt={attempt} paper={paper} crumbs={crumbs} />;
}

/**
 * The marking, straight after the hand-in: every task marked in turn — the
 * disc filling, the points beside it — while the score rolls up and the
 * line under it fills, then the report. "Pomiń" goes straight to it.
 */
function Marking({ attempt, paper, onDone }: { attempt: SimulationAttempt; paper: Paper; onDone: () => void }) {
  const rows = useMemo(
    () =>
      attempt.questionIds.map((questionId, index) => {
        const question = questionOf(attempt, questionId);
        const answer = attempt.answers[questionId];
        const max = question?.points ?? 0;
        // A CKE open answer waiting for marking isn't wrong: a neutral dot, "do oceny", and out of the total (as in the score).
        const pending = !!answer?.pending;
        return { questionId, index, topic: question?.topicName ?? "", max, earned: pending ? 0 : (answer?.points ?? 0), mark: markOf(answer, max), pending };
      }),
    [attempt],
  );
  const [step, setStep] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const finish = useRef(onDone);
  useEffect(() => {
    finish.current = onDone;
  });
  useEffect(() => {
    if (step >= rows.length) {
      const timer = window.setTimeout(() => finish.current(), 900);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setStep((value) => value + 1), step === 0 ? 450 : 130);
    return () => window.clearTimeout(timer);
  }, [step, rows.length]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-row="${step - 1}"]`)?.scrollIntoView({ block: "nearest" });
  }, [step]);

  const points = rows.slice(0, step).reduce((sum, row) => sum + row.earned, 0);
  // Always the paper's own max: a task still to be marked is out of the points, never out of the max (B6).
  const max = rows.reduce((sum, row) => sum + row.max, 0);

  return (
    <section aria-label="Sprawdzanie arkusza" className="mx-auto max-w-2xl">
      <Card className="overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-charcoal">Sprawdzanie arkusza</h2>
            <p className="mt-0.5 truncate text-sm text-steel">
              {paperName(paper)} · zadanie {Math.min(step + 1, rows.length)} z {rows.length}
            </p>
          </div>
          <p aria-live="polite" className="flex shrink-0 items-baseline gap-1.5">
            <span className="text-[32px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-charcoal">{points}</span>
            <span className="text-sm text-fog">z {max} pkt</span>
          </p>
        </div>
        <span aria-hidden className="mx-5 block h-1 overflow-hidden rounded-full bg-ash">
          <span className="block h-full rounded-full bg-charcoal transition-[width] duration-150 ease-out" style={{ width: `${(step / rows.length) * 100}%` }} />
        </span>
        <ol ref={list} className="scrollbar-hide mt-4 max-h-[min(440px,55dvh)] overflow-y-auto border-t border-ash">
          {rows.map((row) => {
            const shown = row.index < step;
            return (
              <li key={row.questionId} data-row={row.index} className={cn("flex h-11 items-center gap-3 border-b border-ash/70 px-5 text-sm transition-opacity duration-200 last:border-b-0", shown ? "opacity-100" : "opacity-40")}>
                {shown ? <MarkDot mark={row.mark} /> : <span aria-hidden className="size-5 shrink-0 rounded-full border border-ash" />}
                <span className="w-20 shrink-0 font-medium text-charcoal">Zadanie {row.index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-steel">{row.topic}</span>
                <span className="shrink-0 tabular-nums text-charcoal">{shown ? (row.pending ? "do oceny" : `${row.earned} z ${row.max}`) : `– z ${row.max}`}</span>
              </li>
            );
          })}
        </ol>
        <div className="flex justify-end border-t border-ash bg-canvas-muted px-5 py-3">
          <Button variant="secondary" size="sm" onClick={onDone}>
            Pomiń
          </Button>
        </div>
      </Card>
    </section>
  );
}

/**
 * The report itself: the result as the section's heading card, then two
 * columns from lg — where the points went and how the time ran on the
 * left, Korepetytor AI's next step on the right, as dub's bounty page sets
 * its progress beside the bounty's card — and the tasks the full width
 * under them. One column below lg, in the same order.
 */
function Report({ attempt, paper, crumbs }: { attempt: SimulationAttempt; paper: Paper; crumbs: React.ReactNode }) {
  const score = paperScore(attempt);
  const time = timeAnalysis(attempt);
  const solutions = useSolutions(attempt);
  const discuss = useDiscuss();

  return (
    <PageContent
      title={crumbs}
      wide
      controls={
        <>
          <button type="button" onClick={() => discuss(`Omów moją symulację: ${paperName(paper)}`, [sittingAttachment(attempt)])} className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-ash bg-white px-3 text-sm text-charcoal outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50">
            <AgentFace size={18} still />
            <span className="hidden sm:inline">Omów z Korepetytorem AI</span>
            <span className="sm:hidden">Omów</span>
          </button>
          <span className="hidden sm:contents">
            <ButtonLink href="/dashboard/simulations" variant="secondary" icon={Timer}>
              Nowa symulacja
            </ButtonLink>
          </span>
        </>
      }
    >
      <ResultHero attempt={attempt} paper={paper} score={score} spent={time.total || spentMs(attempt)} />
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-8">
          <SectionsCard attempt={attempt} paper={paper} />
        </div>
        <NextStep attempt={attempt} paper={paper} />
      </div>
      <div className="mt-8">
        <FlowCard attempt={attempt} paper={paper} time={time} max={score.max} />
      </div>

      <SolutionsLine solutions={solutions} className="mt-8" />
      <Tasks attempt={attempt} />
      <MarkedPaper attempt={attempt} paper={paper} />
    </PageContent>
  );
}

/**
 * The handed-in paper as it was written, marked: first the Examax
 * Zaświadczenie, then the same sheets as the sitting with the examiner's
 * boxes filled, a tick or a cross in the margin and — on a task that lost
 * points — the Korepetytor's note (folded shut on a plan without the
 * mistake analysis). All of it on the sitting's frosted canvas, in the
 * subject's colour.
 */
function MarkedPaper({ attempt, paper }: { attempt: SimulationAttempt; paper: Paper }) {
  const state = useDashboardState();
  const frame = useRef<HTMLDivElement>(null);
  const { zoom } = useZoom(frame, "report");
  const hue = SUBJECT_HUE[paper.subject];
  const student = `${state.profile.firstName} ${state.profile.lastName}`.trim() || "Uczeń";
  return (
    <section aria-labelledby="marked" className="mt-10">
      <Heading id="marked">Sprawdzony arkusz</Heading>
      <div ref={frame} className="relative isolate mt-4 overflow-hidden rounded-xl bg-[#f5f5f5] px-6 py-8 [html[data-dashboard-theme=dark]_&]:bg-[#161616]">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <PageGrid />
          <PageGlow tint={hue} />
          <div className="absolute inset-0 opacity-[0.16] [html[data-dashboard-theme=dark]_&]:opacity-[0.08]" style={{ backgroundImage: `radial-gradient(70% 30% at 50% 0%, ${hue}, transparent), radial-gradient(50% 20% at 100% 40%, ${hue}99, transparent), radial-gradient(50% 20% at 0% 75%, ${hue}80, transparent)` }} />
        </div>
        <div className="overflow-x-auto">
          <PaperSheets attempt={attempt} paper={paper} zoom={zoom} marking notes={PLAN_LIMITS[state.plan].deepAnalytics ? "open" : "locked"} student={student} />
        </div>
      </div>
    </section>
  );
}

/** One of the pane's facts: its icon and name on the left, the figure on the right. */
function Fact({ icon: Icon, label, children }: { icon: IconComponent; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-steel">
        <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
        {label}
      </dt>
      <dd className="truncate text-right tabular-nums text-charcoal">{children}</dd>
    </div>
  );
}

/**
 * The result as the section's heading card — the library's, in lavender:
 * the points at display size, as the marking left them, the verdict against the pass mark beside them, and dub's progress
 * row under them, filling to the result with the mark across it and the
 * margin in words. On the frost, the paper's pane: its tiles and state, its
 * name and level, when it was handed in, the time it took and the answers
 * given.
 */
function ResultHero({ attempt, paper, score, spent }: { attempt: SimulationAttempt; paper: Paper; score: ReturnType<typeof paperScore>; spent: number }) {
  const mark = passMark(paper);
  const passed = cleared(paper, score.percent);
  const marking = score.toMark > 0;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <section aria-labelledby="result" className="@container relative overflow-hidden rounded-cards border border-ash bg-white">
      <WashPanel colors={washOf(SIM_TINT)} />
      <div className="relative flex flex-col gap-8 px-6 py-8 sm:px-8 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:py-7">
        <div className="min-w-0 @3xl:max-w-[30rem] @3xl:flex-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h2 id="result" aria-label={`Wynik: ${score.points} z ${score.max} pkt`} className="flex items-baseline gap-2 font-satoshi font-medium leading-none text-charcoal">
              {/* The real score, always: a static number (a roll-up from 0 could stall on 0 when the page is hidden or busy, A9 2026-11-20). */}
              <span aria-hidden className="text-display tabular-nums tracking-[-0.02em]">
                {score.points}
              </span>
              <span aria-hidden className="text-xl text-fog">
                / {score.max} pkt
              </span>
            </h2>
            {mark !== null && !marking ? (
              passed ? (
                <Badge tone="green" icon={Check}>
                  Próg zaliczony
                </Badge>
              ) : (
                <Badge tone="amber">Poniżej progu</Badge>
              )
            ) : null}
          </div>
          <ScoreBar large className="mt-6" percent={shown ? score.percent : 0} tone={marking || passed ? "done" : "short"} mark={mark}>
            {marking ? (
              `${tasks(score.toMark)} do oceny`
            ) : (
              <>
                <Em>{score.percent}%</Em>
                {mark === null ? (
              " · ten egzamin nie ma progu, liczy się wynik procentowy"
            ) : passed ? (
              <>
                {" "}· próg {mark}%
              </>
            ) : (
              <>
                {" "}· do progu {mark}% brakuje <Em>{mark - score.percent}</Em> pkt proc.
              </>
            )}
              </>
            )}
          </ScoreBar>
        </div>

        <div className={cn("w-full shrink-0 @3xl:w-[22rem]", PANE)}>
          <div className="flex items-center justify-between gap-3">
            <PaperTiles paper={paper} size="sm" />
            <Badge tone={STATUS[attempt.status].tone}>{STATUS[attempt.status].label}</Badge>
          </div>
          <PaperName paper={paper} className="mt-4" />
          <dl className="mt-4 flex flex-col gap-2 border-t border-[rgb(0_0_0/0.06)] pt-4 text-sm [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)]">
            <Fact icon={CalendarDays} label="Oddano">
              {formatDateTime(attempt.finishedAt ?? attempt.startedAt)}
            </Fact>
            <Fact icon={Clock} label="Czas">
              {attempt.status === "ended" ? `przerwane po ${formatSpent(spent)}` : `${formatSpent(spent)} z ${paper.minutes} min`}
            </Fact>
            <Fact icon={ListChecks} label="Odpowiedzi">
              {score.answered} z {attempt.questionIds.length}
            </Fact>
          </dl>
        </div>
      </div>
    </section>
  );
}

/**
 * Działy, as dub's analytics bar lists: each section of the paper with a
 * bar of the subject's colour behind its name, as long as its share of the
 * points; the weakest first, the points lost in orange beside the score.
 */
function SectionsCard({ attempt, paper }: { attempt: SimulationAttempt; paper: Paper }) {
  const reduce = useReducedMotion();
  const sections = useMemo(() => paperSections(attempt), [attempt]);

  return (
    <section aria-labelledby="sections">
      <div className="flex items-center justify-between gap-3">
        <Heading id="sections">Działy</Heading>
        <span className="text-xs font-medium text-fog">Punkty</span>
      </div>
      <ul className="mt-3 flex flex-col gap-1 rounded-xl border border-ash bg-white p-2">
        {sections.map((section, index) => {
          // Points still to be self-marked aren't lost (B6).
          const lost = section.max - section.earned - section.open;
          return (
            <li key={section.name} className="relative flex h-9 items-center gap-3 overflow-hidden rounded-md px-3 text-sm">
              {section.percent ? <motion.span aria-hidden className={cn("absolute inset-y-0 left-0 rounded-md", SUBJECT_TINT[paper.subject])} initial={reduce ? false : { width: 0 }} animate={{ width: `${section.percent}%` }} transition={{ duration: 0.6, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }} /> : null}
              {section.icon ? <section.icon className="relative size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden /> : null}
              <span className="relative min-w-0 flex-1 truncate text-charcoal">{section.name}</span>
              {lost ? <span className="relative shrink-0 text-xs font-medium tabular-nums text-[#c2410c] [html[data-dashboard-theme=dark]_&]:text-[#fb923c]">−{lost} pkt</span> : null}
              <span className="relative w-12 shrink-0 text-right tabular-nums text-charcoal">
                {section.earned}/{section.max}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Przebieg: the time per task, or the points secured minute by minute — one card, switched in its heading. */
function FlowCard({ attempt, paper, time, max }: { attempt: SimulationAttempt; paper: Paper; time: ReturnType<typeof timeAnalysis>; max: number }) {
  const [view, setView] = useState<"time" | "points">("time");
  return (
    <section aria-labelledby="flow">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id="flow">Przebieg</Heading>
        <ToggleGroup
          label="Wykres"
          value={view}
          onChange={setView}
          options={[
            { value: "time", label: "Czas na zadanie" },
            { value: "points", label: "Punkty w czasie" },
          ]}
        />
      </div>
      <div className="mt-3 rounded-xl border border-ash bg-white p-5">{view === "time" ? <TimeBars attempt={attempt} time={time} paper={paper} /> : <PointsChart attempt={attempt} paper={paper} max={max} mark={passMark(paper)} />}</div>
    </section>
  );
}

/* ── Charts ──────────────────────────────────────────────────────────────── */

/** The points secured minute by minute (each answer's last change), against the pass mark. */
function PointsChart({ attempt, paper, max, mark }: { attempt: SimulationAttempt; paper: Paper; max: number; mark: number | null }) {
  const start = new Date(attempt.startedAt).getTime();
  const answers = attempt.questionIds
    .map((questionId) => attempt.answers[questionId])
    .filter((answer) => !!answer)
    .sort((a, b) => a.at.localeCompare(b.at));
  if (!answers.length) return <MiniEmpty icon={ListChecks}>W tym podejściu nie ma odpowiedzi.</MiniEmpty>;
  const end = Math.max(1, Math.round(spentMs(attempt) / 60_000), ...answers.map((answer) => Math.ceil((new Date(answer.at).getTime() - start) / 60_000)));
  const xMax = Math.min(paper.minutes, end);
  const totals = answers.map((_, index) => answers.slice(0, index + 1).reduce((sum, answer) => sum + answer.points, 0));
  const points = [
    { x: 0, y: 0, tip: "Start", value: "0 pkt" },
    ...answers.map((answer, index) => {
      const minute = Math.min(xMax, Math.max(0, Math.round((new Date(answer.at).getTime() - start) / 60_000)));
      return { x: minute, y: totals[index], tip: `${minute}. minuta`, value: `${totals[index]} pkt` };
    }),
  ];
  // Points secured stay secured: the line runs on, flat, to the hand-in.
  if (points[points.length - 1].x < xMax) points.push({ x: xMax, y: totals[totals.length - 1], tip: `${xMax}. minuta · oddanie`, value: `${totals[totals.length - 1]} pkt` });
  const top = Math.max(4, Math.ceil(max / 4) * 4);
  const quarter = Math.round(xMax / 4);
  return (
    <LineChart
      key="points"
      label="Punkty"
      color="#2563eb"
      xMax={xMax}
      yMax={top}
      yTicks={[top, (top * 3) / 4, top / 2, top / 4, 0]}
      threshold={mark ? { y: (max * mark) / 100, label: `Próg ${mark}%` } : null}
      points={points}
      xTicks={[...new Set(xMax >= 8 ? [0, quarter, quarter * 2, quarter * 3, xMax] : [0, xMax])].map((minute) => ({ x: minute, label: minute ? `${minute} min` : "0" }))}
    />
  );
}

const VW = 1000;
const VH = 260;

/**
 * A line over dub's dashed grid with the area under it, an amber dashed
 * pass mark, and a crosshair with its card on hover. The current point
 * wears a ring.
 */
export function LineChart({ points, xMax, yMax, yTicks, xTicks, color, label, threshold }: { points: Array<{ x: number; y: number; tip: string; value: string; current?: boolean }>; xMax: number; yMax: number; yTicks: number[]; xTicks: Array<{ x: number; label: string }>; color: string; label: string; threshold?: { y: number; label: string } | null }) {
  const plot = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const px = (x: number) => (xMax ? (x / xMax) * VW : 0);
  const py = (y: number) => VH - (Math.min(y, yMax) / yMax) * VH;
  const line = points.map((point, index) => `${index ? "L" : "M"}${px(point.x).toFixed(1)} ${py(point.y).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const hovered = hover === null ? null : points[hover];
  const current = points.find((point) => point.current);
  const fill = `sim-${label.replace(/\W/g, "")}`;

  const onMove = (event: React.PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box) return;
    const at = ((event.clientX - box.left) / box.width) * VW;
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(px(point.x) - at) < Math.abs(px(points[nearest].x) - at)) nearest = index;
    });
    setHover(nearest);
  };

  return (
    <figure className="flex gap-3">
      <figcaption className="sr-only">
        {label}: {points.map((point) => `${point.tip} ${point.value}`).join(", ")}
      </figcaption>
      <div aria-hidden className="flex flex-col justify-between pb-6 text-right text-xs tabular-nums text-fog">
        {yTicks.map((tick) => (
          <span key={tick} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
            {Math.round(tick)}
          </span>
        ))}
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div ref={plot} className="relative h-56 touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity="0.16" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {yTicks.map((tick) => (
              <line key={tick} x1="0" x2={VW} y1={py(tick)} y2={py(tick)} stroke="var(--color-ash)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            ))}
            {threshold ? <line x1="0" x2={VW} y1={py(threshold.y)} y2={py(threshold.y)} stroke="#f59e0b" strokeWidth="1.25" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" /> : null}
            <path d={`${line} L${px(last.x)} ${VH} L${px(points[0].x)} ${VH} Z`} fill={`url(#${fill})`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {hovered ? <line x1={px(hovered.x)} x2={px(hovered.x)} y1="0" y2={VH} stroke="var(--color-charcoal)" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {threshold ? (
            <span aria-hidden className="absolute right-0 -translate-y-full pb-1 text-[11px] font-medium text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" style={{ top: `${(py(threshold.y) / VH) * 100}%` }}>
              {threshold.label}
            </span>
          ) : null}
          {(current ? [current] : [last]).map((point) => (
            <span key="mark" aria-hidden className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${(px(point.x) / VW) * 100}%`, top: `${(py(point.y) / VH) * 100}%`, backgroundColor: color }} />
          ))}
          {hovered ? (
            <>
              <span aria-hidden className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${(px(hovered.x) / VW) * 100}%`, top: `${(py(hovered.y) / VH) * 100}%`, backgroundColor: color }} />
              <div aria-hidden className="pointer-events-none absolute top-4 z-10 w-44 rounded-lg border border-ash bg-white text-sm shadow-[0_8px_24px_-6px_rgb(0_0_0/0.14)]" style={px(hovered.x) / VW > 0.65 ? { right: `calc(${100 - (px(hovered.x) / VW) * 100}% + 12px)` } : { left: `calc(${(px(hovered.x) / VW) * 100}% + 12px)` }}>
                <p className="truncate border-b border-ash px-3 py-2 font-medium text-charcoal">{hovered.tip}</p>
                <p className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="flex items-center gap-2 text-steel">
                    <span className="size-2 rounded-[3px]" style={{ backgroundColor: color }} />
                    {label}
                  </span>
                  <span className="font-medium tabular-nums text-charcoal">{hovered.value}</span>
                </p>
              </div>
            </>
          ) : null}
        </div>
        <div aria-hidden className="relative mt-2 h-4 text-xs text-fog">
          {xTicks.map((tick, index) => (
            <span key={`${tick.x}-${index}`} className={cn("absolute whitespace-nowrap", index === 0 ? "left-0" : index === xTicks.length - 1 ? "right-0 font-medium text-charcoal" : "-translate-x-1/2")} style={index === 0 || index === xTicks.length - 1 ? undefined : { left: `${(px(tick.x) / VW) * 100}%` }}>
              {tick.label}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

/**
 * Czas: each task's minutes as a violet bar — the slow ones deeper, the
 * paper's average pace as a dashed line — then the slowest, the fastest
 * and the average in one line under it (§54).
 */
function TimeBars({ attempt, time, paper }: { attempt: SimulationAttempt; time: ReturnType<typeof timeAnalysis>; paper: Paper }) {
  const [hover, setHover] = useState<number | null>(null);
  const minutes = time.entries.map((entry) => entry.ms / 60_000);
  const top = Math.max(2, Math.ceil(Math.max(...minutes) / 2) * 2);
  const mean = time.mean / 60_000;
  const slow = new Set(time.slow.map((entry) => entry.index));
  const many = attempt.questionIds.length > 24;
  const list = (entries: typeof time.slow) => entries.map((entry) => `zad. ${entry.index + 1} (${formatSpent(entry.ms)})`).join(", ");

  return (
    <figure>
      <figcaption className="sr-only">Czas na każde zadanie, w minutach.</figcaption>
      <div className="flex gap-3">
        <div aria-hidden className="flex h-56 flex-col justify-between text-right text-xs tabular-nums text-fog">
          {[top, top / 2, 0].map((tick) => (
            <span key={tick} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
              {tick}
            </span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="relative flex h-56 items-end gap-[3px]" onPointerLeave={() => setHover(null)}>
            {[0, 0.5, 1].map((line) => (
              <span key={line} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ash" style={{ bottom: `${line * 100}%` }} />
            ))}
            {mean ? <span aria-hidden className="pointer-events-none absolute inset-x-0 z-[1] border-t border-dashed border-lavender/60" style={{ bottom: `${(mean / top) * 100}%` }} /> : null}
            {minutes.map((value, index) => (
              <span key={attempt.questionIds[index]} className="relative flex h-full min-w-0 flex-1 items-end" onPointerEnter={() => setHover(index)}>
                <span className={cn("w-full rounded-t-[3px] transition-[height,background-color] duration-500 ease-out", hover === index ? "bg-[#7c3aed]" : slow.has(index) ? "bg-[#8b5cf6]" : "bg-[#c4b5fd] [html[data-dashboard-theme=dark]_&]:bg-[#a78bfa]/60")} style={{ height: `${Math.max(1.5, (value / top) * 100)}%` }} />
                {hover === index ? (
                  <span aria-hidden className={cn("pointer-events-none absolute top-2 z-10 w-36 rounded-lg border border-ash bg-white text-sm shadow-[0_8px_24px_-6px_rgb(0_0_0/0.14)]", index / minutes.length > 0.6 ? "right-[calc(100%+8px)]" : "left-[calc(100%+8px)]")}>
                    <span className="block border-b border-ash px-3 py-2 font-medium text-charcoal">Zadanie {index + 1}</span>
                    <span className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="flex items-center gap-2 text-steel">
                        <span className="size-2 rounded-[3px] bg-[#a78bfa]" />
                        Czas
                      </span>
                      <span className="font-medium tabular-nums text-charcoal">{formatSpent(value * 60_000)}</span>
                    </span>
                  </span>
                ) : null}
              </span>
            ))}
          </div>
          <div aria-hidden className="mt-2 flex gap-[3px] text-[10px] tabular-nums text-fog">
            {minutes.map((_, index) => (
              <span key={index} className="min-w-0 flex-1 text-center">
                {!many || index % 2 === 0 ? index + 1 : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-ash pt-4 text-[13px] text-steel">
        <span>
          Najwolniej: <span className="text-charcoal">{time.slow.length ? list(time.slow) : "—"}</span>
        </span>
        <span>
          Najszybciej: <span className="text-charcoal">{time.fast.length ? list(time.fast) : "—"}</span>
        </span>
        <span>
          Średnio <span className="text-charcoal">{formatSpent(time.mean)}</span> na zadanie · {formatSpent(time.total)} z {paper.minutes} min
        </span>
      </p>
    </figure>
  );
}

/* ── Next step ───────────────────────────────────────────────────────────── */

/**
 * Korepetytor AI's next step (§55), under the paper's card: what it read in
 * the sitting, the topics it would put first — each can be left out — and
 * the two ways to act on it: onto the roadmap, or a practice now.
 */
function NextStep({ attempt, paper }: { attempt: SimulationAttempt; paper: Paper }) {
  const { notify } = useDashboard();
  // The Korepetytor's read of the paper is Pro/Max; on Free it shows under the one AI gate, and the topics to practise stay open.
  const free = useDashboardState().plan === "free";
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const review = useMemo(() => simulationReview(attempt), [attempt]);
  const topics = review.topicIds.filter((topicId) => TOPICS[topicId]?.subject === paper.subject).slice(0, 3);
  const [picked, setPicked] = useState<string[]>(topics);
  const [added, setAdded] = useState(false);

  return (
    <section aria-labelledby="next" className="rounded-xl border border-ash bg-white">
      <div className="flex items-center gap-2.5 border-b border-ash px-5 py-4">
        <AgentFace size={22} still />
        <h2 id="next" className="text-sm font-semibold text-charcoal">
          Następny krok
        </h2>
        <span className="ml-auto text-xs text-fog">Korepetytor AI</span>
      </div>
      <div className="px-5 py-4">
        {free ? (
          <AiTeaser className="-mx-1 rounded-lg">
            <p className="px-1 text-pretty text-sm leading-6 text-slate">{review.text}</p>
          </AiTeaser>
        ) : (
          <p className="text-pretty text-sm leading-6 text-slate">{review.text}</p>
        )}
        {topics.length ? (
          <ul className="mt-4 flex flex-col gap-1.5">
            {topics.map((topicId) => {
              const on = picked.includes(topicId);
              return (
                <li key={topicId}>
                  <label className={cn("flex h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm transition-colors", on ? "border-ash bg-white hover:bg-canvas-muted" : "border-dashed border-ash")}>
                    <input type="checkbox" checked={on} disabled={added} onChange={() => setPicked((current) => (on ? current.filter((id) => id !== topicId) : [...current, topicId]))} className="peer sr-only" />
                    {/* The round step check (R4.3): a 16px circle on a 1.5px smoke edge; ticked, soft blue with an electric-blue check (token twins in dark). */}
                    <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-black/50", on ? "border-transparent bg-soft-blue" : "border-smoke bg-white")}>
                      {on ? <Check className="size-2.5 text-electric-blue" strokeWidth={3} /> : null}
                    </span>
                    <span className={cn("min-w-0 flex-1 truncate", on ? "text-charcoal" : "text-fog")}>{TOPICS[topicId]?.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      {topics.length ? (
        <div className="flex flex-wrap gap-2 border-t border-ash bg-canvas-muted px-5 py-3">
          {added ? (
            <Button variant="secondary" size="sm" disabled icon={Check}>
              Dodano do roadmapy
            </Button>
          ) : (
            <Button
              size="sm"
              icon={Route}
              disabled={!picked.length}
              onClick={() => {
                prioritize(picked);
                setAdded(true);
                notify(picked.length === 1 ? "Temat jest teraz na początku roadmapy." : `${picked.length} tematy są teraz na początku roadmapy.`);
              }}
            >
              Dodaj do roadmapy
            </Button>
          )}
          <NeedsConnection>
            <Button
              variant="secondary"
              size="sm"
              busy={busy("go")}
              disabled={!picked.length || offline}
              onClick={() => void press("go", () => start({ title: "Powtórka po symulacji", subject: paper.subject, topicIds: picked, difficulty: "mixed", mode: "learning", count: 12 }, "simulation", `Po symulacji: ${paperName(paper)}`))}
            >
              Ćwicz teraz
            </Button>
          </NeedsConnection>
        </div>
      ) : null}
    </section>
  );
}

/* ── Tasks ───────────────────────────────────────────────────────────────── */

const ROW = "grid-cols-[64px_minmax(0,1fr)_64px_20px] md:grid-cols-[64px_minmax(0,1fr)_minmax(0,200px)_96px_64px_20px]";

/** What the student answered, as a table cell says it: the letter, the value, or a dash. */
function given(attempt: SimulationAttempt, questionId: string, answer?: Answer) {
  if (!answer?.value) return "—";
  const question = questionOf(attempt, questionId);
  if (question?.kind === "choice") return answer.value;
  // Maths set as maths; the cell's own truncation cuts it, never the TeX.
  if (answer.value.includes("$")) return <MathAnswer value={answer.value} />;
  return answer.value.length > 14 ? `${answer.value.slice(0, 13)}…` : answer.value;
}

/**
 * Zadania, as dub's table: the number with its mark, the task, its topic,
 * the answer given and the points; filtered to the wrong or the empty ones.
 * A row opens the task in the sheet.
 */
function Tasks({ attempt }: { attempt: SimulationAttempt }) {
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const [last, setLast] = useState(0);
  const shown = attempt.questionIds.filter((questionId) => {
    const answer = attempt.answers[questionId];
    return filter === "wrong" ? answer && !answer.pending && answer.points < (questionOf(attempt, questionId)?.points ?? 0) : filter === "empty" ? !answer : true;
  });
  const show = (index: number) => {
    setLast(index);
    setOpen(index);
  };

  return (
    <section aria-labelledby="tasks" className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id="tasks">Zadania</Heading>
        <Segmented
          label="Zadania"
          defaultValue="all"
          onChange={setFilter}
          options={[
            { value: "all", label: "Wszystkie" },
            { value: "wrong", label: "Do poprawy" },
            { value: "empty", label: "Bez odpowiedzi" },
          ]}
        />
      </div>
      <Card className="mt-3 overflow-hidden">
        <div className={cn("grid items-center border-b border-ash text-sm font-medium text-charcoal", ROW)}>
          <span className="px-4 py-3">Nr</span>
          <span className="px-4 py-3">Zadanie</span>
          <span className="hidden px-4 py-3 md:block">Temat</span>
          <span className="hidden px-4 py-3 md:block">Odpowiedź</span>
          <span className="px-4 py-3 text-right">Pkt</span>
          <span />
        </div>
        {shown.length ? (
          <ul>
            {shown.map((questionId) => {
              const index = attempt.questionIds.indexOf(questionId);
              const question = questionOf(attempt, questionId);
              const answer = attempt.answers[questionId];
              const mark = markOf(answer, question?.points ?? 0);
              return (
                <li key={questionId} className="border-b border-ash/70 last:border-b-0">
                  <button type="button" onClick={() => show(index)} className={cn("grid w-full items-center text-left text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted", ROW)}>
                    <span className="flex items-center gap-2.5 px-4 py-3">
                      <MarkDot mark={mark} />
                      <span className="tabular-nums text-steel">{index + 1}.</span>
                      <span className="sr-only">{MARK_LABEL[mark]}</span>
                    </span>
                    {/* The clip sits on an inner box with no padding, so KaTeX's raised and lowered parts can't paint into the cell's gutter past the ellipsis. */}
                    <span className="min-w-0 px-4 py-3 text-charcoal">
                      <span className="block truncate">
                        <PromptText question={question} />
                      </span>
                    </span>
                    <span className="hidden truncate px-4 py-3 text-steel md:block">{question?.topicName}</span>
                    <span className="hidden truncate px-4 py-3 tabular-nums text-charcoal md:block">{given(attempt, questionId, answer)}</span>
                    <span className="px-4 py-3 text-right tabular-nums text-charcoal">
                      {answer?.pending ? "–" : (answer?.points ?? 0)}/{question?.points ?? 0}
                    </span>
                    <ChevronRight className="size-4 text-silver" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-sm text-fog">{filter === "wrong" ? "Każda odpowiedź dostała pełną liczbę punktów." : "Każde zadanie ma odpowiedź."}</p>
        )}
      </Card>
      <TaskSheet attempt={attempt} index={open ?? last} open={open !== null} onClose={() => setOpen(null)} onGo={show} />
    </section>
  );
}

/**
 * One task in dub's submission sheet: how it went, its topic and points,
 * the task as printed, both answers side by side, the solution, and an
 * explanation from Korepetytor AI on request (the exam is over, so the
 * tutor is back). ↑ and ↓ — in the bar or on the keyboard — move between
 * the tasks.
 */
function TaskSheet({ attempt, index, open, onClose, onGo }: { attempt: SimulationAttempt; index: number; open: boolean; onClose: () => void; onGo: (index: number) => void }) {
  const router = useDashboardRouter();
  const style = useDashboardState().settings.explanationStyle;
  const [explained, setExplained] = useState<Record<string, boolean>>({});
  const total = attempt.questionIds.length;
  const questionId = attempt.questionIds[index];
  const question = questionOf(attempt, questionId);
  const answer = attempt.answers[questionId];

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowDown" && index < total - 1) onGo(index + 1);
      else if (event.key === "ArrowUp" && index > 0) onGo(index - 1);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, index, total, onGo]);

  if (!question) return null;
  const mark = markOf(answer, question.points);
  const yours = question.kind === "choice" && answer ? `${answer.value}. ${question.choices?.["ABCD".indexOf(answer.value)] ?? ""}` : answer?.value;
  const step = "grid size-8 place-items-center rounded-lg border border-ash text-steel outline-none transition-colors hover:bg-canvas-muted hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:pointer-events-none disabled:opacity-40";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Zadanie ${index + 1}.`}
      bar
      actions={
        <span className="mr-1 flex gap-1">
          <button type="button" aria-label="Poprzednie zadanie" disabled={index === 0} onClick={() => onGo(index - 1)} className={step}>
            <ChevronUp className="size-4" strokeWidth={2} aria-hidden />
          </button>
          <button type="button" aria-label="Następne zadanie" disabled={index === total - 1} onClick={() => onGo(index + 1)} className={step}>
            <ChevronDown className="size-4" strokeWidth={2} aria-hidden />
          </button>
        </span>
      }
    >
      <div key={questionId} className="flex flex-col gap-5 p-5 motion-safe:animate-rise [--offset:4px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-sm font-medium text-charcoal">
            <MarkDot mark={mark} />
            {MARK_LABEL[mark]}
          </span>
          <span className="flex-1" />
          <Chip>{question.topicName}</Chip>
          <Chip>
            {answer?.pending ? "–" : (answer?.points ?? 0)} z {question.points} pkt
          </Chip>
        </div>
        <QuestionBody question={question} renderText={ckeRenderText(question)} />
        <dl>
          <div className={cn("rounded-lg border px-3 py-2.5", mark === "empty" || mark === "pending" ? "border-ash" : mark === "right" ? "border-[#bbf7d0] bg-soft-mint/40 [html[data-dashboard-theme=dark]_&]:border-[#22c55e]/30" : "border-[#fecaca] bg-[#fee2e2]/40 [html[data-dashboard-theme=dark]_&]:border-[#ef4444]/30 [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/10")}>
            <dt className="text-xs text-fog">Twoja odpowiedź</dt>
            <dd className="mt-0.5 text-sm font-medium text-charcoal">{yours ? <MathAnswer value={yours} /> : "Bez odpowiedzi"}</dd>
          </div>
        </dl>
        {/* A CKE open answer counts once the student marks it against CKE's criteria; the paper's total follows. */}
        {question.cke && question.kind === "open" && answer && (answer.pending || answer.self) ? (
          <SelfMark question={question} answer={answer} onMark={(points, parts) => selfMarkSimulation(attempt.id, questionId, points, parts)} renderText={ckeRenderText(question)} />
        ) : null}
        {/* The same one-answer sheet as a practice's (E7): its answer, one explanation, CKE's material folded. Marked by hand: the criteria are in SelfMark above. */}
        <Explanation question={question} result={answer ?? { value: "", correct: false, points: 0, hints: 0, ai: false, at: attempt.startedAt }} renderText={ckeRenderText(question)} head={false} criteria={!(question.cke && question.kind === "open" && answer && (answer.pending || answer.self))} />
        {explained[questionId] ? (
          <AiExplanation question={question} style={style} onAsk={() => router.push(`/dashboard/tutor/chat/${openTaskChat(attempt.id, questionId, [question.topicName, question.concept].filter(Boolean).join(": "))}`)} />
        ) : (
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            icon={Sparkles}
            onClick={() => {
              setExplained((current) => ({ ...current, [questionId]: true }));
            }}
          >
            Wyjaśnij z Korepetytorem AI
          </Button>
        )}
      </div>
    </Sheet>
  );
}
