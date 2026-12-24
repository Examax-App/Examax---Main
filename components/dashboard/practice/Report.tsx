"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { unreachedPoints } from "@/lib/dashboard/bank/cke";
import { PromptText, QuestionBody } from "@/components/dashboard/practice/Question";
import { SelfMark } from "@/components/dashboard/practice/Workings";
import { ckeRenderText } from "@/components/dashboard/practice/ckeText";
import { MathAnswer } from "@/components/dashboard/practice/MathField";
import { selfMarkPractice } from "@/lib/dashboard/store";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import { ArrowRight, Check, ChevronRight, Clock, Gauge, Lightbulb, Minus, Play, RotateCcw, Route, Sparkles, Target, X } from "lucide-react";
import { practiceAttachment, useDiscuss } from "@/components/dashboard/ai/ask";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { SUBJECT_HUE, SUBJECT_TINT, SubjectMark, WashPanel, useStartPractice, useStudy, washOf } from "@/components/dashboard/pieces";
import { MiniTrend } from "@/components/dashboard/charts";
import { AiTeaser, Badge, StatusBadge } from "@/components/dashboard/kit";
import { PANE, ScoreBar } from "@/components/dashboard/simulation/shared";
import { Button, MiniEmpty, InfoTip, Spinner } from "@/components/dashboard/ui";
import { getQuestion, questionOf } from "@/lib/dashboard/bank";
import { SUBJECT_DATA, TOPICS } from "@/lib/dashboard/curriculum";
import { useSolutions } from "@/lib/dashboard/solutions";
import { SolutionsLine } from "@/components/dashboard/practice/SolutionsLine";
import { MODE_LABEL, STATUS_LABEL, answerLog, formatClock, pickTopics, readiness, recommendations, scoreAnswers, topicStatsMap } from "@/lib/dashboard/engine";
import { plural } from "@/lib/dashboard/content";
import type { Answer, Practice, SubjectId } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/*
 * A finished training as a report (fullPlatform.md §26–27), on the
 * simulation report's frame — dub's bounty detail — so the two read as one
 * family, in Trening's green:
 *
 *   Result       the heading card on Trening's frost: the right answers at
 *                display size, dub's progress row for the points, and on
 *                the glass the session's facts (mode, time, hints, AI).
 *   Korepetytor  the session read back by the tutor, written out as it
 *                arrives, with what to do about it right there: repeat the
 *                misses, move the weak topics up the roadmap, talk it over.
 *   Tematy       dub's analytics bar list, a row per topic, its status as
 *                it moved.
 *   Zadania      dub's table: each task with its mark, time and hints; a row
 *                opens the answers.
 *   Beside       the roadmap's changes, the exam readiness before and after
 *                (Postępy), and what comes next — this session's misses
 *                first, then the roadmap's own picks in the same subject.
 *
 * Everything connects (§3 Rule 1): every figure links to where it lives.
 */

/** Trening's accent (PRODUCT.md): green — the area's colour, not a verdict. */
const TRAINING_TINT = "#16a34a";

/** A section's heading as dub's bounty page sets its own: 18px semibold, tracked in. */
function Heading({ id, children, action }: { id: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-semibold leading-7 tracking-[-0.02em] text-charcoal">
        {children}
      </h2>
      {action}
    </div>
  );
}

/** A quiet link across from a heading or under a card: the place a figure lives. */
function Place({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-1 rounded-md text-xs font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
      {children}
      <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden />
    </Link>
  );
}

/** How a task went: full marks, some, none, or no answer. */
type Mark = "right" | "part" | "wrong" | "empty" | "pending";

function markOf(answer: Answer | undefined, max: number): Mark {
  if (!answer) return "empty";
  if (answer.pending) return "pending";
  if (answer.points >= max) return "right";
  return answer.points > 0 ? "part" : "wrong";
}

