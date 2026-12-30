"use client";

import { useEffect } from "react";
import NumberFlow from "@number-flow/react";
import { motion, useSpring, useTransform } from "motion/react";
import { SubjectMark } from "@/components/progress/SubjectMark";
import { nextAfter, PROFILES, STUDENTS } from "@/components/tutors/data";
import { Frost, Glass } from "@/components/tutors/Frost";
import { type PlanKey, PLANS, PROGRESS, SINCE, type Topic } from "@/components/tutors/student-plans";
import { cn } from "@/lib/cn";

const SPRING = { stiffness: 90, damping: 15 };

/** A smooth line through evenly spaced heights (0 at the foot, 1 at the top) that never swings past a point. In a 100 by 100 box. */
export function line(heights: number[]) {
  const step = 100 / (heights.length - 1);
  const rise = heights.slice(1).map((height, index) => height - heights[index]);
  const slope = heights.map((_, index) => {
    const [before, next] = [rise[index - 1] ?? rise[index], rise[index] ?? rise[index - 1]];
    return before * next <= 0 ? 0 : (2 * before * next) / (before + next);
  });
  const y = (height: number) => (100 - height * 100).toFixed(2);
  return heights.reduce((path, height, index) => {
    if (!index) return `M0 ${y(height)}`;
    const from = (index - 1) * step;
    return `${path}C${(from + step / 3).toFixed(2)} ${y(heights[index - 1] + slope[index - 1] / 3)} ${(from + (step * 2) / 3).toFixed(2)} ${y(height - slope[index] / 3)} ${(index * step).toFixed(2)} ${y(height)}`;
  }, "");
}

/** The plan counted: how much of it was held, how that grew since September, and which lesson is next. */
export function PlanProgress({ who, topics, still, className }: { who: PlanKey; topics: Topic[]; still: boolean; className?: string }) {
  const { title, held: before } = PROGRESS[who];
  const all = topics.reduce((total, { lessons }) => total + lessons.length, 0);
  const held = topics.reduce((total, { lessons }) => total + lessons.filter(Boolean).length, 0);
  const next = topics.find(({ lessons }) => lessons.includes(false));
  /* With more held than the plan came with, the coming lesson is behind them: the next is a week later. */
  const planned = PLANS[who].reduce((total, { lessons }) => total + lessons.filter(Boolean).length, 0);
  const when = held > planned ? nextAfter(who) : PROFILES[who].next;

  const heldNow = useSpring(held, SPRING);
  const allNow = useSpring(all, SPRING);
  useEffect(() => {
    if (still) {
      heldNow.jump(held);
      allNow.jump(all);
      return;
    }
    heldNow.set(held);
    allNow.set(all);
  }, [held, all, still, heldNow, allNow]);
  const path = useTransform([heldNow, allNow], ([done, planned]: number[]) => line([...before, done].map((count) => Math.max(0, Math.min(1, count / Math.max(1, planned))))));
  const area = useTransform(path, (drawn) => `${drawn}L100 100L0 100Z`);
  const top = useTransform([heldNow, allNow], ([done, planned]: number[]) => `${100 - Math.max(0, Math.min(1, done / Math.max(1, planned))) * 100}%`);

  return (
    <div data-plan-progress className={cn("relative flex flex-col overflow-hidden", className)}>
      <Frost from="below" />
      <div className="relative px-5 pt-5 sm:px-6 sm:pt-6">
        <p className="text-body text-fog">{title}</p>
        <p className="mt-1 flex items-baseline gap-3">
          <NumberFlow value={all ? Math.round((held / all) * 100) : 0} suffix="%" className="text-[44px] font-medium leading-[52px] tracking-[-0.02em] tabular-nums text-charcoal" />
          <span className="text-body tabular-nums text-steel">
            {held} z {all} lekcji
          </span>
        </p>
      </div>
      <div aria-hidden className="relative mt-5 h-[170px] lg:h-auto lg:min-h-0 lg:flex-1">
        {/* The last point stands a little before the edge, so it is seen whole. */}
        <div className="absolute inset-y-0 left-0 right-6">
          {[0, 25, 50, 75, 100].map((at) => (
            <span key={at} className="absolute left-0 -right-6 border-t border-dashed border-deep-sapphire/12" style={{ top: `${at}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id="plan-progress" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2563eb" stopOpacity="0.28" />
                <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path d={area} fill="url(#plan-progress)" />
            <motion.path d={path} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <motion.span className="absolute -right-[5px] -mt-[5px] size-2.5 rounded-full border-2 border-white bg-electric-blue shadow-[0_1px_4px_rgb(37_99_235/0.5)]" style={{ top }} />
        </div>
      </div>
      <p aria-hidden className="relative mr-6 mt-2 grid grid-cols-4 text-xs text-steel">
        {SINCE.map((month) => (
          <span key={month} className="first:pl-5 sm:first:pl-6">
            {month}
          </span>
        ))}
      </p>
      <div className="relative p-4 pt-4 sm:p-5 sm:pt-4">
        <Glass blur className="flex min-h-[72px] items-center gap-3 px-4 py-3">
          <SubjectMark subject={STUDENTS[who].subject} className="size-7" />
          <span className="min-w-0 flex-1">
            <span className="flex justify-between gap-2 text-body-sm text-steel">
              Następna lekcja
              {/* A phone has no room for it beside the name. */}
              {next ? <span className="tabular-nums sm:hidden">{when}</span> : null}
            </span>
            <span data-plan-next className="block truncate text-body font-medium text-charcoal">
              {next ? `${next.name}, lekcja ${next.lessons.indexOf(false) + 1}` : "Plan ukończony"}
            </span>
          </span>
          {next ? <span className="shrink-0 text-body tabular-nums text-steel max-sm:hidden">{when}</span> : null}
        </Glass>
      </div>
    </div>
  );
}
