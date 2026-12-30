import { SubjectMark } from "@/components/progress/SubjectMark";
import { type Lesson, minutesOf, type PupilKey, PUPILS, TODAY_IS, WEEK } from "@/components/tutors/data";
import { cn } from "@/lib/cn";

/*
 * This week, 14 to 20, drawn to scale: a lesson is as tall as it lasts. The
 * cell and its dialog show the same one; `children` is the lesson that moves
 * (Maja's, unless `moving` says whose), laid over the column it starts from.
 */

const FROM = 14 * 60;
const HOURS = [14, 15, 16, 17, 18, 19, 20];
/** The gap between a block and its column's lines, both sides together. */
export const BLOCK_GAP = 6;
export const place = (lesson: Lesson, hour: number) => ({ top: ((minutesOf(lesson.time) - FROM) / 60) * hour + 1, height: (PUPILS[lesson.who].minutes / 60) * hour - 3 });

export function WeekGrid({ hour, days, roomy = false, narrow = false, glass = false, moving = "maja", extra, className, children }: { hour: number; days: number[]; /** Room for topics on every block. */ roomy?: boolean; /** Columns too narrow for a mark beside the name, or for a topic. */ narrow?: boolean; /** On frost: its ground is the caller's glass. */ glass?: boolean; moving?: PupilKey | null; /** More for one day's column. */ extra?: (day: number) => React.ReactNode; className?: string; children?: (lesson: Lesson) => React.ReactNode }) {
  const shown = WEEK.filter(({ day }) => days.includes(day));
  return (
    <div className={cn(!glass && "bg-white", className)}>
      <div className="grid border-b border-ash" style={{ gridTemplateColumns: `44px repeat(${shown.length}, minmax(0, 1fr))` }}>
        <span />
        {shown.map(({ day, short, date }) => (
          <span key={day} className={cn("flex h-10 items-center justify-center gap-1.5 border-l border-ash text-body-sm", day === TODAY_IS ? "bg-[#f3f8ff] font-medium text-electric-blue" : "text-steel")}>
            {short} <span className="tabular-nums">{date}</span>
          </span>
        ))}
      </div>
      <div className="relative grid" style={{ gridTemplateColumns: `44px repeat(${shown.length}, minmax(0, 1fr))`, height: hour * 6 + 10 }}>
        {HOURS.map((time, index) => (
          <span key={time} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${index * hour}px)` }}>
            {index ? <span className="absolute left-11 right-0 h-px bg-ash" /> : null}
            <span className={cn("absolute left-0 w-9 text-right tabular-nums text-xs leading-none text-steel", index ? "-translate-y-1/2" : "translate-y-1.5")}>{time}</span>
          </span>
        ))}
        <span />
        {shown.map(({ day, lessons }) => (
          <div key={day} className={cn("relative border-l border-ash", day === TODAY_IS && "bg-[#dbeafe]/30")}>
            {day > 31 ? <span className="absolute inset-0 grid place-items-start justify-center bg-canvas-muted pt-4 text-body-sm text-steel">Nowy Rok</span> : null}
            {day === TODAY_IS ? (
              <span className="absolute inset-x-0 z-[1] flex items-center" style={{ top: hour / 3 - 3 }}>
                <span className="-ml-[3px] size-1.5 rounded-full bg-electric-blue" />
                <span className="h-px flex-1 bg-electric-blue" />
              </span>
            ) : null}
            {lessons.map((lesson) =>
              children && lesson.who === moving ? (
                <div key={lesson.time}>{children(lesson)}</div>
              ) : (
                <span key={lesson.time} className="absolute inset-x-[3px]" style={place(lesson, hour)}>
                  <LessonBlock lesson={lesson} roomy={roomy} narrow={narrow} />
                </span>
              ),
            )}
            {extra?.(day)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function LessonBlock({ lesson, roomy = false, narrow = false, lifted = false }: { lesson: Lesson; roomy?: boolean; narrow?: boolean; lifted?: boolean }) {
  const { name, subject, minutes } = PUPILS[lesson.who];
  if (lesson.cancelled)
    return (
      <span className="flex h-full flex-col justify-center gap-1 rounded-md border border-dashed border-silver bg-white px-2 text-body-sm leading-4 text-steel">
        <span className="line-through">{name}</span>
        <span className="text-xs leading-none">odwołana</span>
      </span>
    );
  return (
    <span className={cn("relative flex h-full flex-col justify-center gap-1 overflow-hidden rounded-md border border-ash bg-white pl-[10px] pr-1 transition-shadow duration-200", lifted ? "shadow-md" : "shadow-subtle")}>
      <span className="absolute inset-y-0 left-0 w-[3px] bg-electric-blue" />
      <span className="flex items-center gap-1.5 text-body-sm font-medium leading-4 text-charcoal">
        <SubjectMark subject={subject} className={narrow ? "hidden" : "max-sm:hidden"} />
        {name}
      </span>
      <span className="flex items-center gap-1 tabular-nums text-xs leading-none text-steel">
        <SubjectMark subject={subject} className={narrow ? undefined : "sm:hidden"} />
        {lesson.time}
      </span>
      {roomy || (minutes > 60 && !narrow) ? <span className="truncate text-xs leading-4 text-steel">{lesson.topic}</span> : null}
    </span>
  );
}

/** Where a moved lesson was, and that only this one has moved. */
export function Trace() {
  return <span className="block h-full rounded-md border border-dashed border-[#93c5fd]" />;
}
export function OnlyThisWeek({ className }: { className?: string }) {
  return <span className={cn("whitespace-nowrap rounded-md bg-charcoal px-2 py-1 text-xs font-normal text-white", className)}>Tylko w tym tygodniu</span>;
}