/** The mark as a quiet glyph: a small green tick when right, an amber one for part marks, a grey cross or dash otherwise — the table reads, it doesn't shout. */
function MarkDot({ mark }: { mark: Mark }) {
  return mark === "right" || mark === "part" ? (
    <Check aria-hidden className={cn("size-4 shrink-0", mark === "right" ? "text-vivid-green [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-[#d97706] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]")} strokeWidth={2.5} />
  ) : mark === "wrong" ? (
    <X aria-hidden className="size-4 shrink-0 text-silver" strokeWidth={2.5} />
  ) : (
    <Minus aria-hidden className="size-4 shrink-0 text-silver" strokeWidth={2.5} />
  );
}

const MARK_LABEL: Record<Mark, string> = { right: "Dobrze", part: "Częściowo", wrong: "Źle", empty: "Bez odpowiedzi", pending: "Czeka na ocenę" };

/** "Ćwicz więcej z tego tematu": five fresh questions on one topic, in the session's mode. */
function usePracticeTopic(practice: Practice) {
  const start = useStartPractice();
  return (topicId: string, name: string) => start({ title: name, subject: practice.subject, topicIds: [topicId], difficulty: practice.difficulty, mode: practice.mode, count: 5 }, "recommended", `Więcej z tematu po treningu „${practice.title}”.`);
}

/** A change's sign as the report colours it: green up, red down, grey when nothing moved. */
function Delta({ value, unit = "%" }: { value: number; unit?: string }) {
  return (
    <span className={cn("shrink-0 text-xs font-medium tabular-nums", value > 0 ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : value < 0 ? "text-alert-red [html[data-dashboard-theme=dark]_&]:text-[#f87171]" : "text-fog")}>
      {value > 0 ? "+" : value < 0 ? "−" : "±"}
      {Math.abs(value)}
      {unit}
    </span>
  );
}

