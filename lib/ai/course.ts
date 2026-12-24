/*
 * A course (AI-core item 6, AI-TEACH item 3): what the model writes is the order and the words; which CKE tasks each
 * step has is decided here, on the server, when the course is proposed, and kept with it as ids. So no task comes twice,
 * the course is the same on every device, and the number of steps is what the bank holds: every step, the mixed one at
 * the end included, has at least three tasks no other step has.
 *
 * Pure: the rows come from course.server.ts, and the mock suite proves the rules on made-up ones.
 */

import { withoutEmoji } from "@/lib/ai/emoji";

export type CourseStep = {
  title: string;
  /** What the step explains, for the step's own explanation. */
  about: string;
  /** The topic its tasks are tagged with, when it is narrower than the course's: the step promises tasks on it, never on a skill. */
  name?: string;
  tasks: string[];
  /** The last step: tasks from the whole topic. */
  mixed?: true;
};

export type Course = {
  title: string;
  subject: "math" | "polish" | "english";
  exam: "e8" | "matura";
  level: "basic" | "extended" | null;
  topic: { key: string; name: string };
  steps: CourseStep[];
};

export const MIN_TASKS = 3;
export const MAX_TASKS = 5;
export const MAX_STEPS = 5;
/** In bytes, as the database counts the row they are kept in (4,096): a Polish letter is two. */
export const TITLE_BYTES = 70;
export const ABOUT_BYTES = 130;

export const MIXED = { title: "Zadania z całego tematu", about: "Podsumowanie: jak rozpoznać, której metody użyć, i na co uważać na egzaminie." };

