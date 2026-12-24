"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Check, Clock, X } from "lucide-react";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { accentStyles } from "@/components/ui/FeaturePill";
import { Badge, EXAM_TILE, type BadgeTone } from "@/components/dashboard/kit";
import { Button, buttonClass } from "@/components/dashboard/ui";
import { SUBJECT_HUE } from "@/components/dashboard/pieces";
import { getQuestion } from "@/lib/dashboard/bank";
import { OTHER_CHAPTER, SUBJECT_DATA, chapterFor } from "@/lib/dashboard/curriculum";
import type { IconComponent } from "@/lib/icon";
import { formatClock, formatMinutes, type handedInSittings } from "@/lib/dashboard/engine";
import { paperName, paperNameParts, paperPointsTotal, paperTaskCount, passMark, type Paper } from "@/lib/dashboard/papers";
import type { ExamProfile, SimulationAttempt } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";
import { ofTasks, tasks as taskCount } from "@/lib/dashboard/content";
import { isRunning } from "@/lib/dashboard/papers";

/*
 * What the simulation section's pages share, laid out after dub's bounties:
 * a paper is a bounty — its card with the picture on a grey tray, the time where the
 * bounty has its dates, the level where it has its reward, and dub's
 * progress row at the foot, filling with the best result. Also the exam's
 * official mark, the attempt's status, the time it took, and the countdown.
 */

/** Symulacja's accent (PRODUCT.md): DESIGN.md's lavender. */
export const SIM_TINT = "#7c3aed";

export const STATUS: Record<SimulationAttempt["status"], { label: string; tone: BadgeTone }> = {
  in_progress: { label: "W toku", tone: "blue" },
  completed: { label: "Oddana", tone: "green" },
  ended: { label: "Przerwana", tone: "amber" },
};

/**
 * A pane of glass on the section's lavender frost (the Start greeting's
 * notification card): the next paper on the library's heading, the paper's
 * facts on the report's. Where the heading stacks, below 48rem, it is a
 * plain hairline card on white.
 */
export const PANE =
  "rounded-largecards border border-ash bg-white p-4 @3xl:border-white/80 @3xl:bg-white/60 @3xl:shadow-[0_14px_36px_-16px_rgb(76_29_149/0.35),inset_0_1px_0_rgb(255_255_255/0.7)] @3xl:backdrop-blur-md [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.04)] [html[data-dashboard-theme=dark]_&]:shadow-none";


/** The paper's exam as CKE marks it — the original raster on a white tile, never redrawn. */
export function ExamMark({ exam, size = "md", className }: { exam: Paper["exam"]; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const Icon = exam === "e8" ? E8Icon : MaturaIcon;
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border border-ash", EXAM_TILE, size === "sm" ? "size-6 rounded-md" : size === "lg" ? "size-11 rounded-lg" : size === "xl" ? "size-[88px] rounded-[20px] shadow-[0_6px_18px_-10px_rgb(0_0_0/0.25)]" : "size-8 rounded-lg", className)}>
      <Icon className={size === "sm" ? "size-4" : size === "lg" ? "size-7" : size === "xl" ? "size-14" : "size-5"} />
    </span>
  );
}

/** A duration as the report says it: seconds under a minute ("40 s"), then minutes and hours. */
export function formatSpent(ms: number) {
  return ms < 60_000 ? `${Math.round(ms / 1000)} s` : formatMinutes(ms / 60_000);
}

/** Time spent on the paper: the questions' clocks added up. */
export function spentMs(attempt: SimulationAttempt) {
  return Object.values(attempt.timeMs).reduce((sum, ms) => sum + ms, 0);
}

/** A paper's points, from the questions that make it. */
export function paperPoints(paper: Paper) {
  return paperPointsTotal(paper);
}

/** The paper's exam and level, as its card's second line: "Matura · poziom podstawowy · próg 30%". */
export function paperLevel(paper: Paper) {
  if (paper.exam === "e8") return "Egzamin ósmoklasisty";
  const mark = passMark(paper);
  return [`Matura · poziom ${paper.level === "extended" ? "rozszerzony" : "podstawowy"}`, mark !== null ? `próg ${mark}%` : null].filter(Boolean).join(" · ");
}

