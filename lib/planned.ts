/*
 * A planned training's times (SCHEDULE, 23 Dec 2026), for Trening › Zaplanowane and the reminder alike: practice_templates
 * keeps the time the student chose (planned_at) and "Powtarzaj" (planned_repeat), and every later time is worked out from
 * those two, at the same hour in Warsaw across clock changes. Pure: no store, no database, no "now" of its own.
 */

export type PlannedRepeat = "daily" | "weekdays" | "weekly";

const DAY = 86_400_000;
const WALL = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** What Warsaw's clock says at `at`, written as if it were UTC. */
function wall(at: number) {
  const part = Object.fromEntries(WALL.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/** The instant Warsaw's clock says `clock`. An hour skipped in spring is the one after it; one that comes twice, the second. */
function instant(clock: number) {
  const guess = clock - (wall(clock) - clock);
  return clock - (wall(guess) - guess);
}

/**
 * The training's first time at or after `from`; null when it has none left (a one-off already past). "weekdays" is Monday
 * to Friday, so one planned for a weekend begins on the Monday.
 */
export function plannedTime(plannedAt: string, repeat: PlannedRepeat | null, from: Date): Date | null {
  const first = Date.parse(plannedAt);
  if (Number.isNaN(first)) return null;
  if (!repeat) return first >= from.getTime() ? new Date(first) : null;
  const start = wall(first);
  // Whole days on Warsaw's calendar, so a clock change never moves the hour. A plan months old jumps straight to `from`.
  let day = Math.max(0, Math.floor((wall(from.getTime()) - start) / DAY));
  if (repeat === "weekly") day -= day % 7;
  for (; ; day += repeat === "weekly" ? 7 : 1) {
    const clock = start + day * DAY;
    const weekday = new Date(clock).getUTCDay();
    if (repeat === "weekdays" && (weekday === 0 || weekday === 6)) continue;
    const at = day === 0 ? first : instant(clock);
    if (at >= from.getTime()) return new Date(at);
  }
}

/** Midnight at the start of Warsaw's day holding `at`, `ahead` days on. */
export const warsawDay = (at: Date, ahead = 0) => new Date(instant(Math.floor(wall(at.getTime()) / DAY) * DAY + ahead * DAY));

/**
 * The time Zaplanowane shows. A one-off keeps its own, also once past. A repeating one keeps today's until the day ends,
 * so a late start is still today's; once started today (`startedAt`), it is the next one.
 */
export function plannedNext({ at, repeat }: { at: string; repeat: PlannedRepeat | null }, now: Date, startedAt?: string | null): Date | null {
  if (!repeat) return Number.isNaN(Date.parse(at)) ? null : new Date(at);
  const today = warsawDay(now);
  return plannedTime(at, repeat, startedAt && Date.parse(startedAt) >= today.getTime() ? warsawDay(now, 1) : today);
}
