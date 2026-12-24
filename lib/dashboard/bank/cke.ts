import type { AssetDTO, RevealDTO, TaskDTO } from "@/lib/dashboard/data/contract";
import type { Question } from "@/lib/dashboard/bank/types";
import type { SubjectId } from "@/lib/dashboard/types";
import { OTHER_CHAPTER, TOPICS, chapterFor } from "@/lib/dashboard/curriculum";

/*
 * CKE tasks from the bank (development: examax-dev through the dev routes) as
 * the dashboard's own `Question`s, so every view draws them through the
 * templates it already has (Question.tsx, SessionView, Results, Report):
 *
 *   closed_single        → choice
 *   closed_multi         → choice, more than one row ("AC")
 *   true_false, match    → choice per part: its statement or gap label, then
 *                          the same option rows ("P;F;P", "E;D;C;F;A")
 *   numeric              → numeric ("2; 5")
 *   open_short/open_long → open, never auto-graded: awaiting CKE marking
 *
 * Before an answer a task carries no key: `answer` stays empty until the
 * attempt's reveal (or the hand-in's) arrives and fills it, with CKE's
 * criteria and Examax's explanation. The registry keeps, per session and task,
 * the bank's session task, so the data source can send the attempt to the
 * bank's ids. It lives in this browser (development).
 */

export type CkePart = { label: string; statement?: string; options: Array<{ letter: string; text?: string }> };
export type CkeInfo = {
  type: TaskDTO["type"];
  sessionId: string;
  sessionTaskId: string;
  number: string;
  source: TaskDTO["source"];
  /** Figures by their position in the Markdown (`asset:N`); a group's own figures from 101. */
  figures: Array<AssetDTO & { position: number }>;
  /** Partial marks from CKE's key, per number of right parts. */
  partial?: Array<{ min_correct: number; points: number }>;
  reveal?: RevealDTO;
  /**
   * The task as the arkusz prints it, in order: the group's shared material, the task's own text, a long option
   * list, and `notesMd`, the footnotes to the options' own fragments, printed after them.
   */
  sheet: { introMd: string; contentMd: string; listedMd: string; notesMd: string };
  /** An answer form of labelled lines the arkusz prints without dots ("Rozstrzygnięcie:", "Uzasadnienie:"): one field each. */
  fields: string[] | null;
  /**
   * The printed blanks ("……", "____") the answer goes into, when the answer form (answer_spec "blanks") maps onto
   * them: `contentMd` with each such blank marked `⟦g:N⟧`, N the blank's place in the answer form. Null when the
   * answer is one field under the task.
   */
  gaps: { contentMd: string; labels: Array<string | null> } | null;
};