/**
 * Where a paper stands for the student: the sitting that runs on it, the
 * sittings handed in or ended (newest first), and the best of them. Ended
 * sittings are marked on what was answered, so they count.
 */
/** The paper to sit next: the student's own subject at their level, not handed in yet; else any not handed in; else the first. */
export function nextPaper(papers: Paper[], profile: Pick<ExamProfile, "level" | "subjects">, sat: ReadonlySet<string>): Paper | undefined {
  const fits = (paper: Paper) => paper.exam === "e8" || paper.level === "basic" || paper.level === profile.level;
  const open = (paper: Paper) => !sat.has(paper.id);
  return papers.find((candidate) => fits(candidate) && profile.subjects.includes(candidate.subject) && open(candidate)) ?? papers.find(open) ?? papers[0];
}

export function standingOf(paper: Paper, attempts: SimulationAttempt[], handedIn: Sitting[]) {
  const running = attempts.find((attempt) => attempt.paperId === paper.id && isRunning(attempt));
  const done = handedIn.filter((sitting) => sitting.paperId === paper.id).sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  const best = done.reduce<Sitting | null>((top, sitting) => (!top || sitting.score.percent > top.score.percent ? sitting : top), null);
  return { running, done, best };
}
/** A handed-in or ended sitting with its result (engine `handedInSittings`): what the cards, the sheet and Historia show. */
export type Sitting = ReturnType<typeof handedInSittings>[number];

/** Whether a result clears the paper: over its pass mark, or — where there is none — simply handed in. */
export function cleared(paper: Paper, percent: number) {
  const mark = passMark(paper);
  return mark === null || percent >= mark;
}

/** The paper's state on its tray, as a badge in the corner: running, cleared, under the mark, or only ended. */
export function PaperBadge({ standing }: { paper: Paper; standing: ReturnType<typeof standingOf> }) {
  if (standing.running) {
    return (
      <Badge tone="blue">
        <span aria-hidden className="relative mr-0.5 flex size-1.5">
          <span className="absolute inset-0 rounded-full bg-electric-blue motion-safe:animate-ping" />
          <span className="relative size-1.5 rounded-full bg-electric-blue" />
        </span>
        W toku
      </Badge>
    );
  }
  const { best, done } = standing;
  if (!best) return null;
  if (done.every((attempt) => attempt.status === "ended")) return <Badge tone="neutral">Przerwany</Badge>;
  // A solved paper is only "Rozwiązany", in neutral; the card's line says the result.
  return <Badge tone="neutral">Rozwiązany</Badge>;
}

const TILE_SIZE = {
  sm: { tile: "size-9 rounded-[11px]", mark: "size-6", glyph: "size-[18px]", gap: "gap-1.5", cross: "size-3" },
  md: { tile: "size-14 rounded-[16px]", mark: "size-10", glyph: "size-7", gap: "gap-3", cross: "size-3.5" },
  lg: { tile: "size-16 rounded-[18px]", mark: "size-11", glyph: "size-8", gap: "gap-3", cross: "size-3.5" },
} as const;

/**
 * "Matura × Matematyka": the exam's official mark on its white tile, a
 * small cross, the subject's chip — dub's two logos of an integration card.
 * Inside a hovered card (`group`) the tiles drift a step apart.
 */
