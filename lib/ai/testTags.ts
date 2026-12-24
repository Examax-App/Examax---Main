/*
 * "Tryb testowy AI" (development only): the hashtags that pick a written reply (testModel.server.ts), as the route and
 * the composer both read them. In test mode a known tag is a command: it is taken off before anything is shown or
 * saved. Outside it, and for an unknown one, a hashtag is ordinary text. Callers check NODE_ENV themselves, so nothing
 * of this reaches the production bundle.
 */

/**
 * In development the scripted model answers unless this browser asked for the real, paid one (PAY10 item 0, 22 Dec 2026):
 * a session cookie, gone when the browser closes, whose value is the moment it stops counting, an hour at most. The
 * server reads that moment itself, so a forgotten switch or a restored browser session never keeps on paying.
 */
export const REAL_COOKIE = "examax-ai-real";
export const REAL_FOR_MS = 60 * 60_000;

/** Until when the real model was asked for, from a cookie header or `document.cookie`; 0 when it wasn't, or it is over. */
export function realUntil(cookies: string, now = Date.now()) {
  const until = Number(new RegExp(`(?:^|;\\s*)${REAL_COOKIE}=(\\d{13})(?:;|$)`).exec(cookies)?.[1] ?? 0);
  return until > now && until <= now + REAL_FOR_MS ? until : 0;
}

/** Whether the scripted model answers. Only in development: anywhere else the cookie means nothing. */
export const scriptedModel = (cookies: string, env: string | undefined = process.env.NODE_ENV, now = Date.now()) => env === "development" && !realUntil(cookies, now);

export const SCENARIOS = ["approve", "permission", "random", "bad", "inappropriate", "limit", "limit-context", "limit-month", "memory", "tool", "roadmap", "several", "asks", "fail", "course", "simulation", "math", "graph", "long", "empty", "slow"] as const;
export type Tag = (typeof SCENARIOS)[number];
const isTag = (tag: string | undefined): tag is Tag => SCENARIOS.includes(tag as Tag);

/** Whether this browser is in test mode: always in development, unless the dev panel's switch asked for the real model. */
export const testModeOn = () => typeof document !== "undefined" && scriptedModel(document.cookie);

/** The tag a message carries and the message without it; a tag alone stands for a short question. */
export function takeTag(message: string): { tag: Tag | null; message: string } {
  const match = /(^|\s)#([a-z]+(?:-[a-z]+)?)(?![\p{L}\d_-])/iu.exec(message);
  const tag = match?.[2].toLowerCase();
  if (!match || !isTag(tag)) return { tag: null, message };
  const rest = `${message.slice(0, match.index)}${message.slice(match.index + match[0].length)}`.replace(/\s{2,}/g, " ").trim();
  return { tag, message: rest || "Pomóż mi, proszę." };
}

/** The tags that fit what is being typed at the end of the field ("#li" → limit…); null when no tag is being typed. */
export function tagsFor(value: string): { typed: string; tags: Tag[] } | null {
  const match = /(?:^|\s)#([a-z-]*)$/i.exec(value);
  if (!match) return null;
  const typed = match[1].toLowerCase();
  const tags = SCENARIOS.filter((tag) => tag.startsWith(typed));
  return tags.length ? { typed, tags } : null;
}
