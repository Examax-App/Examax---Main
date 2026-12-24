"use client";

import { useStartPress } from "@/components/dashboard/useStarting";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { ckeRenderText } from "@/components/dashboard/practice/ckeText";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronDown, ChevronRight, Clock, Lightbulb, Play, Repeat, RotateCcw, Sparkles, Target, X } from "lucide-react";
import { AiExplanation, Explanation, QuestionBody, PromptText } from "@/components/dashboard/practice/Question";
import { MistakeAnalysis, NextSteps, RoadmapUpdates, TopicPerformance, TrainingResultHero } from "@/components/dashboard/practice/Results";
import { TrainingReport } from "@/components/dashboard/practice/Report";
import { practiceName, useRestartPractice, useStartPractice } from "@/components/dashboard/pieces";
import { Button, ButtonLink, Card, EmptyState, GhostCard, PageContent } from "@/components/dashboard/ui";
import { questionOf } from "@/lib/dashboard/bank";
import { SectionSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { useSessionById } from "@/lib/dashboard/history";
import { useSolutions } from "@/lib/dashboard/solutions";
import { SolutionsLine } from "@/components/dashboard/practice/SolutionsLine";
import { SUBJECT_DATA } from "@/lib/dashboard/curriculum";
import { DIFFICULTY_LABEL, MODE_LABEL, formatDateTime, formatMinutes } from "@/lib/dashboard/engine";
import { markExplained, openTaskChat, useDashboardState } from "@/lib/dashboard/store";
import type { Answer, Practice } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";
import { MathAnswer } from "@/components/dashboard/practice/MathField";

/*
 * One practice from the history (fullPlatform.md §27): when, what and how it
 * went — the results of §26 — and then every question again with the
 * answer given, the right one, the worked solution and the AI's version, so
 * a finished session can be revisited, not just scored.
 */

export function PracticeDetailView({ id }: { id: string }) {
  const router = useDashboardRouter();
  const state = useDashboardState();
  const start = useStartPractice();
  const offline = useOffline();
  const restart = useRestartPractice();
  const { press, busy } = useStartPress();
  const { here: practice, loading } = useSessionById(id, state.practices);
  // A finished one asks for them in its report below.
  const solutions = useSolutions(practice?.status === "completed" ? undefined : practice);

  if (loading) return <SectionSkeleton shape="rows" />;
  if (!practice) {
    return (
      <PageContent title="Trening">
        <EmptyState title="Nie ma takiego treningu" description="Mógł zostać usunięty z historii." card={() => <GhostCard icon={Sparkles} />} actions={<ButtonLink href="/dashboard/training/history">Historia treningów</ButtonLink>} />
      </PageContent>
    );
  }

  const done = practice.status === "completed";
  const wrong = practice.questionIds.filter((qid) => practice.answers[qid] && !practice.answers[qid].correct);

  return (
    <PageContent
      title={
        <span className="flex min-w-0 items-center gap-1.5">
          <Link href="/dashboard/training/history" className="shrink-0 text-fog transition-colors hover:text-charcoal">
            Historia
          </Link>
          <ChevronRight className="size-4 shrink-0 text-silver" aria-hidden />
          <span className="truncate">{practiceName(practice)}</span>
        </span>
      }
      controls={
        <>
          {/* A finished practice shows its report, whose summary already has "Powtórz błędne"; the header keeps it only mid-practice. */}
          {!done && wrong.length ? (
            <NeedsConnection>
              <Button variant="secondary" icon={Repeat} busy={busy("mistakes")} disabled={offline} onClick={() => void press("mistakes", () => start({ title: `Powtórka: ${practice.title}`, subject: practice.subject, topicIds: practice.topicIds, difficulty: practice.difficulty, mode: "review", count: wrong.length }, "review", "Błędne odpowiedzi z poprzedniego treningu.", wrong))}>
                Powtórz błędy
              </Button>
            </NeedsConnection>
          ) : null}
          <NeedsConnection needed={done}>
            <Button variant={done ? "secondary" : "primary"} icon={done ? RotateCcw : Play} busy={busy("restart")} disabled={done && offline} onClick={() => (done ? void press("restart", () => restart(practice)) : router.push(`/dashboard/training/session/${practice.id}`))}>
              {done ? "Rozwiąż od nowa" : "Kontynuuj"}
            </Button>
          </NeedsConnection>
        </>
      }
    >
      {/* A finished practice reads exactly as it did at its end: the same report. */}
      {done ? (
        <TrainingReport practice={practice} embedded />
      ) : (
      <div className="flex flex-col gap-4">
        <SolutionsLine solutions={solutions} />
        <TrainingResultHero
          title={done ? SUBJECT_DATA[practice.subject].name : "W toku"}
          questionIds={practice.questionIds}
          answers={practice.answers}
          facts={[
            [SUBJECT_DATA[practice.subject].icon, "Przedmiot", SUBJECT_DATA[practice.subject].name],
            [Target, "Tryb", `${MODE_LABEL[practice.mode]} · ${DIFFICULTY_LABEL[practice.difficulty].toLowerCase()}`],
            [Clock, "Czas", practice.elapsedMs ? formatMinutes(practice.elapsedMs / 60_000) : "—"],
            [CalendarDays, done ? "Ukończono" : "Rozpoczęto", formatDateTime(practice.completedAt ?? practice.createdAt)],
          ]}
        />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <TopicPerformance questionIds={practice.questionIds} answers={practice.answers} />
          <MistakeAnalysis questionIds={practice.questionIds} answers={practice.answers} />
        </div>
        {done ? (
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <RoadmapUpdates changes={practice.changes} />
            <NextSteps subject={practice.subject} />
          </div>
        ) : null}

        <h2 className="mt-6 text-lg font-semibold leading-7 tracking-[-0.02em] text-charcoal">Odpowiedzi</h2>
        <Card className="overflow-hidden">
          <ol>
            {practice.questionIds.map((qid, index) => (
              <AnswerReview key={qid} practice={practice} questionId={qid} index={index} answer={practice.answers[qid]} />
            ))}
          </ol>
        </Card>
      </div>
      )}
    </PageContent>
  );
}

/** One question revisited: the answer given, the right one, the solution and the AI's version. */
export function AnswerReview({ practice, questionId, index, answer }: { practice: Practice; questionId: string; index: number; answer?: Answer }) {
  const router = useDashboardRouter();
  const style = useDashboardState().settings.explanationStyle;
  const [open, setOpen] = useState(false);
  const [ai, setAi] = useState(false);
  const question = questionOf(practice, questionId);
  // A task the student never reached (brief L): its number only, never its content.
  if (!question)
    return (
      <li className="flex items-center gap-3 border-b border-ash/70 px-4 py-3 last:border-b-0">
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-silver text-white">
          <span className="text-[11px] font-medium">–</span>
        </span>
        <span className="w-6 shrink-0 text-xs tabular-nums text-fog">{index + 1}.</span>
        <span className="min-w-0 flex-1 truncate text-sm text-steel">bez odpowiedzi</span>
      </li>
    );
  const given = question.kind === "choice" && answer ? `${answer.value}. ${question.choices?.["ABCD".indexOf(answer.value)] ?? ""}` : answer?.value;

  return (
    <li className="border-b border-ash/70 last:border-b-0">
      <div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50">
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full text-white", !answer ? "bg-silver" : answer.correct ? "bg-vivid-green" : "bg-alert-red")}>
            {!answer ? <span className="text-[11px] font-medium">–</span> : answer.correct ? <Check className="size-3.5" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}
          </span>
          <span className="w-6 shrink-0 text-xs tabular-nums text-fog">{index + 1}.</span>
          <span className="min-w-0 flex-1 truncate text-sm text-charcoal"><PromptText question={question} /></span>
          <span className="hidden text-xs text-fog sm:inline">{question.topicName}</span>
          {answer?.hints ? <Lightbulb className="size-3.5 shrink-0 text-[#f59e0b]" strokeWidth={2} aria-label={`Użyte podpowiedzi: ${answer.hints}`} /> : null}
          <ChevronDown className={cn("size-4 shrink-0 text-fog transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
        {open ? (
          <div className="flex flex-col gap-4 border-t border-ash/70 bg-canvas-muted/60 px-4 py-4">
            <QuestionBody question={question} renderText={ckeRenderText(question)} />
            <dl>
              <div className={cn("rounded-lg border px-3 py-2.5", !answer ? "border-ash" : answer.correct ? "border-[#bbf7d0] [html[data-dashboard-theme=dark]_&]:border-[#22c55e]/30 bg-soft-mint/40" : "border-[#fecaca] [html[data-dashboard-theme=dark]_&]:border-[#ef4444]/30 bg-[#fee2e2]/40 [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/10")}>
                <dt className="text-xs text-fog">Twoja odpowiedź</dt>
                <dd className="mt-0.5 text-sm font-medium text-charcoal">{given ? <MathAnswer value={given} /> : "Bez odpowiedzi"}</dd>
              </div>
            </dl>
            {/* The same one-answer sheet as the practice itself (E7). */}
            <Explanation question={question} result={answer ?? { value: "", correct: false, points: 0, hints: 0, ai: false, at: "", ms: 0 }} renderText={ckeRenderText(question)} head={false} />
            {ai || answer?.ai ? (
              <AiExplanation question={question} style={style} onAsk={() => router.push(`/dashboard/tutor/chat/${openTaskChat(practice.id, questionId, [question.topicName, question.concept].filter(Boolean).join(": "))}`)} />
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => {
                  markExplained(practice.id, questionId);
                  setAi(true);
                }}
              >
                <Sparkles className="size-3.5" strokeWidth={2} aria-hidden />
                Wyjaśnij z AI
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </li>
  );
}