export function PaperTiles({ paper, size = "md", className }: { paper: Paper; size?: keyof typeof TILE_SIZE; className?: string }) {
  const subject = SUBJECT_DATA[paper.subject];
  const Mark = paper.exam === "e8" ? E8Icon : MaturaIcon;
  const Glyph = subject.icon;
  const scale = TILE_SIZE[size];
  const tile = cn("grid shrink-0 place-items-center border transition-transform duration-300 ease-out", scale.tile, size === "sm" ? "shadow-[0_4px_10px_-6px_rgb(0_0_0/0.3)]" : "shadow-[0_10px_24px_-12px_rgb(0_0_0/0.35)]");
  return (
    <div aria-hidden className={cn("flex items-center", scale.gap, className)}>
      <span className={cn(tile, "border-ash group-hover:-translate-x-1", EXAM_TILE)}>
        <Mark className={scale.mark} />
      </span>
      <X className={cn("text-steel/60", scale.cross)} strokeWidth={2} />
      <span className={cn(tile, "border-[rgb(0_0_0/0.05)] group-hover:translate-x-1", accentStyles[subject.accent].chip)}>
        <Glyph className={scale.glyph} strokeWidth={2.25} />
      </span>
    </div>
  );
}

/**
 * The paper's picture, where dub's bounty has its trophy: the tiles on a
 * grey tray, with the squared paper of an answer sheet under them and the
 * subject's colour rising from the floor.
 */
export function PaperThumb({ paper, badge, size = "md", className }: { paper: Paper; badge?: React.ReactNode; size?: "md" | "lg"; className?: string }) {
  const hue = SUBJECT_HUE[paper.subject];
  return (
    <div className={cn("relative isolate flex items-center justify-center overflow-hidden rounded-lg bg-paper-mist", size === "lg" ? "h-[148px]" : "h-[124px]", className)}>
      <div aria-hidden className="absolute inset-0 -z-10" style={{ backgroundImage: `radial-gradient(60% 95% at 50% 118%, ${hue}66, transparent 72%), radial-gradient(40% 70% at 100% -10%, ${hue}26, transparent 70%)` }} />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 text-[rgb(0_0_0/0.06)] [html[data-dashboard-theme=dark]_&]:text-[rgb(255_255_255/0.06)]"
        style={{
          backgroundImage: "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
          backgroundSize: "14px 14px",
          backgroundPosition: "center",
          maskImage: "radial-gradient(70% 80% at 50% 55%, #000 25%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(70% 80% at 50% 55%, #000 25%, transparent 80%)",
        }}
      />
      <PaperTiles paper={paper} size={size} />
      {badge ? <div className="absolute left-2 top-2 z-10">{badge}</div> : null}
    </div>
  );
}

/**
 * dub's progress row (BountyProgressBarRow): a 4px track, green once the
 * goal is met and amber until then, with its line under it — numbers in
 * semibold, the words around them quieter. `mark` sets the pass mark on the
 * track as a short upright rule.
 */
export function ScoreBar({ percent, tone, mark, large = false, className, children }: { percent: number; tone: "done" | "short" | "empty"; mark?: number | null; large?: boolean; className?: string; /** The line under the bar; none for a bar on its own. */ children?: React.ReactNode }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className={cn("flex min-w-0 flex-col", large ? "gap-3" : "gap-2", className)}>
      <div className="relative">
        <div className={cn("w-full overflow-hidden rounded-full bg-ash", large ? "h-1.5" : "h-1")}>
          <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", tone === "done" ? "bg-vivid-green" : tone === "short" ? "bg-[#d97706] [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]" : "bg-transparent")} style={{ width: `${clamped}%` }} />
        </div>
        {mark != null ? <span aria-hidden className={cn("absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-charcoal", large ? "h-3.5" : "h-2.5")} style={{ left: `${mark}%` }} /> : null}
      </div>
      {children ? <p className={cn("font-medium text-steel", large ? "text-sm" : "text-xs")}>{children}</p> : null}
    </div>
  );
}

/** A figure inside a ScoreBar's line. */
export function Em({ children }: { children: React.ReactNode }) {
  return <span className="text-sm font-semibold tabular-nums text-charcoal">{children}</span>;
}

/** The card's two quiet lines under its title: the time and the tasks, then the exam and level. */
export function PaperFacts({ paper, className }: { paper: Paper; className?: string }) {
  // One line (B12, 2026-11-20): the exam and level are already in the name above it.
  const mark = paper.exam === "e8" ? null : passMark(paper);
  return (
    <p className={cn("flex min-w-0 items-center gap-2 text-sm font-medium text-steel", className)}>
      <Clock className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      <span className="truncate">
        {paper.minutes} min · {taskCount(paperTaskCount(paper))}{mark !== null ? ` · próg ${mark}%` : ""}
      </span>
    </p>
  );
}