export type PoolTask = { id: string; difficulty: string | null; /** Mainly about the pool's topic. */ main: boolean; /** Already answered by the student. */ seen: boolean; year: number };
export type Pool = { key: string; name: string; tasks: PoolTask[] };

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** A title or line as the app shows it: one line, no Markdown marks or quotes JSON would escape, at most `max` bytes, cut on a word. */
export function tidy(text: string, max: number) {
  const line = withoutEmoji(text).replace(/[*_`#"\\]/g, "").replace(/\s+/g, " ").trim().replace(/[.,;:]+$/, "");
  if (bytes(line) <= max) return line;
  let cut = line;
  while (bytes(cut) > max - 3) cut = cut.slice(0, -1);
  return `${(cut.lastIndexOf(" ") > cut.length / 2 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).replace(/[\s.,;:]+$/, "")}…`;
}

/** The words after a comma that go on with the same thing, so a line never ends before them. */
const GOES_ON = /^(któr|że|żeby|bo|gdzie|gdy|jeśli|czyli|a |i |oraz )/i;

/** A step's description: one whole sentence, shortened between its parts, never broken off with "…". */
export function wholeLine(text: string, max: number) {
  const line = tidy(text, Infinity);
  if (bytes(line) <= max) return line;
  const ends: number[] = [];
  let depth = 0;
  for (let at = 0; at < line.length; at++) {
    if (line[at] === "(") depth += 1;
    else if (line[at] === ")") depth -= 1;
    else if (!depth && /[.,;:]/.test(line[at]) && line[at + 1] === " " && !GOES_ON.test(line.slice(at + 2))) ends.push(at);
  }
  const end = ends.findLast((at) => bytes(line.slice(0, at)) <= max);
  if (end) return line.slice(0, end);
  let cut = line;
  while (bytes(cut) > max) cut = cut.slice(0, -1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).replace(/(\s(i|a|w|z|na|do|o|od|oraz|ze|we|jak|który|która|które))+$/i, "").replace(/[\s.,;:(]+$/, "");
}

/** The model's own "Zadania z całego tematu" or "Powtórka": the app's last step already is that. */
const CLOSING = /^(podsumowanie|powtórka|powtórzenie|sprawdzian)(\s|$)|^(zadania|testy?|ćwiczenia) (z|na) (całego|całości|cały|koniec)/i;

const LEVELS = ["easy", "medium", "hard"];
const ease = (task: PoolTask) => (LEVELS.includes(task.difficulty ?? "") ? LEVELS.indexOf(task.difficulty!) : 1);

/** Tasks mainly on the topic first, then ones not answered yet, then the newest papers. */
const byWorth = (a: PoolTask, b: PoolTask) => Number(b.main) - Number(a.main) || Number(a.seen) - Number(b.seen) || b.year - a.year || a.id.localeCompare(b.id);

type Wanted = { title: string; about: string; pool: Pool };

/** One try at `taught` steps and the mixed one; null when a step would have fewer than three tasks. */
function deal(wanted: Wanted[], whole: Pool, withMixed: boolean): CourseStep[] | null {
  const used = new Set<string>();
  const slots = [...wanted.map((step, at) => ({ at, pool: step.pool, tasks: [] as PoolTask[] })), ...(withMixed ? [{ at: wanted.length, pool: whole, tasks: [] as PoolTask[] }] : [])];
  const take = (slot: (typeof slots)[number], mainly = false) => {
    const next = slot.pool.tasks.find((task) => !used.has(task.id) && (!mainly || task.main));
    if (!next) return false;
    used.add(next.id);
    slot.tasks.push(next);
    return true;
  };
  // The narrowest pools choose first, so a wide step never takes what a narrow one needs.
  const order = [...slots].sort((a, b) => a.pool.tasks.length - b.pool.tasks.length || a.at - b.at);
  for (const slot of order) for (let n = 0; n < MIN_TASKS; n++) if (!take(slot)) return null;
  // Past the three, only tasks mainly on the topic: one that merely touches it isn't worth making a step longer. A course of
  // one step is all the topic has.
  for (let n = MIN_TASKS; n < MAX_TASKS; n++) for (const slot of order) take(slot, slots.length > 1);
  // Steps that share a pool get easier tasks earlier.
  for (const key of new Set(wanted.map((step) => step.pool.key))) {
    const same = slots.filter((slot) => slot.at < wanted.length && slot.pool.key === key);
    const all = same.flatMap((slot) => slot.tasks).sort((a, b) => ease(a) - ease(b));
    for (const slot of same) slot.tasks = all.splice(0, slot.tasks.length);
  }
  return slots.map((slot) => ({
    title: tidy(wanted[slot.at]?.title ?? MIXED.title, TITLE_BYTES),
    about: wholeLine(wanted[slot.at]?.about ?? MIXED.about, ABOUT_BYTES),
    ...(slot.pool.key === whole.key ? {} : { name: slot.pool.name }),
    tasks: slot.tasks.sort((a, b) => ease(a) - ease(b)).map((task) => task.id),
    ...(slot.at === wanted.length ? { mixed: true as const } : {}),
  }));
}

/**
 * The course's steps with their tasks; null when the whole topic has fewer than three. A step the bank has no room for
 * is folded into the last one kept, so what the model planned to explain is still explained.
 */
export function layOut(planned: Array<{ title: string; about: string; key?: string }>, pools: Map<string, Pool>, topicKey: string): CourseStep[] | null {
  const ready = new Map([...pools].map(([key, pool]) => [key, { ...pool, tasks: [...pool.tasks].sort(byWorth) }]));
  const whole = ready.get(topicKey);
  if (!whole || whole.tasks.length < MIN_TASKS || !planned.length) return null;
  // A step on a topic of its own keeps it only when that topic has enough tasks; otherwise it practises the whole topic.
  const taughtOnes = planned.filter((step) => !CLOSING.test(step.title.trim()));
  const wanted = (taughtOnes.length ? taughtOnes : planned).map((step) => ({ title: step.title, about: step.about, pool: (step.key && (ready.get(step.key)?.tasks.length ?? 0) >= MIN_TASKS ? ready.get(step.key)! : whole) }));
  const fold = (count: number) => {
    const kept = wanted.slice(0, count);
    const rest = wanted.slice(count).map((step) => tidy(step.title, TITLE_BYTES));
    if (!rest.length) return kept;
    const last = kept[count - 1];
    // "Także „Działania” i „Wyłączanie czynnika”.": whole names only; the ones with no room are "reszta tematu".
    const also = (names: number) => {
      const said = [...rest.slice(0, names).map((title) => `„${title}”`), ...(names < rest.length ? ["reszta tematu"] : [])];
      return `Także ${said.length > 1 ? `${said.slice(0, -1).join(", ")} i ${said.at(-1)}` : said[0]}`;
    };
    let names = rest.length;
    while (names > 0 && bytes(also(names)) > ABOUT_BYTES) names -= 1;
    const own = `${wholeLine(last.about, ABOUT_BYTES)}. ${also(names)}`;
    return [...kept.slice(0, -1), { ...last, about: bytes(own) <= ABOUT_BYTES ? own : also(names) }];
  };
  for (let taught = Math.min(wanted.length, MAX_STEPS - 1); taught >= 1; taught--) {
    const steps = deal(fold(taught), whole, true);
    if (steps) return steps;
  }
  return deal(fold(1), whole, false);
}

/** How a step's training is marked in the history ("Kurs „Pierwiastki”"): with its tasks, that is how its progress is read. */
export const courseReason = (course: Pick<Course, "title">) => `Kurs „${course.title}”`;

/** The ids a session needs to be this step's: what an opened step keeps in the message's attachments. */
export const stepRef = (messageId: string, step: number) => `${messageId}:${step}`;