/** A footnote block: every line starts with a superscript number ("¹ Krom wszego – bez żadnego."). */
export const isFootnote = (block: string) => block.split("\n").every((line) => /^[¹²³⁴⁵⁶⁷⁸⁹⁰]+\s/.test(line.trim()));
const marks = (text: string) => new Set(text.match(/[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g) ?? []);

/** The task's text without the footnotes that annotate only its options, and those footnotes, to follow the options. */
function optionNotes(md: string, choices: TaskDTO["choices"]) {
  const blocks = md.split(/\n{2,}/);
  const inText = marks(blocks.filter((block) => !isFootnote(block)).join("\n"));
  const inChoices = marks((choices ?? []).map((choice) => choice.md).join("\n"));
  const moved = blocks.filter((block) => isFootnote(block) && [...marks(block)].every((mark) => inChoices.has(mark) && !inText.has(mark)));
  return { contentMd: blocks.filter((block) => !moved.includes(block)).join("\n\n"), notesMd: moved.join("\n\n") };
}

/** A printed blank: a run of ellipses, underscores or dots. */
const GAP = /…{2,}|_{4,}|\.{4,}/g;

/**
 * The answer form's blanks placed on the printed ones. As many printed blanks as the form has: in order. Fewer in
 * the form (one sub-item of a shared text, "5.4."): each by the bold label printed just before it, the others stay
 * printed. Anything else stays one field under the task.
 */
function gapsOf(md: string, spec: TaskDTO["answerSpec"]): CkeInfo["gaps"] {
  const blanks = spec?.form === "blanks" ? (spec.blanks ?? []).map((blank) => ({ label: labelOf(blank.label) })) : [];
  const found = [...md.matchAll(GAP)];
  if (blanks.length && !found.length) return tableGaps(md, blanks);
  if (!blanks.length || !found.length) return null;
  let place: Array<number | null>;
  if (found.length === blanks.length) place = found.map((_, index) => index);
  else if (blanks.every((blank) => blank.label)) {
    place = found.map((match) => {
      const before = md.slice(0, match.index).trimEnd();
      const at = blanks.findIndex((blank) => before.endsWith(`**${blank.label}**`));
      return at >= 0 ? at : null;
    });
    if (blanks.some((_, index) => place.filter((at) => at === index).length !== 1)) return null;
  } else return null;
  let out = "";
  let from = 0;
  found.forEach((match, index) => {
    out += md.slice(from, match.index) + (place[index] === null ? match[0] : `⟦g:${place[index]}⟧`);
    from = match.index + match[0].length;
  });
  return { contentMd: out + md.slice(from), labels: blanks.map((blank) => blank.label) };
}

type Entry = { task: TaskDTO; subject: SubjectId; sessionId: string; reveal?: RevealDTO; /** Hints the student opened before answering (get_hint). */ hints?: string[]; /** When it was taken up here; 0 for one restored beside another session's. */ at?: number };

const STORE_KEY = "examax:cke:v1";
const SLOTS_KEY = "examax:cke:slots:v1";
export const GROUP_OFFSET = 100;
/*
 * One record per session and task (24 Dec 2026): the same CKE task can be in an open practice and in an exam at once, each
 * with its own row in the bank, its own hints and its own solution. Kept per task alone, the newer session took the task
 * over, and an answer in the older one went to the newer one's row.
 */
const ENTRIES = new Map<string, Entry>();
/**
 * A task of a bank session not yet shown in that session (brief L, 9 Dec 2026): the practice fetches it, and the
 * bank counts it, when the student reaches it. Dropped once delivered.
 */
type Slot = { sessionId: string; sessionTaskId: string; subject: SubjectId; /** The task's points, from the hand-in's results: an unreached task still scores 0 of them. */ maxPoints?: number; at?: number };
const SLOTS = new Map<string, Slot>();
const BUILT = new Map<string, Question>();
/**
 * What a list still needs of a task whose finished session is no longer kept here: its points and its topic, once per
 * task, so an older training keeps its result and its name without its texts (they are read again when it is opened).
 */
const FACTS_KEY = "examax:cke:facts:v1";
type Facts = { points: number; subject: SubjectId; topicKeys: string[] };
const FACTS = new Map<string, Facts>();
/**
 * How much of the finished sessions this browser keeps, in characters (24 Dec 2026): about eight trainings. Every one kept
 * was 3.6 million at 60 sessions, near the browser's limit, and each save took 26 ms (107 on a slow phone).
 */
const FINISHED_ROOM = 450_000;
let openSessions: () => Set<string> = () => new Set();
/** The store says which bank sessions are still open: those are always kept. */
export function keepOpenSessions(read: () => Set<string>) {
  openSessions = read;
}
/** The sessions each task is known in. */
const SESSIONS = new Map<string, Set<string>>();
let loaded = false;

const keyOf = (sessionId: string, taskId: string) => `${sessionId}:${taskId}`;
const know = (sessionId: string, taskId: string) => {
  const sessions = SESSIONS.get(taskId);
  if (sessions) sessions.add(sessionId);
  else SESSIONS.set(taskId, new Set([sessionId]));
};
const atOf = (key: string) => Math.max(ENTRIES.get(key)?.at ?? 0, SLOTS.get(key)?.at ?? 0);
/** The task's record: the named session's and no other's; with no session named, the newest one's. */
function recordKey(taskId: string, sessionId?: string): string | null {
  load();
  if (sessionId) return SESSIONS.get(taskId)?.has(sessionId) ? keyOf(sessionId, taskId) : null;
  let newest: string | null = null;
  for (const session of SESSIONS.get(taskId) ?? []) {
    const key = keyOf(session, taskId);
    if (newest === null || atOf(key) >= atOf(newest)) newest = key;
  }
  return newest;
}

/** What this browser keeps now, whichever tab wrote it. */
function kept() {
  const read = <T extends { sessionId: string }>(key: string) => {
    try {
      const rows = JSON.parse(window.localStorage.getItem(key) ?? "[]") as Array<[string, T]>;
      // Kept per task alone before 24 Dec 2026: each under its own session from now on.
      return new Map(rows.map(([id, value]) => [id.includes(":") ? id : keyOf(value.sessionId, id), value]));
    } catch {
      // A private window or cleared storage: the session's tasks are read again from the bank.
      return new Map<string, T>();
    }
  };
  return { entries: read<Entry>(STORE_KEY), slots: read<Slot>(SLOTS_KEY) };
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  for (const [id, facts] of keptFacts()) FACTS.set(id, facts);
  const { entries, slots } = kept();
  for (const [key, entry] of entries) ENTRIES.set(key, entry);
  for (const [key, slot] of slots) SLOTS.set(key, slot);
  for (const key of [...entries.keys(), ...slots.keys()]) know(key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1));
}

