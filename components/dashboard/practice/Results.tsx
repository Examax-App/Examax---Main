"use client";

import { useEffect, useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import Link from "next/link";
import { ArrowRight, CircleAlert, Map as MapIcon } from "lucide-react";
import { CardHeader, ProgressCell, StatusBadge } from "@/components/dashboard/kit";
import { RecommendationRow, WashPanel, useStudy, washOf } from "@/components/dashboard/pieces";
import { PANE } from "@/components/dashboard/simulation/shared";
import { Card, MiniEmpty } from "@/components/dashboard/ui";
import { TOPICS } from "@/lib/dashboard/curriculum";
import { recommendations, scoreAnswers } from "@/lib/dashboard/engine";
import type { Answer, TopicChange } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * What a finished practice shows (fullPlatform.md §26): the score, how each
 * topic went, where the mistakes cluster, what moved on the roadmap — the
 * "everything connects" rule made visible — and what to do next.
 */

/** Trening's accent (PRODUCT.md): green. */
const TRAINING_TINT = "#16a34a";

/**
 * A practice's result as the section's heading card — the simulation
 * report's, on Trening's green frost: the right answers at display size,
 * rolling up from nought, the share as a bar with the points beside it;
 * on the glass, the session's facts and, given one, the action.
 */
export function TrainingResultHero({ title, questionIds, answers, facts, action }: { title: string; questionIds: string[]; answers: Record<string, Answer>; facts: Array<[IconComponent, string, string]>; action?: React.ReactNode }) {
  const score = scoreAnswers(questionIds, answers);
  const total = questionIds.length;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setShown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <section aria-label={`Wynik: ${score.correct} z ${total} dobrze`} className="@container relative overflow-hidden rounded-cards border border-ash bg-white">
      <WashPanel colors={washOf(TRAINING_TINT)} />
      <div className="relative flex flex-col gap-8 px-6 py-8 sm:px-8 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10">
        <div className="min-w-0 @3xl:max-w-[30rem] @3xl:flex-1">
          <p className="truncate text-sm font-medium text-steel">{title}</p>
          <p className="mt-3 flex items-baseline gap-2 font-satoshi font-medium leading-none text-charcoal">
            <NumberFlow value={shown ? score.correct : 0} className="text-display tracking-[-0.02em] [--number-flow-char-height:0.9em]" aria-hidden />
            <span aria-hidden className="text-xl text-fog">
              / {total} dobrze
            </span>
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-ash">
              <div className="h-full rounded-full bg-vivid-green transition-[width] duration-700 ease-out" style={{ width: `${shown ? score.percent : 0}%` }} />
            </div>
            <p className="text-sm font-medium text-steel">
              <span className="font-semibold tabular-nums text-charcoal">{score.percent}%</span> · {score.points} z {score.max} pkt
            </p>
          </div>
        </div>
        <div className={cn("w-full shrink-0 @3xl:w-[22rem]", PANE)}>
          <dl className="flex flex-col gap-2 text-sm">
            {facts.map(([Icon, label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-steel">
                  <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
                  {label}
                </dt>
                <dd className="truncate text-right tabular-nums text-charcoal">{value}</dd>
              </div>
            ))}
          </dl>
          {action ? <div className="mt-4">{action}</div> : null}
        </div>
      </div>
    </section>
  );
}

export function TopicPerformance({ questionIds, answers }: { questionIds: string[]; answers: Record<string, Answer> }) {
  const score = scoreAnswers(questionIds, answers);
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Wynik w tematach" />
      <ul className="flex flex-col">
        {score.byTopic.map((topic) => (
          <li key={topic.topicId} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ash/70 py-2.5 last:border-b-0">
            <Link href={`/dashboard/roadmap/topics/${encodeURIComponent(topic.topicId)}`} className="min-w-0 flex-1 truncate text-sm text-charcoal hover:underline">
              {topic.name}
            </Link>
            <span className="text-xs tabular-nums text-fog">
              {topic.correct}/{topic.total}
            </span>
            <ProgressCell value={topic.percent} className="w-36" />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function MistakeAnalysis({ questionIds, answers }: { questionIds: string[]; answers: Record<string, Answer> }) {
  const { mistakes } = scoreAnswers(questionIds, answers);
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Analiza błędów" />
      {mistakes.length ? (
        <>
          <p className="text-pretty text-sm text-slate">
            Najwięcej błędów dotyczyło pojęcia <span className="font-medium text-charcoal">„{mistakes[0].concept}”</span>{TOPICS[mistakes[0].topicId]?.name !== mistakes[0].concept ? ` (${TOPICS[mistakes[0].topicId]?.name})` : null}.
          </p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {mistakes.slice(0, 4).map((entry) => (
              <li key={`${entry.topicId}${entry.concept}`} className="flex items-center gap-2 text-sm">
                <CircleAlert className="size-3.5 shrink-0 text-[#f59e0b]" strokeWidth={2} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-slate">{entry.concept}</span>
                <span className="text-xs tabular-nums text-fog">
                  {entry.wrong} z {entry.total}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-fog">Bez błędów w tym treningu.</p>
      )}
    </Card>
  );
}

export function RoadmapUpdates({ changes }: { changes?: TopicChange[] }) {
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Zmiany w roadmapie" action={<Link href="/dashboard/roadmap" className="inline-flex items-center gap-1 text-xs font-medium text-steel hover:text-charcoal">Roadmapa<ArrowRight className="size-3" aria-hidden /></Link>} />
      {changes?.length ? (
        <ul className="flex flex-col">
          {changes.map((change) => (
            <li key={change.topicId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-ash/70 py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-sm text-charcoal">{TOPICS[change.topicId]?.name}</span>
              {change.from !== change.to ? (
                <span className="flex items-center gap-1.5">
                  <StatusBadge status={change.from} />
                  <ArrowRight className="size-3 text-fog" aria-hidden />
                  <StatusBadge status={change.to} />
                </span>
              ) : null}
              <span className={change.progressTo >= change.progressFrom ? "text-xs font-medium tabular-nums text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-xs font-medium tabular-nums text-alert-red"}>
                {change.progressTo >= change.progressFrom ? "+" : ""}
                {change.progressTo - change.progressFrom}%
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <MiniEmpty icon={MapIcon}>Statusy tematów się nie zmieniły.</MiniEmpty>
      )}
    </Card>
  );
}

export function NextSteps({ subject }: { subject?: string }) {
  const { state, profile, log, stats } = useStudy();
  const recs = useMemo(() => recommendations(state, profile, stats, log).filter((item) => item.source !== "diagnostic"), [state, profile, stats, log]);
  const ordered = subject ? [...recs.filter((item) => item.config.subject === subject), ...recs.filter((item) => item.config.subject !== subject)] : recs;
  return (
    <Card className="p-4" as="section">
      <CardHeader title="Co dalej" />
      {ordered.length ? (
        <ul className="-my-1 divide-y divide-ash">
          {ordered.slice(0, 3).map((item) => (
            <RecommendationRow key={item.id} item={item} compact />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fog">Wszystko idzie dobrze — wybierz nowy temat z roadmapy.</p>
      )}
    </Card>
  );
}
