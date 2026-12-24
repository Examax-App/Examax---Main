/** Pictures with their joiners and skin tones, flags and keycaps; not the arrows, ticks and signs a lesson uses. */
const EMOJI = /[ \t]?(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)|\uFE0F?\u20E3/gu;
const SIGNS = /[©®™↔↕↖-↙▪▫▶◀◻◼✔✖☑]/u;

/** A tutor's words without emoji (AI2 item 1): the instructions say none, and this is the floor. */
export const withoutEmoji = (text: string) => text.replace(EMOJI, (found) => (SIGNS.test(found) && !found.includes("\uFE0F") ? found : ""));