/** A paper's name on two lines: the exam and session, then the subject and level in grey (paperNameParts). */
export function PaperName({ paper, className }: { paper: Paper; className?: string }) {
  const [head, tail] = paperNameParts(paper);
  return (
    <span className={cn("block min-w-0 text-sm", className)}>
      <span className="block truncate font-medium text-charcoal">{head}</span>
      <span className="block truncate text-fog">{tail}</span>
    </span>
  );
}

/**
 * dub's partner bounty card, for a paper: the tray with its state in the
 * corner, the name, the two facts, and under a hairline the progress row —
 * the time left and the tasks done while it runs, the best result once it
 * is marked. `footer` replaces the row (the report's facts). Given `onOpen`
 * the card is a button and lifts on hover, as dub's do.
 */
export function PaperCard({ paper, attempts, sittings, onOpen: open, footer: given, done, className }: { paper: Paper; attempts: SimulationAttempt[]; sittings: Sitting[]; onOpen?: () => void; footer?: React.ReactNode; /** A handed-in paper on the open list: "Zrobione", its last score, "Wynik" and "Powtórz" (the card itself is then not a button). */ done?: { onRepeat: () => void }; className?: string }) {
  const standing = standingOf(paper, attempts, sittings);
  const last = done ? standing.done[0] : undefined;
  const score = last?.score;
  const footer =
    last && score ? (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-charcoal">
          {score.points}/{score.max} pkt
        </p>
        <span className="flex items-center gap-2">
          <Link href={`/dashboard/simulations/attempt/${last.id}/report`} className={buttonClass("secondary", "sm")}>
            Wynik
          </Link>
          <Button variant="secondary" size="sm" onClick={done?.onRepeat}>
            Powtórz
          </Button>
        </span>
      </div>
    ) : given;
  const onOpen = last ? undefined : open;
  const badge = last ? <Badge tone="neutral" icon={Check}>Zrobione</Badge> : <PaperBadge paper={paper} standing={standing} />;
  const body = (
    <>
      <div className="p-3 pb-0">
        <PaperThumb paper={paper} badge={badge} />
      </div>
      <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
        <h3>
          <PaperName paper={paper} />
        </h3>
        <PaperFacts paper={paper} />
      </div>
      <div className="mt-auto border-t border-ash px-5 py-4">{footer ?? <PaperProgress paper={paper} standing={standing} />}</div>
    </>
  );
  const frame = "group relative flex w-full flex-col overflow-hidden rounded-xl border border-ash bg-white text-left";
  if (!onOpen) return <article className={cn(frame, className)}>{body}</article>;
  return (
    <button type="button" onClick={onOpen} className={cn(frame, "outline-none transition-[border-color,box-shadow] duration-200 hover:border-smoke hover:shadow-[0_16px_32px_-16px_rgb(0_0_0/0.22)] focus-visible:ring-2 focus-visible:ring-black/50", className)}>
      {body}
    </button>
  );
}

/** The card's one quiet line, no bar: what there is to win before, the tasks and the time left while it runs, the best result once marked. */
function PaperProgress({ paper, standing }: { paper: Paper; standing: ReturnType<typeof standingOf> }) {
  const { running, best } = standing;
  if (running) {
    return (
      <p className="text-sm tabular-nums text-steel">
        {Object.keys(running.answers).length} z {ofTasks(running.questionIds.length)} · zostało <Countdown deadline={running.deadline} className="text-sm text-charcoal" />
      </p>
    );
  }
  if (!best) return <p className="text-sm tabular-nums text-steel">Do zdobycia {paperPoints(paper)} pkt</p>;
  const mark = passMark(paper);
  return (
    <p className="text-sm tabular-nums text-charcoal">
      Twój wynik: {best.score.percent}%{mark === null ? null : cleared(paper, best.score.percent) ? " · powyżej progu" : " · poniżej progu"}
    </p>
  );
}

