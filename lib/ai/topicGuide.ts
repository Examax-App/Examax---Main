import { SUBJECT_DATA, TOPICS, slugify } from "@/lib/dashboard/curriculum";

/*
 * What the tutor may know about a topic (AI-TEACH item 1, 20 Dec 2026): curriculum and counts, the same for every
 * student. Never a task's text, key, solution, mistakes or first question: the student may not have done those tasks.
 * The rows come from topicGuide.server.ts; this file only decides what of them may be said.
 */

export type GuideSubject = keyof typeof SUBJECT_DATA;

/** One published CKE task on the topic, without its content. */
export type GuideTask = {
  id: string;
  type: string;
  difficulty: string | null;
  year: number;
  /** A yearly exam paper ("exam"), or CKE's collection or guide. */
  source: string;
  /** Whether the topic is what the task is mainly about. */
  main: boolean;
  /** The topic and concepts it is tagged with, by key. */
  keys: string[];
  idea: string | null;
  prerequisites: string[];
};
/**
 * A CKE requirement linked to those tasks. `here` of its `total` linked tasks are mainly about the topic; `section` says
 * the same of the whole section it stands in ("Ułamki"), null for a list without sections.
 */
export type GuideRequirement = { code: string; text: string; year: number; here: number; total: number; section: { here: number; total: number } | null };

export type TopicGuide = {
  key: string;
  name: string;
  exam: string;
  /** `edition` names an older edition of the requirements; a current one has none. */
  requirements: Array<{ code: string; text: string; edition?: string }>;
  /** The concepts with tasks at this exam; one without any is beyond it, or not in the bank. */
  concepts: Array<{ key: string; name: string; tasks: number }>;
  prerequisites: string[];
  tasks: { total: number; difficulty: Record<string, number>; type: Record<string, number> };
  /** The yearly papers in the bank, and how many tasks mainly about the topic each year had; null when none did. */
  papers: { years: number[]; withTopic: Record<string, number> } | null;
  ideas: string[];
};

const CAPS = { requirements: 8, requirementText: 220, prerequisites: 5, ideas: 10 };

// ── Which topic is meant ─────────────────────────────────────────────

const words = (text: string) => (slugify(text).match(/[a-z0-9]{3,}/g) ?? []);
/** The same word in another form: "pierwiastkach" and "pierwiastki", not "pierwszy". */
function sameWord(a: string, b: string) {
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
  return common >= Math.max(3, Math.max(a.length, b.length) - 3);
}

export type GuideTarget = { key: string; name: string; topicKey: string; concept: boolean };

/** Every topic and concept of a subject. */
export function guideTargets(subject: GuideSubject): GuideTarget[] {
  return Object.values(TOPICS)
    .filter((topic) => topic.id.startsWith(`${subject}.`))
    .flatMap((topic) => [
      { key: topic.id, name: topic.name, topicKey: topic.id, concept: false },
      ...topic.concepts.map((name) => ({ key: `${topic.id}.${slugify(name)}`, name, topicKey: topic.id, concept: true })),
    ]);
}

/** The topic or concept meant by a key or a name ("pierwiastki"); null when most of its words fit nothing. A topic wins a tie. */
export function findTarget(subject: GuideSubject, asked: string): GuideTarget | null {
  const targets = guideTargets(subject);
  const exact = targets.find((target) => target.key === asked);
  if (exact) return exact;
  const wanted = words(asked);
  let best: { target: GuideTarget; score: number } | null = null;
  for (const target of targets) {
    const own = words(target.name);
    const hits = wanted.filter((word) => own.some((other) => sameWord(word, other))).length;
    const score = hits * 2 > wanted.length ? (2 * hits) / (wanted.length + own.length) : 0;
    if (score && (!best || score > best.score || (score === best.score && best.target.concept && !target.concept))) best = { target, score };
  }
  return best?.target ?? null;
}

/** Every topic one name holds, in its order: "Ułamki i pierwiastki" is two. A name that is one topic's own stays one. */
export function findTargets(subject: GuideSubject, asked: string): GuideTarget[] {
  const whole = findTarget(subject, asked);
  if (whole) return [whole];
  const parts = asked.split(/\s*[,;/+]\s*|\s+(?:i|oraz|a także|and)\s+/i).filter(Boolean);
  if (parts.length < 2) return [];
  return [...new Map(parts.flatMap((part) => findTarget(subject, part) ?? []).map((target) => [target.key, target])).values()];
}

/** The names nearest to one that fits nothing, so the tutor can pick one. */
export function nearTargets(subject: GuideSubject, asked: string): Array<{ key: string; name: string }> {
  const wanted = words(asked);
  return guideTargets(subject).filter((target) => words(target.name).some((own) => wanted.some((word) => sameWord(word, own)))).slice(0, 6).map(({ key, name }) => ({ key, name }));
}