function keptFacts(): Array<[string, Facts]> {
  try {
    return JSON.parse(window.localStorage.getItem(FACTS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

/** The records changed here and not yet written. */
const unsaved = new Set<string>();
let together = 0;
/** Several sessions registered at once (a page of the history): written once, at the end. */
export function saveTogether<T>(register: () => T): T {
  together += 1;
  try {
    return register();
  } finally {
    together -= 1;
    if (!together && unsaved.size) save();
  }
}

/** The sessions that stay in the browser: the open ones, the newest, and the most recent finished ones there is room for. */
function trim(entries: Map<string, Entry>, slots: Map<string, Slot>) {
  const sessions = new Map<string, { at: number; size: number; rows: string[] }>();
  const of = (id: string, at = 0) => {
    const session = sessions.get(id) ?? { at: 0, size: 0, rows: [] };
    session.at = Math.max(session.at, at);
    sessions.set(id, session);
    return session;
  };
  for (const record of entries) {
    const session = of(record[1].sessionId, record[1].at);
    const row = JSON.stringify(record);
    session.rows.push(row);
    session.size += row.length;
  }
  for (const [, slot] of slots) of(slot.sessionId, slot.at);
  const open = openSessions();
  const newest = [...sessions].sort((a, b) => b[1].at - a[1].at);
  let room = FINISHED_ROOM;
  const gone = new Set<string>();
  const rows: string[] = [];
  newest.forEach(([id, session], index) => {
    if (index > 0 && !open.has(id) && session.size > room) return void gone.add(id);
    if (!open.has(id)) room -= session.size;
    rows.push(...session.rows);
  });
  const facts = new Map(gone.size ? keptFacts() : []);
  const known = facts.size;
  for (const [key, entry] of entries) {
    if (!gone.has(entry.sessionId)) continue;
    entries.delete(key);
    const { id, maxPoints: points, topicKeys } = entry.task;
    if (!facts.has(id)) facts.set(id, { points, subject: entry.subject, topicKeys });
  }
  for (const [key, slot] of slots) {
    if (!gone.has(slot.sessionId)) continue;
    slots.delete(key);
    const id = key.slice(key.indexOf(":") + 1);
    if (!facts.has(id) && slot.maxPoints !== undefined) facts.set(id, { points: slot.maxPoints, subject: slot.subject, topicKeys: [] });
  }
  return { entries: `[${rows.join(",")}]`, facts: facts.size > known ? facts : null };
}

/**
 * Writes the named records into what the browser keeps, and only them: another tab writes the same keys, and a tab that
 * wrote its whole copy wiped the exam started in the other one (23 Dec 2026).
 */
function save(...keys: string[]) {
  if (typeof window === "undefined") return;
  for (const key of keys) unsaved.add(key);
  if (together) return;
  const { entries, slots } = kept();
  for (const key of unsaved) {
    const entry = ENTRIES.get(key);
    const slot = SLOTS.get(key);
    if (entry) entries.set(key, entry);
    else entries.delete(key);
    if (slot) slots.set(key, slot);
    else slots.delete(key);
  }
  try {
    const { entries: rows, facts } = trim(entries, slots);
    for (const [id, fact] of facts ?? []) FACTS.set(id, fact);
    if (facts) window.localStorage.setItem(FACTS_KEY, JSON.stringify([...facts]));
    window.localStorage.setItem(STORE_KEY, rows);
    window.localStorage.setItem(SLOTS_KEY, JSON.stringify([...slots]));
    unsaved.clear();
  } catch {
    // Kept in memory for this page.
  }
}

/** A printed label, or null: some tasks carry a single space for one. */
export const labelOf = (label: string | null | undefined) => (label?.trim() ? label : null);

/**
 * A bank session's tasks, as the practice's questions from now on. `keep` (a restore of past sessions, H1): beside a
 * session this browser already holds the task for, it never counts as the newest.
 */
export function registerSession(sessionId: string, subject: SubjectId, tasks: TaskDTO[], { keep = false }: { keep?: boolean } = {}) {
  load();
  const keys = tasks.map((task) => {
    const key = keyOf(sessionId, task.id);
    const previous = ENTRIES.get(key);
    const at = !keep ? Date.now() : SESSIONS.has(task.id) ? atOf(key) : 1;
    ENTRIES.set(key, { task, subject, sessionId, reveal: previous?.reveal, hints: previous?.hints, at });
    BUILT.delete(key);
    SLOTS.delete(key);
    know(sessionId, task.id);
    return key;
  });
  save(...keys);
}

/** A bank session's rows in order, before they are shown: each is fetched when the student reaches it. */
export function registerOrder(sessionId: string, subject: SubjectId, order: Array<{ id: string; sessionTaskId: string }>, { keep = false }: { keep?: boolean } = {}) {
  load();
  const keys = order.flatMap((slot) => {
    const key = keyOf(sessionId, slot.id);
    if (ENTRIES.has(key)) return [];
    const at = !keep ? Date.now() : SESSIONS.has(slot.id) ? atOf(key) : 1;
    SLOTS.set(key, { sessionId, sessionTaskId: slot.sessionTaskId, subject, maxPoints: SLOTS.get(key)?.maxPoints, at });
    know(sessionId, slot.id);
    return [key];
  });
  save(...keys);
}

/** The points of a task never reached in its session, once the hand-in has said them (finish_session's max_points). */
export function setUnreachedPoints(id: string, sessionId: string, points: number) {
  load();
  const slot = SLOTS.get(keyOf(sessionId, id));
  if (!slot) return;
  slot.maxPoints = points;
  save(keyOf(sessionId, id));
}
/** What a task never reached is worth (the same in every session); null when it isn't one, or the hand-in hasn't said yet. */
export function unreachedPoints(id: string): number | null {
  load();
  for (const session of SESSIONS.get(id) ?? []) {
    const points = SLOTS.get(keyOf(session, id))?.maxPoints;
    if (points !== undefined) return points;
  }
  return null;
}

/** Whether this task still has to be fetched from this session before it is shown: one another session holds isn't here yet. */
export function awaitingFetch(id: string, sessionId?: string) {
  const key = recordKey(id, sessionId);
  return key ? SLOTS.has(key) : !!sessionId && isCkeTask(id);
}
/** The subject of a task known to the bank, shown or not. */
export function ckeSubjectOf(id: string): SubjectId | null {
  const key = recordKey(id);
  return key ? (SLOTS.get(key)?.subject ?? ENTRIES.get(key)?.subject ?? null) : null;
}

/** CKE's key and the explanation, once the bank has revealed them for this task in this session. */
export function applyReveal(taskId: string, sessionId: string, reveal: RevealDTO | null) {
  load();
  const key = keyOf(sessionId, taskId);
  const entry = ENTRIES.get(key);
  if (!entry || !reveal) return;
  entry.reveal = reveal;
  BUILT.delete(key);
  save(key);
}

/** A hint the bank gave for this task in this session (get_hint), kept for the session view to show. */
export function addHint(taskId: string, sessionId: string, n: number, text: string) {
  load();
  const key = keyOf(sessionId, taskId);
  const entry = ENTRIES.get(key);
  if (!entry) return;
  const hints = [...(entry.hints ?? [])];
  hints[n - 1] = text;
  entry.hints = hints;
  BUILT.delete(key);
  save(key);
}

export const isCkeTask = (id: string) => (load(), SESSIONS.has(id) || FACTS.has(id));

export type TaskSummary = Pick<Question, "id" | "points" | "subject" | "topicId" | "topicName" | "concept">;
/** A task this browser no longer has the text of, as a result counts it; null when it was never here. */
export function summaryOf(id: string): TaskSummary | null {
  load();
  const facts = FACTS.get(id);
  if (!facts) return null;
  const topic = topicOf(facts.topicKeys);
  return { id, points: facts.points, subject: facts.subject, topicId: topic?.id ?? facts.topicKeys[0] ?? "", topicName: topic?.name ?? facts.topicKeys.map(chapterFor).find((chapter) => chapter)?.name ?? OTHER_CHAPTER, concept: "" };
}

type BankIds = { sessionId: string; sessionTaskId: string };
/** The bank's session and session task behind a question: in the named session, or (none named) the newest one's. */
export function bankIdsOf(taskId: string, sessionId?: string): BankIds | null {
  const key = recordKey(taskId, sessionId);
  if (!key) return null;
  const slot = SLOTS.get(key);
  if (slot) return { sessionId: slot.sessionId, sessionTaskId: slot.sessionTaskId };
  const entry = ENTRIES.get(key);
  return entry?.task.sessionTaskId ? { sessionId: entry.sessionId, sessionTaskId: entry.task.sessionTaskId } : null;
}

type Owner = { bankSessionId?: string; sessionTasks?: Record<string, string> };
/**
 * The bank's row for a task of a known practice or exam: its own record first, then the registry's for its session.
 * Never another session's; only a practice that doesn't know its session goes by the newest.
 */
export function rowOf(owner: Owner, taskId: string): BankIds | null {
  const own = owner.sessionTasks?.[taskId];
  if (owner.bankSessionId && own) return { sessionId: owner.bankSessionId, sessionTaskId: own };
  return bankIdsOf(taskId, owner.bankSessionId);
}

/** The newest session that holds all of these tasks, with each one's row: what a practice just started keeps as its own. */
export function sessionHolding(taskIds: string[]): { bankSessionId: string; sessionTasks: Record<string, string> } | null {
  load();
  let found: string | null = null;
  let at = -1;
  for (const session of SESSIONS.get(taskIds[0] ?? "") ?? []) {
    const since = atOf(keyOf(session, taskIds[0]));
    if (since >= at && taskIds.every((id) => bankIdsOf(id, session))) [found, at] = [session, since];
  }
  return found ? { bankSessionId: found, sessionTasks: Object.fromEntries(taskIds.map((id) => [id, bankIdsOf(id, found!)!.sessionTaskId])) } : null;
}

/** The `asset:N` numbering inside one task: its own figures as printed, its group's moved past 100. */
const groupMd = (md: string) => md.replace(/\(asset:(\d+)\)/g, (_, n: string) => `(asset:${GROUP_OFFSET + Number(n)})`);

/** The expected answer in the app's own encoding, from CKE's key. */
function answerOf(type: TaskDTO["type"], key: Record<string, unknown> | undefined): string {
  if (!key) return "";
  if (type === "closed_single") return String(key.choice ?? "");
  if (type === "closed_multi") return ((key.choices as string[]) ?? []).join("");
  if (type === "true_false") return ((key.statements as boolean[]) ?? []).map((truth) => (truth ? "P" : "F")).join(";");
  if (type === "match") return ((key.gaps as string[]) ?? []).join(";");
  if (type === "numeric") return ((key.values as number[]) ?? []).map((value) => String(value).replace(".", ",")).join("; ");
  return typeof key.model === "string" ? key.model : "";
}

/**
 * A match task's options printed in their answer rows, as the arkusz prints them: every option when all are short
 * (E8's words and numbers), and any option only one gap offers ("A. Tak," / "B. Nie," then the reasons 1.–3.).
 * A long option several gaps share (headings matched to paragraphs) stays a letter; those are listed once.
 */
function rowOptions(task: TaskDTO): Set<string> {
  const gaps = task.answerSpec?.gaps ?? [];
  const short = (task.choices ?? []).every((choice) => choice.md.length <= 40);
  const uses = new Map<string, number>();
  for (const gap of gaps) for (const letter of gap.options) uses.set(letter, (uses.get(letter) ?? 0) + 1);
  return new Set((task.choices ?? []).map((choice) => choice.key).filter((key) => short || uses.get(key) === 1));
}

function partsOf(task: TaskDTO): CkePart[] | undefined {
  if (task.type === "true_false") return (task.choices ?? []).map((statement) => ({ label: `${statement.key}.`, statement: statement.md, options: [{ letter: "P", text: "Prawda" }, { letter: "F", text: "Fałsz" }] }));
  if (task.type === "match") {
    const byKey = new Map((task.choices ?? []).map((choice) => [choice.key, choice.md]));
    const inRow = rowOptions(task);
    return (task.answerSpec?.gaps ?? []).map((gap, index) => ({ label: labelOf(gap.label) ?? `${index + 1}.`, options: gap.options.map((letter) => ({ letter, text: inRow.has(letter) ? byKey.get(letter) : undefined })) }));
  }
  return undefined;
}

/**
 * A long task (a passage with gaps, a poster, two texts) as the session draws a sample task: the command,
 * printed in bold, is the step's heading; the passage goes to the data box. A short task stays whole.
 */
function splitContent(md: string) {
  // Measured without figures (their alt text isn't read on the page): a maths task with a diagram stays whole.
  if (md.replace(/!\[[^\]]*\]\(asset:\d+\)/g, "").length <= 600) return { prompt: md, passage: "" };
  const blocks = md.split(/\n{2,}/);
  const bold = (block: string) => /^\*\*[^]*\*\*$/.test(block.trim()) || /^<u>Uwaga:<\/u> \*\*/.test(block.trim());
  const command = blocks.filter(bold);
  if (!command.length || command.length === blocks.length) return { prompt: md, passage: "" };
  return { prompt: command.join("\n\n"), passage: blocks.filter((block) => !bold(block)).join("\n\n") };
}

/** Blanks that are a table's empty cells (Polish: "Uzupełnij tabelę"): each in the row its label opens. */
function tableGaps(md: string, blanks: Array<{ label: string | null }>): CkeInfo["gaps"] {
  let out = md;
  for (const [index, blank] of blanks.entries()) {
    if (!blank.label) return null;
    const lines = out.split("\n");
    const at = lines.findIndex((line) => line.startsWith("|") && line.slice(1).split("|")[0].trim() === blank.label && /\|\s*\|/.test(line.slice(1)));
    if (at < 0) return null;
    lines[at] = "|" + lines[at].slice(1).replace(/\|\s*\|/, `| ⟦g:${index}⟧ |`);
    out = lines.join("\n");
  }
  return { contentMd: out, labels: blanks.map((blank) => blank.label) };
}

/** The curriculum topics bank topic keys fall under, in their order, once each (a concept's key carries its topic's as a prefix). */
export function topicsOf(keys: string[]) {
  const out: Array<{ id: string; name: string }> = [];
  for (const key of keys) {
    for (let at = key; at.includes("."); at = at.slice(0, at.lastIndexOf("."))) {
      const topic = (TOPICS as Record<string, { id: string; name: string } | undefined>)[at];
      if (topic) {
        if (!out.some((seen) => seen.id === topic.id)) out.push(topic);
        break;
      }
    }
  }
  return out;
}

/** The first of them: the task's own topic. */
const topicOf = (keys: string[]) => topicsOf(keys)[0] ?? null;

function build(id: string, entry: Entry): Question {
  const { task, reveal } = entry;
  const intro = task.group?.introMd ? `${groupMd(task.group.introMd)}\n\n` : "";
  const parts = partsOf(task);
  // A match task's long options several gaps share (headings, sentences, texts) are listed once, in the data box, as the arkusz prints them.
  const inRow = task.type === "match" ? rowOptions(task) : null;
  const listed = inRow ? (task.choices ?? []).filter((choice) => !inRow.has(choice.key)).map((choice) => `**${choice.key}.** ${choice.md}`).join("\n") : "";
  const split = splitContent(task.contentMd);
  const open = task.type === "open_short" || task.type === "open_long";
  const own = optionNotes(task.contentMd, task.choices);
  // Inline blanks only where the field takes free text: an open answer, or a numeric one with one blank.
  const gaps = open || (task.type === "numeric" && (task.answerSpec?.blanks?.length ?? 0) === 1) ? gapsOf(own.contentMd, task.answerSpec) : null;
  const kind = task.type === "numeric" ? "numeric" : open ? "open" : "choice";
  const explanation = reveal;
  const cke: CkeInfo = {
    type: task.type,
    sessionId: entry.sessionId,
    sessionTaskId: task.sessionTaskId ?? "",
    number: task.number,
    source: task.source,
    figures: [...task.assets, ...(task.group?.assets ?? []).map((asset) => ({ ...asset, position: GROUP_OFFSET + asset.position }))],
    partial: (reveal?.answer.partial as CkeInfo["partial"]) ?? undefined,
    reveal,
    sheet: { introMd: intro.trim(), contentMd: own.contentMd, listedMd: listed, notesMd: own.notesMd },
    gaps,
    fields: open && !gaps && task.answerSpec?.form === "blanks" && (task.answerSpec.blanks?.length ?? 0) > 1 && task.answerSpec.blanks!.every((blank) => labelOf(blank.label)) ? task.answerSpec.blanks!.map((blank) => blank.label!) : null,
  };
  const hints = (explanation?.hints?.length ? explanation.hints : (entry.hints ?? [])).slice(0, 3);
  return {
    id,
    base: id,
    seed: 0,
    subject: entry.subject,
    topicId: topicOf(task.topicKeys)?.id ?? task.topicKeys[0] ?? "",
    // Every topic it is tagged with counts it, as user_topic_mastery does (5b item 6).
    ...(topicsOf(task.topicKeys).length > 1 ? { topicIds: topicsOf(task.topicKeys).map((topic) => topic.id) } : {}),
    topicName: topicOf(task.topicKeys)?.name ?? task.topicKeys.map(chapterFor).find((chapter) => chapter)?.name ?? OTHER_CHAPTER,
    concept: "",
    difficulty: task.difficulty === "easy" || task.difficulty === "medium" || task.difficulty === "hard" ? task.difficulty : "mixed",
    exams: [],
    points: task.maxPoints,
    prompt: split.prompt,
    // The shared texts (a group's introduction), a long task's own passage and a long option list go where a sample task keeps its texts: the data box under the task.
    data: intro || split.passage || listed ? [intro.trim(), split.passage, listed].filter(Boolean) : undefined,
    kind,
    choices: kind === "choice" && !parts ? (task.choices ?? []).map((choice) => choice.md) : undefined,
    parts,
    multi: task.type === "closed_multi" || undefined,
    answer: answerOf(task.type, reveal?.answer),
    criteria: open && reveal?.criteria ? reveal.criteria.filter((c) => c.points !== null).map((c) => ({ name: c.name, points: c.points ?? 0, miss: c.description })) : undefined,
    listening: task.listening?.audioUrl ? { transcript: "", lang: task.listening.lang, audioUrl: task.listening.audioUrl } : undefined,
    hints: [hints[0] ?? "", hints[1] ?? "", hints[2] ?? ""],
    solution: explanation?.steps ?? [],
    mistakes: explanation?.mistakes ?? [],
    optionMistakes: explanation?.optionMistakes,
    nextTime: explanation?.nextTimeMd ?? undefined,
    source: { kind: "cke", session: task.source?.ckeCode ?? task.source?.paperSlug ?? "", task: Number.parseInt(task.number, 10) || 0 },
    ai: "",
    cke,
  };
}

/** A registered CKE task as the app's Question, as the named session has it (none named: the newest); null for any other id. */
export function ckeQuestion(id: string, sessionId?: string): Question | null {
  const key = recordKey(id, sessionId);
  const entry = key ? ENTRIES.get(key) : undefined;
  if (!key || !entry) return null;
  const built = BUILT.get(key) ?? build(id, entry);
  BUILT.set(key, built);
  return built;
}
