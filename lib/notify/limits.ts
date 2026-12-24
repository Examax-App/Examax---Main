import type { NotifyCategory } from "@/lib/notify/categories";

/*
 * How much Examax may send (brief N2, 8 Dec 2026), in one place. Resend's free plan is about 100 e-mails a day and
 * 3,000 a month, and Supabase Auth's sign-in mails may share it: one busy student must never use it up, and sign-in
 * mails must keep room. Above a limit a notice is skipped silently (logged with counts or ids only); a
 * reminder or a weekly summary may still get its turn in a later run inside its hours, never after them.
 */

export const NOTIFY_LIMITS = {
  /** Ukończony trening, per student. */
  practice: { emailPerHour: 1, emailPerWarsawDay: 3, pushEveryMinutes: 15 },
  /** All notice e-mails together in one Europe/Warsaw day; NOTIFY_DAILY_EMAIL_LIMIT overrides it. Push isn't counted. */
  dailyEmailCeiling: 80,
  /** The same for one Europe/Warsaw calendar month; NOTIFY_MONTHLY_EMAIL_LIMIT overrides it (NOTIFY, 23 Dec 2026). */
  monthlyEmailCeiling: 2400,
  /** How often a send that failed for a moment is tried again, in later runs inside the notice's hours. */
  retries: 3,
  /**
   * Where each category stops as the day's e-mails fill up, as a share of the ceiling: the weekly summary first, then a
   * finished training, then features and announcements; reminders last, at the ceiling itself.
   */
  stopAt: { progress: 0.7, practice: 0.8, features: 0.9, announcements: 0.9, reminders: 1 } satisfies Record<NotifyCategory, number>,
};

const positive = (raw: string | undefined, otherwise: number) => {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : otherwise;
};

/** The day's e-mail ceiling: the server setting NOTIFY_DAILY_EMAIL_LIMIT when it is a positive whole number, else 80. */
export const dailyEmailCeiling = (raw: string | undefined = process.env.NOTIFY_DAILY_EMAIL_LIMIT) => positive(raw, NOTIFY_LIMITS.dailyEmailCeiling);
/** The month's: NOTIFY_MONTHLY_EMAIL_LIMIT, else 2,400. */
export const monthlyEmailCeiling = (raw: string | undefined = process.env.NOTIFY_MONTHLY_EMAIL_LIMIT) => positive(raw, NOTIFY_LIMITS.monthlyEmailCeiling);

/** How many of a ceiling's notice e-mails (the day's or the month's) a category may still use, given how many went out. */
export function emailsLeftToday(category: NotifyCategory, sentToday: number, ceiling: number) {
  return Math.max(0, Math.floor(ceiling * NOTIFY_LIMITS.stopAt[category]) - sentToday);
}
