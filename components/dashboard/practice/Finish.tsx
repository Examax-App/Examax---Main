"use client";

import { useOffline } from "@/lib/dashboard/connection";
import { NeedsConnection, OFFLINE_ROW } from "@/components/dashboard/OfflineBanner";
import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { PromptText } from "@/components/dashboard/practice/Question";
import Link from "next/link";
import { CalendarClock, Check, ChevronRight, Minus, PenLine, Play, ScanSearch, Sparkles, X } from "lucide-react";
import { practiceAttachment, useDiscuss } from "@/components/dashboard/ai/ask";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { useStartPractice, useStudy } from "@/components/dashboard/pieces";
import { Button, Spinner } from "@/components/dashboard/ui";
import { useStartPress } from "@/components/dashboard/useStarting";
import { accentStyles } from "@/components/ui/FeaturePill";
import { questionOf } from "@/lib/dashboard/bank";
import { pickTopics, scoreAnswers } from "@/lib/dashboard/engine";
import { ROUTINES_SOON } from "@/lib/dashboard/store";
import { TOPICS } from "@/lib/dashboard/curriculum";
import type { Practice } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";

/*
 * The end of the diagnostic quiz as dub's onboarding finish (finalReview.png,
 * "The … workspace has been created" ↔ "Twoja roadmapa jest gotowa"), on the
 * onboarding's own backdrop — the quiz is the last step of setting up:
 *
 *   The mark     Diagnoza's tile at 64px, where dub has the avatar, with
 *                dub's green tick: the roadmap is ready.
 *   The heading  "Roadmapa zaczyna od: …" when the wrong topics moved to the
 *                roadmap's front (5b), else "Quiz ukończony"; one grey line
 *                with the score of the graded tasks and what waits for a mark.
 *   One button   "Otwórz roadmapę".
 *   Co dalej     dub's "Complete setup" list: grey icon tile, title, one
 *                line, an outline button — the roadmap's first pick, a talk
 *                with Korepetytor about the result, a routine.
 *   Odpowiedzi   the same list, a row per task, each row the way in.
 *
 * A training's results stay the report (practice/Report.tsx).
 */

/** A row: the icon on its grey tile, the title and its line, the outline button on the right. */
/** `onClick` starts a practice, so offline its button waits (POL 9); `offlineToo` for one that has its own answer then. */
function Row({ icon: Icon, title, line, cta, href, onClick, busy = false, offlineToo = false }: { icon: IconComponent; title: string; line: string; cta: string; href?: string; onClick?: () => void; busy?: boolean; offlineToo?: boolean }) {
  const offline = useOffline() && !offlineToo;
  const button = "flex h-7 shrink-0 items-center rounded-lg border border-ash bg-white px-2.5 text-sm font-medium text-charcoal outline-none transition-[background-color,transform] hover:bg-canvas-muted focus-visible:ring-2 focus-visible:ring-black/50 active:scale-[0.98] [html[data-dashboard-theme=dark]_&]:bg-transparent";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-black/5 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]">
          <Icon className="size-4 text-charcoal" aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-charcoal">{title}</div>
          <p className="truncate text-xs font-medium text-fog">{line}</p>
        </div>
      </div>
      {href ? (
        <Link href={href} aria-label={`${cta}: ${title}`} className={button}>
          {cta}
        </Link>
      ) : (
        <NeedsConnection needed={!offlineToo}>
          <button type="button" aria-disabled={offline || undefined} aria-busy={busy || undefined} onClick={offline ? undefined : onClick} aria-label={`${cta}: ${title}`} className={`relative ${button}${offline ? ` ${OFFLINE_ROW}` : ""}`}>
            <span className={busy ? "opacity-0" : undefined}>{cta}</span>
            {busy ? <Spinner className="absolute inset-0 m-auto size-4" /> : null}
          </button>
        </NeedsConnection>
      )}
    </div>
  );
}

/** dub's grey list card under a small heading. */
function List({ title, delay, children }: { title: string; delay: string; children: React.ReactNode }) {
  return (
    <div className="animate-slide-up-fade mt-8 flex w-full flex-col gap-3 [--offset:10px]" style={{ "--delay": delay } as React.CSSProperties}>
      <h2 className="font-semibold text-midnight-ink">{title}</h2>
      <div className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">{children}</div>
    </div>
  );
}