// ── What may be said ─────────────────────────────────────────────────

/** The names of methods; any other capital inside a line is a book, a person or a point in a drawing. */
const METHOD_NAMES = /\b(Pitagorasa?|Talesa|Newtona|Bernoullego|NWD|NWW)\b|Viète['’]a/gu;
/** A sentence about this one task ("John stoi…", "Opowiadanie opisuje…") rather than the name of a skill. */
const SENTENCE = /(?<!\p{L})(jest|są|był|była|było|były|został|została|zostało|ma|mają|\p{L}+(?:uje|ują|eje|ieją|ał|ała|ało|ały|ił|iła|iło|iły|ył|yła|yło))(?!\p{L})/u;

/**
 * Whether a task's `key_idea` names a method and gives nothing of the task away. Only the plain name of a skill passes:
 * no digits, signs, quotation marks, colons or dashes, at most eight words, no sentence, no book or person. It drops
 * some harmless lines too; that is the safe side.
 */
export function safeIdea(line: string): boolean {
  const text = line.trim().replace(/\.$/, "");
  if (!text || text.length > 80 || text.split(/\s+/).length > 8) return false;
  if (/[^\p{L}\s,'’-]/u.test(text)) return false;
  const rest = text.replace(METHOD_NAMES, "");
  if (/\p{Lu}/u.test(rest.slice(1))) return false;
  return !SENTENCE.test(text.toLowerCase());
}

/** An older edition's name stands before its codes ("2024 I.4)", "zbiór 2022 I.4)"); the current one has none. */
const EDITION = /^((?:zbiór )?\d{4}) /;
/** CKE's general aims ("I.1.", "II."): true of every topic, so they say nothing about this one. */
const isAim = (code: string) => /^[IVX]+\.(\d+\.)?$/.test(code.trim().replace(EDITION, ""));
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, "");
const tally = (values: string[]) => values.reduce<Record<string, number>>((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {});

/** The guide for one topic, from its tasks, their requirements and the years of the papers in the bank. */
export function buildGuide(target: GuideTarget, exam: string, subject: GuideSubject, rows: { tasks: GuideTask[]; requirements: GuideRequirement[]; years: number[] }): TopicGuide {
  const main = rows.tasks.filter((task) => task.main);

  // Newest first; the same requirement from an older edition (2022, 2024) is said once.
  const requirements: TopicGuide["requirements"] = [];
  const said = new Set<string>();
  for (const row of [...rows.requirements].sort((a, b) => b.year - a.year || b.here - a.here || a.code.localeCompare(b.code))) {
    if (isAim(row.code) || row.here * 2 <= row.total || (row.section && row.section.here * 3 <= row.section.total) || said.has(plain(row.text))) continue;
    said.add(plain(row.text));
    const edition = EDITION.exec(row.code)?.[1];
    requirements.push({ code: row.code, text: row.text.slice(0, CAPS.requirementText), ...(edition && { edition }) });
  }

  const names = new Map(guideTargets(subject).map((other) => [other.key, other.name]));
  const before = tally(main.flatMap((task) => task.prerequisites).filter((key) => names.has(key) && key !== target.topicKey && !key.startsWith(`${target.topicKey}.`)));

  const inConcept = tally(rows.tasks.flatMap((task) => task.keys));
  // A language or literature line seen on one task only may be that task's answer; a skill comes back.
  const ideas = tally(main.flatMap((task) => (task.idea && safeIdea(task.idea) ? [task.idea.trim().replace(/\.$/, "")] : [])));
  const withTopic = tally(main.filter((task) => task.source === "exam").map((task) => String(task.year)));
  const enough = subject === "math" ? 1 : 2;

  return {
    key: target.key,
    name: target.name,
    exam,
    requirements: requirements.slice(0, CAPS.requirements),
    concepts: target.concept ? [] : guideTargets(subject).flatMap((other) => (other.concept && other.topicKey === target.key && inConcept[other.key] ? [{ key: other.key, name: other.name, tasks: inConcept[other.key] }] : [])),
    prerequisites: Object.entries(before).sort((a, b) => b[1] - a[1]).slice(0, CAPS.prerequisites).map(([key]) => names.get(key)!),
    tasks: { total: rows.tasks.length, difficulty: tally(rows.tasks.flatMap((task) => task.difficulty ?? [])), type: tally(rows.tasks.map((task) => task.type)) },
    papers: Object.keys(withTopic).length ? { years: [...new Set(rows.years)].sort(), withTopic } : null,
    ideas: Object.entries(ideas).filter(([, count]) => count >= enough).sort((a, b) => b[1] - a[1]).slice(0, CAPS.ideas).map(([idea]) => idea),
  };
}
