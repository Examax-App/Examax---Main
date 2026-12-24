/*
 * What Examax sends, and where each notice's setting lives (user_settings.notifications, by the same key as Ustawienia ›
 * Powiadomienia). docs/database/SCHEMA.md §4d. Only these send: the rest of the screen's rows are Supabase Auth's own
 * mails (Weryfikacja konta, Zmiana hasła) or hidden until the event exists.
 */

export type NotifyCategory = "practice" | "progress" | "reminders" | "features" | "announcements";

export const NOTIFY_CATEGORIES: NotifyCategory[] = ["practice", "progress", "reminders", "features", "announcements"];

/** The setting a mail's unsubscribe link turns off, in words for its confirmation. */
export const CATEGORY_LABEL: Record<NotifyCategory, string> = {
  practice: "Ukończony trening",
  progress: "Postępy",
  reminders: "Przypomnienia o nauce",
  features: "Nowe funkcje",
  announcements: "Ogłoszenia",
};

/**
 * One notice, as every channel carries it: a title, one short line, where it leads. Never a name or an e-mail address.
 * `email` is how its e-mail reads when that differs (brief N3): a heading, one line, the button, and at most a few
 * label/value rows (the weekly summary). Push and the inbox use the title and body only.
 */
export type Notice = { title: string; body: string; href: string; email?: NoticeEmail };
export type NoticeEmail = { heading: string; line: string; button: string; rows?: Array<[label: string, value: string]> };

/**
 * Each category's channels before the student changes them: the settings screen shows these, and the sender uses them
 * for a key the student's settings don't have yet, so a switch that looks on really sends (lib/dashboard/store.ts).
 */
/* The user's defaults of 8 Dec 2026 (brief N1); news e-mails (features, announcements) off since 23 Dec 2026. A push switch that is on delivers only once this browser has allowed
 * notifications (the existing prompt); an account's saved choices always win, and only a missing key follows these. */
export const NOTIFY_DEFAULTS: Record<NotifyCategory, { email: boolean; push: boolean }> = {
  practice: { email: false, push: true },
  progress: { email: false, push: false },
  reminders: { email: true, push: true },
  features: { email: false, push: false },
  announcements: { email: false, push: false },
};

/** Switches Settings › Powiadomienia no longer has (E9b): dropped from a saved copy and from the server's JSON as it is read. */
export const RETIRED_NOTIFICATION_KEYS: readonly string[] = ["login", "password", "roadmap", "routines"];