/** The report at the end of a practice — and, `embedded` in Historia's page frame, the same report for a practice revisited. */
export function TrainingReport({ practice, embedded = false }: { practice: Practice; embedded?: boolean }) {
  const solutions = useSolutions(practice);
  const { state, profile, stats } = useStudy();
  const score = scoreAnswers(practice.questionIds, practice.answers);
  // "X z N": only the graded tasks; an open answer waiting for its self-mark isn't one yet (5b).
  const total = practice.questionIds.filter((id) => !practice.answers[id]?.pending).length;
  // Nothing graded yet, only answers waiting for their self-mark: the hero says so instead of "0 / 0".
  const waiting = practice.questionIds.length - total;
  const onlyWaiting = total === 0 && waiting > 0;
  // Real wrong answers only, never an unanswered task (5b): the rerun is a review of verified mistakes.
  const missed = practice.questionIds.filter((id) => { const answer = practice.answers[id]; return !!answer && !answer.pending && !answer.correct; });
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Exam readiness (§46) with and without this session, to show what it moved.
  const ready = useMemo(() => {
    const without = answerLog(state, profile.id, { without: practice.id });
    return { before: readiness(profile, state, topicStatsMap(state, profile, without)), after: readiness(profile, state, stats) };
  }, [state, profile, stats, practice.id]);

  const hinted = practice.questionIds.filter((id) => (practice.answers[id]?.hints ?? 0) > 0).length;
  const asked = practice.questionIds.filter((id) => practice.answers[id]?.ai).length;

  return (
    <div className={cn("flex w-full flex-col gap-6", embedded ? "pb-12" : "mx-auto max-w-[1080px] px-4 pb-20 pt-8 sm:px-6 sm:pt-10")}>
      {/* The result */}
      <section aria-labelledby="result" className="@container relative overflow-hidden rounded-cards border border-ash bg-white motion-safe:animate-rise [--offset:10px]">
        {/* Trening's green only for a result worth it; below that, the subject's own colour — a frost, never a verdict. */}
        <WashPanel colors={washOf(score.percent >= 60 ? TRAINING_TINT : SUBJECT_HUE[practice.subject])} />
        <div className="relative flex flex-col gap-8 px-6 py-8 sm:px-8 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:py-7">
          <div className="min-w-0 @3xl:max-w-[30rem] @3xl:flex-1">
            <p className="truncate text-sm font-medium text-steel">{practice.title}</p>
            {/* The mark: right answers, then the share of points beside them at the same size, and its one word. */}
            {onlyWaiting ? (
              <h2 id="result" className="mt-3 font-satoshi text-display font-medium leading-none tracking-[-0.02em] text-charcoal">
                Do oceny: {waiting}
              </h2>
            ) : (
            <h2 id="result" aria-label={`${score.correct} z ${total} dobrze, ${score.percent}% punktów`} className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-3 font-satoshi font-medium leading-none text-charcoal">
              <NumberFlow value={shown ? score.correct : 0} className="text-display tracking-[-0.02em] [--number-flow-char-height:0.9em]" aria-hidden />
              <span aria-hidden className="text-xl text-fog">
                / {total} dobrze
              </span>
              <span aria-hidden className="flex items-baseline gap-3 @sm:ml-3 @sm:border-l @sm:border-ash @sm:pl-5">
                <span className="flex items-baseline">
                  <NumberFlow value={shown ? score.percent : 0} className="text-display tracking-[-0.02em] [--number-flow-char-height:0.9em]" />
                  <span className="text-display tracking-[-0.02em]">%</span>
                </span>
              </span>
            </h2>
            )}
            {/* The numbers above say it; no verdict chip and no points line under the bar (C3, 2026-11-20). */}
            <ScoreBar large className="mt-6" percent={shown ? score.percent : 0} tone={score.percent >= 50 ? "done" : "short"} />
          </div>
          <dl className={cn("flex w-full shrink-0 flex-col gap-2 text-sm @3xl:w-[22rem]", PANE)}>
            <Fact icon={Target} label="Tryb">
              {MODE_LABEL[practice.mode]}
            </Fact>
            <Fact icon={Clock} label="Czas">
              {formatClock(practice.elapsedMs)}
            </Fact>
            <Fact icon={Lightbulb} label="Podpowiedzi">
              {hinted ? `w ${hinted} z ${total}` : "bez podpowiedzi"}
            </Fact>
            {asked ? (
              <Fact icon={Sparkles} label="Korepetytor AI">
                {plural(asked, "wyjaśnienie", "wyjaśnienia", "wyjaśnień")}
              </Fact>
            ) : null}
          </dl>
        </div>
      </section>

      {/* One hierarchy: the result, what it means and what to do (full width), then topics beside readiness, the roadmap's changes under the topics, the tasks last. */}
      <TutorRead practice={practice} score={score} missed={missed} />

      {/* On Free, Gotowość is one quiet row: under the topics rather than beside them, with a blank block below it. */}
      <div className={cn("grid grid-cols-1 gap-6", state.plan !== "free" && "lg:grid-cols-2 lg:items-start")}>
        <div className="flex min-w-0 flex-col gap-6">
          <Topics practice={practice} score={score} />
          {practice.changes?.length ? <RoadmapChanges practice={practice} /> : null}
        </div>
        <Readiness practice={practice} before={ready.before} after={ready.after} />
      </div>

      <SolutionsLine solutions={solutions} />
      <Tasks practice={practice} />
    </div>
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

/** Starts a review of the session's misses, as the report's next step and its first recommendation. */
function useRepeatMisses(practice: Practice, missed: string[]) {
  const start = useStartPractice();
  return () => {
    const topicIds = [...new Set(missed.map((id) => getQuestion(id)?.topicId).filter((id): id is string => !!id))];
    return start({ title: `Powtórka: ${practice.title}`, subject: practice.subject, topicIds, difficulty: practice.difficulty, mode: "review", count: missed.length }, "review", `Błędne zadania z treningu „${practice.title}”.`, missed);
  };
}

/** One of dub's finalReview rows: the icon on its grey tile, one line, and what to do about it on the right. */
function ReadRow({ icon: Icon, tone = "text-charcoal", children, actions }: { icon: IconComponent; tone?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-black/5 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]">
          <Icon className={cn("size-4", tone)} strokeWidth={2.25} aria-hidden />
        </span>
        <p className="min-w-0 text-sm text-charcoal">{children}</p>
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 max-sm:[&>*]:flex-1 sm:w-auto sm:shrink-0">{actions}</div> : null}
    </div>
  );
}

/**
 * Podsumowanie — the tutor's read of the session as data, not a paragraph:
 * dub's finalReview rows under the tutor's face — what went well, where the
 * points went, and the next step with its buttons on the same row (the
 * page's one black button among them). Talking it over is the quiet link.
 */
function TutorRead({ practice, score, missed }: { practice: Practice; score: ReturnType<typeof scoreAnswers>; missed: string[] }) {
  const { state, profile, stats, log } = useStudy();
  const free = state.plan === "free";
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const offline = useOffline();
  const repeat = useRepeatMisses(practice, missed);
  const practiceTopic = usePracticeTopic(practice);
  // Both rows count in points, as the hero and the Zadania table do: the best earned the most, the worst lost the most (ties: more tasks missed, then the topic further from ready).
  const byPoints = useMemo(() => {
    const topics = new Map<string, { topicId: string; name: string; earned: number; max: number; missed: number }>();
    for (const questionId of practice.questionIds) {
      const question = questionOf(practice, questionId);
      if (!question) continue;
      const answer = practice.answers[questionId];
      // An answer waiting for CKE's marking isn't scored either way.
      if (answer?.pending) continue;
      const entry = topics.get(question.topicId) ?? { topicId: question.topicId, name: question.topicName, earned: 0, max: 0, missed: 0 };
      entry.earned += answer?.points ?? 0;
      entry.max += question.points;
      if (!answer?.correct) entry.missed++;
      topics.set(question.topicId, entry);
    }
    return [...topics.values()];
  }, [practice]);
  // "Dobrze" takes at least half of the topic's points; with no such topic the row is left out.
  const best = [...byPoints].filter((topic) => topic.earned > 0 && topic.earned * 2 >= topic.max).sort((a, b) => b.earned - a.earned || b.earned / b.max - a.earned / a.max)[0];
  const worst = [...byPoints].filter((topic) => topic.max > topic.earned).sort((a, b) => b.max - b.earned - (a.max - a.earned) || b.missed - a.missed || (stats[a.topicId]?.progress ?? 0) - (stats[b.topicId]?.progress ?? 0))[0];
  // The two rows never name the same thing: where the best topic also lost the most, the miss is told by a concept of its own, or not at all.
  const same = !!best && !!worst && (worst.topicId === best.topicId || worst.name === best.name);
  const lost = same ? score.mistakes.find((entry) => entry.topicId === worst.topicId && entry.concept !== best.name) : undefined;
  // What went right and where the points went: the Korepetytor's read — the part gated on Free.
  const analysis = (
    <>
      {best ? (
        <ReadRow icon={Check} tone="text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]">
          Dobrze: <span className="font-medium">{best.name}</span> <span className="tabular-nums text-steel">({best.earned}/{best.max} pkt)</span>
        </ReadRow>
      ) : null}
      {lost ? (
        <ReadRow icon={X} tone="text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]">
          Najwięcej punktów uciekło: <span className="font-medium">{lost.concept}</span> <span className="tabular-nums text-steel">({lost.wrong} z {lost.total})</span>
        </ReadRow>
      ) : worst && !same ? (
        <ReadRow icon={X} tone="text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]">
          Najwięcej punktów uciekło: <span className="font-medium">{worst.name}</span> <span className="tabular-nums text-steel">({worst.earned}/{worst.max} pkt)</span>
        </ReadRow>
      ) : null}
    </>
  );
  const next = useMemo(() => recommendations(state, profile, stats, log).find((item) => item.source !== "diagnostic" && item.config.subject === practice.subject), [state, profile, stats, log, practice.subject]);
  const discuss = useDiscuss();

  return (
    <section aria-labelledby="read" className="rounded-xl border border-ash bg-white p-5">
      <Heading
        id="read"
        action={
          <button type="button" onClick={() => discuss(`Omów mój trening „${practice.title}”`, [practiceAttachment(practice)])} className="group inline-flex items-center gap-1 rounded-md text-xs font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            Omów z Korepetytorem
            <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden />
          </button>
        }
      >
        <span className="flex items-center gap-2.5">
          <AgentFace size={24} still />
          Podsumowanie
        </span>
      </Heading>
      <div className="mt-4 flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">
        {/* The Korepetytor's read is Pro/Max: on Free the same rows show blurred under the one AI gate — the next step below stays, learning is never locked. */}
        {free ? (
          <AiTeaser>
            <div className="flex flex-col divide-y divide-ash">{analysis}</div>
          </AiTeaser>
        ) : (
          analysis
        )}
        {missed.length ? (
          <ReadRow
            icon={ArrowRight}
            actions={
              <>
                <NeedsConnection>
                  <Button variant={worst ? "secondary" : "primary"} size="sm" icon={RotateCcw} busy={busy("repeat")} onClick={() => void press("repeat", repeat)} disabled={offline}>
                    Powtórz błędne · {missed.length}
                  </Button>
                </NeedsConnection>
                {worst ? (
                  <NeedsConnection>
                    <Button size="sm" icon={Play} busy={busy("topic")} onClick={() => void press("topic", () => practiceTopic(worst.topicId, worst.name))} disabled={offline}>
                      Ćwicz: {worst.name} · 5
                    </Button>
                  </NeedsConnection>
                ) : null}
              </>
            }
          >
            {worst ? (
              <>
                Następny krok: więcej zadań z tematu <span className="font-medium">{worst.name}</span>
              </>
            ) : (
              `Następny krok: powtórka ${plural(missed.length, "błędnego", "błędnych", "błędnych")}`
            )}
          </ReadRow>
        ) : next ? (
          <ReadRow
            icon={ArrowRight}
            actions={
              <NeedsConnection>
                <Button size="sm" icon={Play} busy={busy("next")} onClick={() => void press("next", () => start(next.config, "recommended", next.reason))} disabled={offline}>
                  Zacznij
                </Button>
              </NeedsConnection>
            }
          >
            Następny krok: {next.title.charAt(0).toLowerCase()}
            {next.title.slice(1)}
          </ReadRow>
        ) : (
          <ReadRow icon={ArrowRight}>Następny krok: nowy dział z roadmapy</ReadRow>
        )}
      </div>
    </section>
  );
}

/**
 * Tematy, as dub's analytics bar lists: a row per topic with a bar of the
 * subject's colour as long as its share of right answers, the topic's
 * status as it now stands, the score across from it; a row opens the topic.
 */
function Topics({ practice, score }: { practice: Practice; score: ReturnType<typeof scoreAnswers> }) {
  const offline = useOffline();
  const reduce = useReducedMotion();
  const practiceTopic = usePracticeTopic(practice);
  const { press, busy } = useStartPress();
  const status = new Map((practice.changes ?? []).map((change) => [change.topicId, change.to]));
  return (
    <section aria-labelledby="topics">
      <Heading id="topics" action={<span className="text-xs font-medium text-fog">Dobre odpowiedzi</span>}>
        Tematy
      </Heading>
      <ul className="mt-3 flex flex-col gap-1 rounded-xl border border-ash bg-white p-2">
        {score.byTopic.map((topic, index) => {
          const now = status.get(topic.topicId);
          return (
            <li key={topic.topicId} className="group/topic flex items-center gap-1">
              <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(topic.topicId)}`} className="group relative flex h-9 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-black/50">
                {topic.percent ? <motion.span aria-hidden className={cn("absolute inset-y-0 left-0 rounded-md", SUBJECT_TINT[practice.subject])} initial={reduce ? false : { width: 0 }} animate={{ width: `${topic.percent}%` }} transition={{ duration: 0.6, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }} /> : null}
                <span aria-hidden className="absolute inset-0 rounded-md transition-colors group-hover:bg-[rgb(0_0_0/0.025)] [html[data-dashboard-theme=dark]_&]:group-hover:bg-[rgb(255_255_255/0.04)]" />
                <span className="relative min-w-0 flex-1 truncate text-charcoal">{topic.name}</span>
                {now ? <StatusBadge status={now} className="relative hidden sm:inline-flex" /> : null}
                <span className="relative w-10 shrink-0 text-right tabular-nums text-charcoal">
                  {topic.correct}/{topic.total}
                </span>
              </Link>
              {/* "Ćwicz więcej z tego tematu": shown on the row's hover where there is a pointer, always on touch. */}
              <button type="button" aria-disabled={offline || undefined} title={offline ? "Wymaga połączenia" : undefined} aria-busy={busy(topic.topicId) || undefined} onClick={offline ? undefined : () => void press(topic.topicId, () => practiceTopic(topic.topicId, topic.name))} aria-label={`Ćwicz: ${topic.name}, 5 zadań`} className={cn("relative h-9 shrink-0 rounded-md px-2.5 text-xs font-medium text-steel outline-none transition-[opacity,color,background-color] hover:bg-canvas-muted hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50 pointer-fine:opacity-0 pointer-fine:group-hover/topic:opacity-100", busy(topic.topicId) && "opacity-100!", offline && "cursor-not-allowed text-silver hover:bg-transparent hover:text-silver")}>
                <span className={busy(topic.topicId) ? "opacity-0" : undefined}>Ćwicz</span>
                {busy(topic.topicId) ? <Spinner className="absolute inset-0 m-auto size-3.5" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Readiness on each of the last 30 days, from the answers given by then — the card's sparkline (also Start's Gotowość). */
export function useReadinessTrend(days = 30) {
  const { state, profile } = useStudy();
  return useMemo(() => {
    const now = new Date();
    const log = answerLog(state, profile.id);
    return Array.from({ length: days }, (_, index) => {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index), 23, 59, 59).toISOString();
      return readiness(profile, state, topicStatsMap(state, profile, log.filter((record) => record.at <= end))).score;
    });
  }, [state, profile, days]);
}

/** Each subject's line colour, at the chart's strength (PRODUCT.md: Matematyka blue, Polski green, Angielski lavender). */
export const SUBJECT_INK: Record<SubjectId, string> = { math: "#2563eb", polish: "#16a34a", english: "#7c3aed" };

/**
 * Gotowość as dub's KPI stat card (activity.png): the label with its scope,
 * the value large with a change chip only when it moved, 30 days of it as
 * the straight sparkline on the right; then a row per subject — its chip, a
 * thin bar in its colour, the figure.
 */
function Readiness({ practice, before, after }: { practice: Practice; before: ReturnType<typeof readiness>; after: ReturnType<typeof readiness> }) {
  const { state } = useStudy();
  const trend = useReadinessTrend();
  const delta = after.score - before.score;
  // "Wskaźnik gotowości" is Pro (lib/pricing.ts). On Free the page's one upsell is the Korepetytor's summary above, so here only a quiet line with the plan.
  if (state.plan === "free")
    return (
      <section aria-labelledby="ready">
        <Heading id="ready"><span className="flex items-center gap-1.5">Gotowość<InfoTip>Szacunek na podstawie Twoich postępów, nie prognoza wyniku.</InfoTip></span></Heading>
        <Link href="/dashboard/settings/upgrade" className="mt-3 flex items-center gap-3 rounded-xl border border-ash bg-white px-5 py-4 text-sm text-steel outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50">
          <Gauge className="size-4 shrink-0 text-charcoal" strokeWidth={1.75} aria-hidden />
          <span className="min-w-0 flex-1">Wskaźnik gotowości ogółem i w każdym przedmiocie</span>
          <Badge tone="violet">Pro</Badge>
        </Link>
      </section>
    );
  return (
    <section aria-labelledby="ready">
      <Heading id="ready" action={<Place href="/dashboard/progress">Postępy</Place>}>
        <span className="flex items-center gap-1.5">Gotowość<InfoTip>Szacunek na podstawie Twoich postępów, nie prognoza wyniku.</InfoTip></span>
      </Heading>
      <div className="mt-3 rounded-xl border border-ash bg-white p-5">
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="text-sm text-steel">Wszystkie przedmioty</p>
          <p className="mt-1 flex items-center gap-2">
            <span className="text-3xl font-semibold tabular-nums tracking-[-0.02em] text-charcoal">{after.score}%</span>
            {delta ? (
              <Badge tone={delta > 0 ? "green" : "amber"} className="tabular-nums">
                {delta > 0 ? "+" : "−"}
                {Math.abs(delta)} pkt
              </Badge>
            ) : null}
          </p>
        </div>
        <MiniTrend values={trend} color="#2563eb" className="mb-1 h-12 max-w-44 flex-1" />
      </div>
      <ul className="mt-5 flex flex-col gap-3 border-t border-ash pt-4">
        {after.bySubject.map((entry) => {
          const subject = SUBJECT_DATA[entry.subject];
          return (
            <li key={entry.subject} className={cn("flex items-center gap-3 text-sm", entry.subject !== practice.subject && "text-steel")}>
              <SubjectMark subject={entry.subject} size="xs" />
              <span className="w-32 shrink-0 truncate text-charcoal">{subject.name}</span>
              <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-mist">
                {entry.score ? <span className="block h-full rounded-full" style={{ width: `${entry.score}%`, backgroundColor: SUBJECT_INK[entry.subject] }} /> : null}
              </span>
              <span className="w-10 shrink-0 text-right tabular-nums text-charcoal">{entry.score}%</span>
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}

/** Zmiany w roadmapie (§40): each topic whose standing moved — its new status in words, the progress change in its one colour. */
function RoadmapChanges({ practice }: { practice: Practice }) {
  const changes = practice.changes ?? [];
  return (
    <section aria-labelledby="roadmap" className="rounded-xl border border-ash bg-white p-5">
      <Heading id="roadmap" action={<Place href="/dashboard/roadmap">Roadmapa</Place>}>
        Roadmapa
      </Heading>
      {changes.length ? (
        <ul className="mt-2 flex flex-col">
          {changes.map((change) => (
            <li key={change.topicId} className="flex items-center gap-3 border-b border-ash/70 py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-charcoal">{TOPICS[change.topicId]?.name}</span>
                <span className="block truncate text-xs text-fog">{change.from === change.to ? STATUS_LABEL[change.to] : `${STATUS_LABEL[change.from]} → ${STATUS_LABEL[change.to]}`}</span>
              </span>
              {/* Progress (coverage and accuracy, §36) is not what the status is judged on (the last ten answers), so the figure says which it is. */}
              <span className="flex shrink-0 items-baseline gap-1 text-xs text-fog">
                postęp
                <Delta value={change.progressTo - change.progressFrom} unit=" pkt" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3">
          <MiniEmpty icon={Route}>Statusy tematów bez zmian.</MiniEmpty>
        </div>
      )}
    </section>
  );
}


// The points column fits "do oceny" on one line.
const ROW = "grid-cols-[56px_minmax(0,1fr)_96px] md:grid-cols-[56px_minmax(0,1fr)_minmax(0,180px)_72px_56px_96px]";

/** Zadania, as dub's table: the number with its mark, the task, its topic, the time, the hints and the points; a row opens the answers. */
function Tasks({ practice }: { practice: Practice }) {
  // A CKE open answer is marked here against CKE's criteria (the simulations' SelfMark), in any mode: one row open at a time.
  const [marking, setMarking] = useState<string | null>(null);
  const picks = useMemo(() => pickTopics(practice), [practice]);
  return (
    <section aria-labelledby="tasks">
      <Heading id="tasks" action={<Place href={`/dashboard/training/${practice.id}`}>Wszystkie odpowiedzi</Place>}>
        Zadania
      </Heading>
      <div className="mt-3 overflow-hidden rounded-xl border border-ash bg-white">
        <div className={cn("grid items-center border-b border-ash text-sm font-medium text-charcoal", ROW)}>
          <span className="px-4 py-3">Nr</span>
          <span className="px-4 py-3">Zadanie</span>
          <span className="hidden px-4 py-3 md:block">Temat</span>
          <span className="hidden px-4 py-3 text-right md:block">Czas</span>
          <span className="hidden px-4 py-3 text-center md:block" title="Podpowiedzi">
            <Lightbulb className="inline size-3.5 text-steel" strokeWidth={2} aria-label="Podpowiedzi" />
          </span>
          <span className="px-4 py-3 text-right">Pkt</span>
        </div>
        <ul>
          {practice.questionIds.map((questionId, index) => {
            const question = questionOf(practice, questionId);
            const answer = practice.answers[questionId];
            const mark = markOf(answer, question?.points ?? 0);
            const markable = !!question?.cke && question.kind === "open" && !!answer && (answer.pending || !!answer.self);
            const row = cn("group grid w-full items-center text-left text-sm outline-none transition-colors hover:bg-canvas-muted focus-visible:bg-canvas-muted", ROW);
            const cells = (
              <>
                  <span className="flex items-center gap-2.5 px-4 py-3">
                    <MarkDot mark={mark} />
                    <span className="tabular-nums text-steel">{index + 1}.</span>
                    <span className="sr-only">{MARK_LABEL[mark]}</span>
                  </span>
                  {/* A task the student never reached (brief L): its number only, never its content. */}
                  <span className={cn("truncate px-4 py-3", question ? "text-charcoal" : "text-steel")}>{question ? <PromptText question={question} /> : "bez odpowiedzi"}</span>
                  <span className="hidden truncate px-4 py-3 text-steel md:block">{(picks[questionId] && TOPICS[picks[questionId]]?.name) ?? question?.topicName}</span>
                  <span className="hidden px-4 py-3 text-right tabular-nums text-steel md:block">{answer?.ms ? formatClock(answer.ms) : "—"}</span>
                  <span className="hidden px-4 py-3 text-center tabular-nums text-steel md:block">{answer?.hints || "—"}</span>
                  <span className="flex items-center justify-end gap-1 px-4 py-3 tabular-nums text-charcoal">
                    {question ? answer?.pending ? <span className="whitespace-nowrap text-steel">do oceny</span> : <>{answer?.points ?? 0}/{question.points}</> : unreachedPoints(questionId) !== null ? `0/${unreachedPoints(questionId)}` : "—"}
                    <ChevronRight className={cn("size-3.5 text-silver transition-transform", markable ? (marking === questionId ? "rotate-90" : "") : "group-hover:translate-x-0.5")} aria-hidden />
                  </span>
              </>
            );
            return (
              <li key={questionId} className="border-b border-ash/70 last:border-b-0">
                {markable ? (
                  <button type="button" aria-expanded={marking === questionId} onClick={() => setMarking((open) => (open === questionId ? null : questionId))} className={row}>
                    {cells}
                  </button>
                ) : (
                  <Link href={`/dashboard/training/${practice.id}`} className={row}>
                    {cells}
                  </Link>
                )}
                {markable && marking === questionId && question && answer ? (
                  <div className="flex flex-col gap-4 border-t border-ash/70 bg-canvas-muted/60 px-4 py-4">
                    <QuestionBody question={question} renderText={ckeRenderText(question)} />
                    <div className="rounded-lg border border-ash px-3 py-2.5">
                      <p className="text-xs text-fog">Twoja odpowiedź</p>
                      <div className="mt-0.5 text-sm font-medium text-charcoal">{answer.value ? <MathAnswer value={answer.value} /> : "Bez odpowiedzi"}</div>
                    </div>
                    <SelfMark question={question} answer={answer} onMark={(points, parts) => selfMarkPractice(practice.id, questionId, points, parts)} renderText={ckeRenderText(question)} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