/** The time left, ticking; it calls `onEnd` once when it reaches zero. `warn` tints it under 15 and 5 minutes. */
export function Countdown({ deadline, onEnd, warn = false, className }: { deadline: string; onEnd?: () => void; warn?: boolean; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  const left = new Date(deadline).getTime() - now;
  const ended = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left <= 0 && onEnd && !ended.current) {
      ended.current = true;
      onEnd();
    }
  }, [left, onEnd]);
  return <span className={cn("tabular-nums", warn && left < 5 * 60_000 ? "text-alert-red" : warn && left < 15 * 60_000 ? "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : null, className)}>{formatClock(left)}</span>;
}

/** The paper's points by chapter (dział), weakest first: what the report's Działy and the Zaświadczenie list. */
export function paperSections(attempt: SimulationAttempt) {
  // `open`: points of answers still to be self-marked — in the max, neither earned nor lost (B6).
  const map = new Map<string, { name: string; icon: IconComponent | null; earned: number; max: number; open: number }>();
  for (const questionId of attempt.questionIds) {
    const question = getQuestion(questionId);
    if (!question) continue;
    const chapter = chapterFor(question.topicId);
    const key = chapter?.id ?? OTHER_CHAPTER;
    const entry = map.get(key) ?? { name: chapter?.name ?? OTHER_CHAPTER, icon: chapter?.icon ?? null, earned: 0, max: 0, open: 0 };
    const answer = attempt.answers[questionId];
    entry.max += question.points;
    if (answer?.pending) entry.open += question.points;
    else entry.earned += answer?.points ?? 0;
    map.set(key, entry);
  }
  const other = (entry: { name: string }) => (entry.name === OTHER_CHAPTER ? 1 : 0);
  // Weakest first by the marked points only; a section with nothing marked yet goes last.
  const marked = (entry: { max: number; open: number; earned: number }) => (entry.max - entry.open ? entry.earned / (entry.max - entry.open) : 2);
  return [...map.values()].map((entry) => ({ ...entry, percent: entry.max ? Math.round((entry.earned / entry.max) * 100) : 0 })).sort((a, b) => other(a) - other(b) || marked(a) - marked(b) || b.max - a.max);
}

/** "Egzamin zaczyna się za 5 · 4 · 3 · 2 · 1" — five seconds over frosted glass, as in the film, after the cover's seal breaks; then the clock starts (Sitting.tsx). */
export function StartCountdown({ paper, onDone, onCancel }: { paper: Paper; onDone: () => void; onCancel: () => void }) {
  const [count, setCount] = useState(5);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (count === 0) {
      done.current();
      return;
    }
    const timer = window.setTimeout(() => setCount((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [count]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <motion.div role="alertdialog" aria-modal="true" aria-label="Egzamin zaczyna się" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-[80] grid place-items-center bg-white/70 backdrop-blur-xl [html[data-dashboard-theme=dark]_&]:bg-[rgb(0_0_0/0.6)]">
      <div className="flex flex-col items-center text-center">
        <ExamMark exam={paper.exam} size="lg" />
        <p className="mt-5 text-sm text-steel">Egzamin zaczyna się za</p>
        <div className="relative mt-2 h-24">
          <AnimatePresence mode="popLayout">
            <motion.p key={count} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.25 }} transition={{ type: "spring", bounce: 0.3, duration: 0.45 }} className="font-satoshi text-[96px] font-medium leading-none tabular-nums text-charcoal" aria-live="assertive">
              {Math.max(count, 1)}
            </motion.p>
          </AnimatePresence>
        </div>
        <p className="mt-3 text-sm text-fog">
          {paperName(paper)} · {paper.minutes} min
        </p>
        <Button variant="ghost" size="sm" className="mt-6" onClick={onCancel}>
          Anuluj
        </Button>
      </div>
    </motion.div>
  );
}