export function DiagnosticFinish({ practice }: { practice: Practice }) {
  const router = useDashboardRouter();
  const start = useStartPractice();
  const { press, busy } = useStartPress();
  const discuss = useDiscuss();
  const { state } = useStudy();
  const score = scoreAnswers(practice.questionIds, practice.answers);
  // Each row is labelled by the topic its task was picked for, so no two read the same (POL 14).
  const picks = pickTopics(practice);
  // Graded tasks only: an open answer waiting for its self-mark is "do oceny", not wrong (5b).
  const waiting = practice.questionIds.filter((id) => practice.answers[id]?.pending).length;
  const total = practice.questionIds.length - waiting;
  const front = practice.roadmapFront ? TOPICS[practice.roadmapFront] : undefined;
  // The area with the most to make up: the topic of this quiz with the lowest share right.
  const weakest = [...score.byTopic].sort((a, b) => a.percent - b.percent || b.total - a.total)[0];
  // The first step follows the quiz's own result: the topic the roadmap now starts from (a real mistake), else its
  // lowest-scoring answered topic; an unanswered task says nothing about a topic.
  const weakTopic = front ?? (weakest && weakest.percent < 100 && score.answered ? TOPICS[weakest.topicId] : undefined);
  const weakEntry = weakTopic ? score.byTopic.find((entry) => entry.topicId === weakTopic.id) : undefined;

  return (
    <div className="relative min-h-[calc(100dvh-3.5rem)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 isolate overflow-hidden">
        <PageGrid />
        <PageGlow />
      </div>

      <div className="relative mx-auto flex w-full max-w-[400px] flex-col items-center px-4 pb-16 pt-12 sm:pt-16">
        <div className="animate-slide-up-fade flex w-full flex-col items-center [--offset:10px]">
          <div className="relative mb-5">
            <span aria-hidden className={`grid size-16 place-items-center rounded-2xl border border-black/5 ${accentStyles.sapphire.chip}`}>
              <ScanSearch className="size-8" strokeWidth={2.25} />
            </span>
            <span className="absolute -bottom-1.5 -right-1.5 flex size-7 items-center justify-center rounded-full bg-[#4ade80] ring-4 ring-white [html[data-dashboard-theme=dark]_&]:ring-[#111111]">
              <Check className="size-4 text-[#166534]" strokeWidth={2.5} aria-hidden />
            </span>
          </div>
          <h1 className="text-pretty text-center text-xl font-semibold text-midnight-ink">{front ? `Roadmapa zaczyna od: ${front.name}` : "Quiz ukończony"}</h1>
          <p className="mt-2 text-pretty text-center text-base text-fog">
            {total === 0 && waiting ? `Do oceny: ${waiting}.` : `${score.correct} z ${total} poprawnie.${waiting ? ` ${waiting} do oceny.` : ""}`}
          </p>
          <Button size="md" className="mt-4 w-full" onClick={() => router.push("/dashboard/roadmap")}>
            Otwórz roadmapę
          </Button>
        </div>

        <List title="Co dalej" delay="250ms">
          {weakTopic ? (
            <Row
              icon={Play}
              title={`Zacznij: ${weakTopic.name}`}
              line={weakEntry ? `Najsłabszy wynik w quizie · ${weakEntry.correct}/${weakEntry.total}` : "Błędna odpowiedź w quizie"}
              cta="Zacznij"
              busy={busy("weak")}
              onClick={() => void press("weak", () => start({ title: weakTopic.name, subject: weakTopic.subject, topicIds: [weakTopic.id], difficulty: state.settings.difficulty, mode: "learning", count: 10 }, "recommended", "Najsłabszy wynik w quizie diagnostycznym."))}
            />
          ) : null}
          <Row icon={Sparkles} title="Omów wynik z Korepetytorem" line="Co z tego wynika dla planu" cta="Omów" onClick={() => discuss("Omów mój quiz diagnostyczny", [practiceAttachment(practice)])} offlineToo />
          {ROUTINES_SOON ? null : <Row icon={CalendarClock} title="Ustaw stałą porę nauki" line="Rutyna przygotuje trening sama" cta="Ustaw" href="/dashboard/tutor/routines" />}
        </List>

        <List title="Twoje odpowiedzi" delay="350ms">
          {practice.questionIds.map((questionId, index) => {
            const question = questionOf(practice, questionId);
            const answer = practice.answers[questionId];
            const right = !!answer && !answer.pending && answer.points >= (question?.points ?? 1);
            // The whole row is the way in, with a chevron, as dub's link rows.
            return (
              <Link key={questionId} href={`/dashboard/training/${practice.id}`} className="group flex items-center justify-between gap-2 px-2.5 py-2 outline-none transition-colors hover:bg-black/[0.03] focus-visible:bg-black/[0.03] [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.04)]">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-black/5 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]">
                    {answer?.pending ? <PenLine className="size-4 text-steel" strokeWidth={2.25} aria-label="Do oceny" /> : answer ? right ? <Check className="size-4 text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2.5} aria-label="Dobrze" /> : <X className="size-4 text-steel" strokeWidth={2.5} aria-label="Źle" /> : <Minus className="size-4 text-silver" strokeWidth={2.5} aria-label="Bez odpowiedzi" />}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-charcoal">
                      {index + 1}. {question ? <PromptText question={question} /> : <span className="text-steel">bez odpowiedzi</span>}
                    </div>
                    {/* A task the student never reached (brief L): its number only, never its content. */}
                    {question ? (
                      <p className="truncate text-xs font-medium text-fog">
                        {(picks[questionId] && TOPICS[picks[questionId]]?.name) ?? question.topicName} · {answer?.pending ? "do oceny" : `${answer?.points ?? 0}/${question.points} pkt`}
                      </p>
                    ) : null}
                  </div>
                </div>
                <ChevronRight className="mr-1 size-4 shrink-0 text-silver transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            );
          })}
        </List>
      </div>
    </div>
  );
}
