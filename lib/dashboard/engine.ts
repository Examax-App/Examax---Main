import { readSetup } from "@/lib/dashboard/setup";
import type { TrainingSetup } from "@/lib/dashboard/types";
import { allQuestions, difficultyDistance, getQuestion, type Question } from "@/lib/dashboard/bank";
import { CHAPTERS, SUBJECT_DATA, SUBJECT_IDS, SUBJECT_SHORT, TOPICS, examTags, roadmapTopics, type CurriculumTopic } from "@/lib/dashboard/curriculum";
import { PAPER_BY_ID, paperShown } from "@/lib/dashboard/papers";
import { PLAN_LIMITS, PRACTICE_MAX } from "@/lib/dashboard/plans";
import { DEFAULT_AI_CALLS, DEFAULT_AI_PLANS, contextBudget, monthRenewal, type AiPlan } from "@/lib/ai/planDefaults";
import type { QuestionKind } from "@/lib/dashboard/bank/types";
import { summaryOf, unreachedPoints } from "@/lib/dashboard/bank/cke";
import { answerKey, answersFor, bankSessionOf, freshAnswer, freshSession, type LoggedSession } from "@/lib/dashboard/answers";
import { topicsCount } from "@/lib/dashboard/content";
import type { Answer, Chat, DashboardState, Difficulty, ExamProfile, Level, PlanTier, Practice, PracticeConfig, PracticeMode, SimulationAttempt, SubjectId, TopicStatus } from "@/lib/dashboard/types";

/*
 * The dashboard's logic — pure functions over the stored records
 * (lib/dashboard/types.ts). Nothing here is kept: every status, percentage
 * and recommendation is worked out again from the answers, so a practice
 * finished on one page is already counted on every other.
 *
 *   Topic status   §35: not started → learning → practiced → strong →
 *                  mastered, from how much was answered and how well.
 *   Progress       §36: coverage and accuracy together, not "80% done".
 *   Readiness      §46: an educational estimate over the roadmap, never a
 *                  promised score.
 *   Recommendations §14: from the roadmap, the mistakes and the analytics,
 *                  each with the reason it was suggested.
 */

/* ── Days ────────────────────────────────────────────────────────────────── */

/** "2026-10-15" in local time. */
export function dayKey(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

/** The ISO week a local day falls in, "2026-W46" (weeks start on Monday). */
export function weekKey(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  const day = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function daysAgo(days: number, from = new Date()) {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  date.setDate(date.getDate() - days);
  return date;
}

/** Where "the last N days" starts, in milliseconds: N calendar days counting today, the same days a chart of them plots. Every count of that period uses this. */
export function windowStart(days: number, now = new Date()) {
  return daysAgo(days - 1, now).getTime();
}

/** The start of a range menu's period: "Ostatnie 24 godziny" (1) is the one range that isn't in calendar days. */
export function rangeStart(days: number) {
  return days === 1 ? Date.now() - 86_400_000 : windowStart(days);
}

/** Days from today to the active profile's exam date: the one number every screen shows ("Zostało 165 dni", "za 165 dni"). */
export function daysToExam(profile: { examDate: string }, from = new Date()) {
  return daysUntil(profile.examDate, from);
}

export function daysUntil(iso: string, from = new Date()) {
  const [year, month, day] = iso.split("-").map(Number);
  const target = new Date(year, month - 1, day);
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/* ── The answer log ──────────────────────────────────────────────────────── */

export type AnswerRecord = Answer & {
  questionId: string;
  topicId: string;
  /** Every topic of the task, when the record itself says (the server's). */
  topicIds?: string[];
  concept: string;
  subject: SubjectId;
  max: number;
  source: "practice" | "simulation";
  sourceId: string;
};

/** The topics an answer counts for: every topic of its task (a CKE task's task_topics), its own first. */
export function recordTopics(record: Pick<AnswerRecord, "questionId" | "topicId" | "topicIds">): string[] {
  return record.topicIds ?? getQuestion(record.questionId)?.topicIds ?? [record.topicId];
}

/** The student's first profile: a session without one of theirs counts there, whichever is open now. */
const firstProfile = (state: DashboardState) => state.profiles.reduce((first, profile) => (profile.createdAt < first.createdAt ? profile : first), state.profiles[0])?.id;
/** The profile a bank session counts for. */
export const sessionProfile = (state: DashboardState, profileId: string | null) => (profileId && state.profiles.some((profile) => profile.id === profileId) ? profileId : firstProfile(state));
const profileOf = (state: DashboardState, session: LoggedSession) => sessionProfile(state, session.profileId);

/**
 * Every answer the profile has given, in practices and simulations, oldest first: the server's own (lib/dashboard/answers.ts),
 * plus what this browser has done since that read. Without a read (the sample account, no backend) the store's alone.
 * `without`: leaves one practice or sitting out, by its id here.
 */
export function answerLog(state: DashboardState, profileId = state.activeProfileId, { without }: { without?: string } = {}): AnswerRecord[] {
  const set = answersFor(state);
  const records: AnswerRecord[] = [];
  /** The server's answers told better here: still waiting there, marked by the student since. */
  const replaced = new Set<string>();
  /** The practice or sitting here behind a bank session, so a record names the one a link can open. */
  const here = new Map<string, string>();
  const add = (owner: Practice | SimulationAttempt, source: AnswerRecord["source"]) => {
    const session = set ? bankSessionOf(owner) : null;
    if (session && owner.bankSessionId) here.set(session, owner.id);
    if (owner.profileId !== profileId || owner.id === without) return;
    // A sitting or a test still running says nothing yet: its results come at the hand-in.
    if (owner.status === "in_progress" && (source === "simulation" || (owner as Practice).mode === "test")) return;
    for (const [questionId, answer] of Object.entries(owner.answers)) {
      const question = getQuestion(questionId);
      // An answer waiting for CKE's marking says nothing yet about the topic: mastery and stats skip it.
      if (!question || answer.pending) continue;
      if (set) {
        const known = session ? set.byKey.get(answerKey(session, questionId)) : undefined;
        if (known ? !known.pending : !freshAnswer(set, owner, questionId, answer.at)) continue;
        if (known) replaced.add(answerKey(session!, questionId));
      }
      records.push({ ...answer, questionId, topicId: question.topicId, concept: question.concept, subject: question.subject, max: question.points, source, sourceId: owner.id });
    }
  };
  for (const practice of state.practices) add(practice, "practice");
  for (const attempt of state.simulations) add(attempt, "simulation");
  for (const answer of set?.answers ?? []) {
    const { session, topicId, topicIds, questionId, at, correct, points, max, ms, hints, ai, pending } = answer;
    if (pending || profileOf(state, session) !== profileId || replaced.has(answerKey(session.id, questionId))) continue;
    const sourceId = here.get(session.id) ?? session.id;
    if (sourceId === without) continue;
    records.push({ value: "", correct, points, hints, ai, at, ms, questionId, topicId, topicIds, concept: "", subject: session.subject, max, source: session.kind, sourceId });
  }
  return records.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** One finished practice or sitting, as the counts and charts need it. `score` is a sitting's. */
export type SessionRecord = { id: string; kind: "practice" | "simulation"; status: "completed" | "ended"; subject: SubjectId; startedAt: string; finishedAt: string; paperId: string | null; title: string | null; score: { points: number; max: number; percent: number; ms: number } | null };

/** Every practice and sitting the profile has finished, oldest first: from the same source as `answerLog`. */
export function sessionLog(state: DashboardState, profileId = state.activeProfileId): SessionRecord[] {
  const set = answersFor(state);
  const out: SessionRecord[] = [];
  const own = new Set<string>();
  const here = new Map<string, string>();
  const scoreOf = (attempt: SimulationAttempt) => {
    const { points, max, percent } = scoreAnswers(attempt.questionIds, attempt.answers);
    return { points, max, percent, ms: Object.values(attempt.timeMs).reduce((sum, ms) => sum + ms, 0) };
  };
  const add = (owner: Practice | SimulationAttempt, record: Omit<SessionRecord, "id">) => {
    const session = set ? bankSessionOf(owner) : null;
    if (session && owner.bankSessionId) here.set(session, owner.id);
    if (owner.profileId !== profileId) return;
    if (set) {
      const known = session ? set.sessions.get(session) : undefined;
      // Known as finished: the server's, unless answers waiting there have been marked here since.
      if (known && known.status !== "in_progress" ? !(known.score?.waiting && Object.values(owner.answers).filter((answer) => answer.pending).length < known.score.waiting) : !freshSession(set, owner)) return;
      if (known) own.add(known.id);
    }
    out.push({ id: owner.id, ...record });
  };
  for (const practice of state.practices) if (practice.status === "completed" && practice.completedAt) add(practice, { kind: "practice", status: "completed", subject: practice.subject, startedAt: practice.createdAt, finishedAt: practice.completedAt, paperId: null, title: practice.title, score: null });
  for (const attempt of state.simulations) {
    const paper = PAPER_BY_ID[attempt.paperId];
    if (attempt.status !== "in_progress" && paper) add(attempt, { kind: "simulation", status: attempt.status, subject: paper.subject, startedAt: attempt.startedAt, finishedAt: attempt.finishedAt ?? attempt.startedAt, paperId: attempt.paperId, title: null, score: scoreOf(attempt) });
  }
  for (const session of set?.sessions.values() ?? []) {
    if (session.status === "in_progress" || own.has(session.id) || profileOf(state, session) !== profileId) continue;
    const score = session.score && { points: session.score.points, max: session.score.max, percent: session.score.max ? Math.round((session.score.points / session.score.max) * 100) : 0, ms: session.score.ms };
    out.push({ id: here.get(session.id) ?? session.id, kind: session.kind, status: session.status, subject: session.subject, startedAt: session.startedAt, finishedAt: session.finishedAt ?? session.startedAt, paperId: session.paperId, title: session.title, score });
  }
  return out.sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));
}

/* ── Topics ──────────────────────────────────────────────────────────────── */

export type TopicStats = {
  topicId: string;
  answered: number;
  correct: number;
  /** Over every answer, 0–1 — the Poprawność shown everywhere, and what the status is judged on. */
  accuracy: number;
  /** Over the last ten answers, 0–1 (strong and weak topics, the tutor's lines); the status is judged on `accuracy`. */
  recent: number;
  lastAt: string | null;
  /** Wrong answers in a row at the end of the log. */
  wrongStreak: number;
  status: TopicStatus;
  /** 0–100: coverage and accuracy together (§36). */
  progress: number;
  familiar: boolean;
  /**
   * "Do potwierdzenia": marked known by the student ("znam to") and counted as mastered on that word alone —
   * fewer than 8 answers and none showing it weak. Drawn full but hollow, and weighted less in readiness.
   */
  declared: boolean;
};

export const STATUS_ORDER: TopicStatus[] = ["not_started", "learning", "practiced", "mastered"];

export const STATUS_LABEL: Record<TopicStatus, string> = {
  not_started: "Do odkrycia",
  learning: "W nauce",
  practiced: "Przećwiczony",
  mastered: "Opanowany",
};

/**
 * A topic's status from its answers, judged on the same figure the
 * Poprawność column shows — the share right over every answer (2026-11-16):
 *   Opanowany     at least 85% right over at least 8 answers;
 *   Przećwiczony  any answer, at least 60% right;
 *   W nauce       any answer under 60%, or a lesson read with no answer yet;
 *   Do odkrycia   nothing answered.
 * "Znam ten temat" (familiar) counts as Opanowany until answers say
 * otherwise: with none, or under three that are at least 60% right.
 */
export const MASTERED_ACCURACY = 0.85;
export const MASTERED_ANSWERS = 8;
export const PRACTICED_ACCURACY = 0.6;

export function judge(records: Pick<AnswerRecord, "correct">[], familiar: boolean, lesson: boolean): TopicStatus {
  const answered = records.length;
  const accuracy = answered ? records.filter((record) => record.correct).length / answered : 0;
  if (answered === 0) return familiar ? "mastered" : lesson ? "learning" : "not_started";
  if (familiar && answered < 3 && accuracy >= PRACTICED_ACCURACY) return "mastered";
  if (answered >= MASTERED_ANSWERS && accuracy >= MASTERED_ACCURACY) return "mastered";
  if (accuracy >= PRACTICED_ACCURACY) return "practiced";
  return "learning";
}

function statsFor(topicId: string, records: AnswerRecord[], familiar: boolean, lesson = false): TopicStats {
  const answered = records.length;
  const correct = records.filter((record) => record.correct).length;
  const last = records.slice(-10);
  const recent = last.length ? last.filter((record) => record.correct).length / last.length : 0;
  let wrongStreak = 0;
  for (let index = records.length - 1; index >= 0 && !records[index].correct; index--) wrongStreak++;

  // A wrong answer never raises a topic (2026-11-13: a 0/10 practice moved a topic up). The thresholds
  // count answers, so a miss could tip one over (nine right, then a miss: ten answers at 90%). After a
  // run of misses the status is no higher than it stood at the last right answer.
  let status = judge(records, familiar, lesson);
  if (wrongStreak) {
    const atLastRight = judge(records.slice(0, records.length - wrongStreak), familiar, lesson);
    if (STATUS_ORDER.indexOf(atLastRight) < STATUS_ORDER.indexOf(status)) status = atLastRight;
    // A topic the student has tried is discovered: "W nauce" at least, never above it on misses alone.
    if (status === "not_started") status = "learning";
  }

  // Coverage counts right answers: a miss covers nothing, and the second term (right share × confidence) can't rise on one either.
  const coverage = Math.min(correct / 10, 1);
  const confidence = Math.min(answered / 3, 1);
  let progress = Math.round(coverage * 55 + recent * 45 * confidence);
  if (status === "mastered") progress = 100;
  if (status === "not_started") progress = 0;
  // A lesson read with no task yet: under way, a first step of progress.
  if (answered === 0 && lesson && !familiar) progress = 10;

  const declared = familiar && status === "mastered" && answered < MASTERED_ANSWERS;
  return { topicId, answered, correct, accuracy: answered ? correct / answered : 0, recent, lastAt: records.at(-1)?.at ?? null, wrongStreak, status, progress, familiar, declared };
}

/** Stats for every topic on the profile's roadmap. */
export function topicStatsMap(state: DashboardState, profile: ExamProfile, log = answerLog(state, profile.id)): Record<string, TopicStats> {
  const prefs = state.topicPrefs[profile.id] ?? {};
  const byTopic = new Map<string, AnswerRecord[]>();
  for (const record of log) {
    for (const topicId of recordTopics(record)) {
      const list = byTopic.get(topicId) ?? [];
      list.push(record);
      byTopic.set(topicId, list);
    }
  }
  const out: Record<string, TopicStats> = {};
  for (const topic of roadmapTopics(profile, prefs)) out[topic.id] = statsFor(topic.id, byTopic.get(topic.id) ?? [], !!prefs[topic.id]?.familiar, !!prefs[topic.id]?.lessonDone);
  // Topics answered outside the roadmap (removed, or from another subject) still count where they are shown.
  for (const [topicId, records] of byTopic) if (!out[topicId]) out[topicId] = statsFor(topicId, records, !!prefs[topicId]?.familiar);
  return out;
}

export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

/** A group of topics' progress: the mean of its topics, 0–100. */
/** What a topic only declared known counts for in a group's progress and readiness: less than proven mastery. */
export const DECLARED_WEIGHT = 60;

export function groupProgress(topics: CurriculumTopic[], stats: Record<string, TopicStats>) {
  return Math.round(average(topics.map((topic) => (stats[topic.id]?.declared ? DECLARED_WEIGHT : (stats[topic.id]?.progress ?? 0)))));
}

export type ChapterView = { id: string; name: string; subject: SubjectId; icon: CurriculumTopic["icon"]; topics: CurriculumTopic[]; progress: number; done: number };

/** The profile's chapters for a subject, each with only the topics on its roadmap. */
export function chaptersFor(profile: ExamProfile, state: DashboardState, stats: Record<string, TopicStats>, subject?: SubjectId): ChapterView[] {
  const topics = roadmapTopics(profile, state.topicPrefs[profile.id] ?? {}, subject);
  return CHAPTERS.filter((chapter) => !subject || chapter.subject === subject)
    .map((chapter) => {
      const inChapter = topics.filter((topic) => topic.chapterId === chapter.id);
      return {
        id: chapter.id,
        name: chapter.name,
        subject: chapter.subject,
        icon: chapter.icon,
        topics: inChapter,
        progress: groupProgress(inChapter, stats),
        done: inChapter.filter((topic) => stats[topic.id]?.status === "mastered" && !stats[topic.id]?.declared).length,
      };
    })
    .filter((chapter) => chapter.topics.length);
}

export type Readiness = {
  /** 0–100, the mean progress of the roadmap's written-exam topics. */
  score: number;
  /** Share of topics at least practised, 0–100 — "prepared for ~X% of topics". */
  covered: number;
  /** How many topics are at least practised — the count behind `covered`, for sentences that should not carry a second percentage. */
  practised: number;
  topics: number;
  bySubject: Array<{ subject: SubjectId; score: number; covered: number }>;
};

/* ── "Przećwiczone": one definition ────────────────────────────────────── */

/** Przećwiczony or Opanowany: what every "Przećwiczone" count counts (D-1, 2026-11-16). */
export function isPractised(status: TopicStatus | undefined) {
  return status === "practiced" || status === "mastered";
}

/** The topics a count covers: the roadmap's, of one subject or all the profile's, without the oral matura's. */
export function scopeTopics(profile: ExamProfile, state: DashboardState, subject?: SubjectId): CurriculumTopic[] {
  return roadmapTopics(profile, state.topicPrefs[profile.id] ?? {}, subject).filter((topic) => !topic.exams.every((tag) => tag === "mu"));
}

/** How many of those topics are practised, of how many. */
export function practisedCount(topics: Array<{ id: string }>, stats: Record<string, TopicStats>) {
  // A topic only declared known hasn't been practised: it waits for answers.
  return { done: topics.filter((topic) => isPractised(stats[topic.id]?.status) && !stats[topic.id]?.declared).length, of: topics.length };
}

/** The count with its scope, as every one is shown: "Matematyka: 19 z 36", "Wszystkie przedmioty: 39 z 93". */
export function scopedCount(subject: SubjectId | "all", count: { done: number; of: number }) {
  return `${subject === "all" ? "Wszystkie przedmioty" : SUBJECT_DATA[subject].name}: ${count.done} z ${count.of}`;
}

/**
 * The sittings handed in for one exam: the one list both Symulacje's "Rozwiązane" and Historia count
 * (2026-11-16) — the profile's own, finished, of a paper that can be shown, oldest first.
 */
export function handedInSittings(state: DashboardState, profileId: string, exam: "matura" | "e8"): Array<SessionRecord & { paperId: string; score: NonNullable<SessionRecord["score"]> }> {
  return sessionLog(state, profileId).filter((session): session is SessionRecord & { paperId: string; score: NonNullable<SessionRecord["score"]> } => !!session.paperId && !!session.score && paperShown(PAPER_BY_ID[session.paperId]) && PAPER_BY_ID[session.paperId].exam === exam);
}

/** The papers the profile has handed in at least once. */
export const satPapers = (state: DashboardState, profileId: string): ReadonlySet<string> => new Set(sessionLog(state, profileId).flatMap((session) => (session.paperId ? [session.paperId] : [])));

export function readiness(profile: ExamProfile, state: DashboardState, stats: Record<string, TopicStats>): Readiness {
  const all = scopeTopics(profile, state);
  const measure = (topics: CurriculumTopic[]) => ({
    score: groupProgress(topics, stats),
    covered: topics.length ? Math.round((practisedCount(topics, stats).done / topics.length) * 100) : 0,
  });
  return {
    ...measure(all),
    practised: practisedCount(all, stats).done,
    topics: all.length,
    bySubject: profile.subjects.map((subject) => ({ subject, ...measure(all.filter((topic) => topic.subject === subject)) })),
  };
}

/** Strong and weak topics (§45): judged once a topic has three answers. */
export function strengths(stats: Record<string, TopicStats>) {
  const judged = Object.values(stats).filter((entry) => entry.answered >= 3 && TOPICS[entry.topicId]);
  const strong = judged.filter((entry) => entry.recent >= 0.8).sort((a, b) => b.recent - a.recent || b.answered - a.answered);
  const weak = judged.filter((entry) => entry.recent < 0.6 || entry.wrongStreak >= 2).sort((a, b) => a.recent - b.recent || b.answered - a.answered);
  return { strong, weak };
}

/** Wrong answers grouped by concept, most first — "your main mistakes were related to…" (§26). CKE tasks name no concept: theirs is the topic's name, and an answer with neither is left out. */
export function mistakesByConcept(log: AnswerRecord[]) {
  const counts = new Map<string, { concept: string; topicId: string; wrong: number; total: number }>();
  for (const record of log) {
    const concept = record.concept.trim() || TOPICS[record.topicId]?.name;
    if (!concept) continue;
    const key = `${record.topicId}|${concept}`;
    const entry = counts.get(key) ?? { concept, topicId: record.topicId, wrong: 0, total: 0 };
    entry.total++;
    if (!record.correct) entry.wrong++;
    counts.set(key, entry);
  }
  return [...counts.values()].filter((entry) => entry.wrong > 0).sort((a, b) => b.wrong - a.wrong || b.total - a.total);
}

/* ── Analytics ───────────────────────────────────────────────────────────── */

export type DayPoint = { day: string; answered: number; correct: number; practices: number; simulations: number; minutes: number };

/** One point per day for the last `days` days, oldest first. */
/** Answers in the last `days` calendar days, today included: the same window as daySeries, so a total always matches its chart. */
export function answersInLastDays<T extends { at: string }>(log: T[], days: number, now = new Date()) {
  const start = windowStart(days, now);
  return log.filter((record) => new Date(record.at).getTime() >= start);
}

export function daySeries(state: DashboardState, profileId: string, days: number, subject?: SubjectId, now = new Date()): DayPoint[] {
  const points = new Map<string, DayPoint>();
  for (let index = days - 1; index >= 0; index--) {
    const key = dayKey(daysAgo(index, now));
    points.set(key, { day: key, answered: 0, correct: 0, practices: 0, simulations: 0, minutes: 0 });
  }
  for (const record of answerLog(state, profileId)) {
    if (subject && record.subject !== subject) continue;
    const point = points.get(dayKey(record.at));
    if (!point) continue;
    point.answered++;
    if (record.correct) point.correct++;
    point.minutes += record.ms / 60_000;
  }
  for (const session of sessionLog(state, profileId)) {
    if (subject && session.subject !== subject) continue;
    const point = points.get(dayKey(session.finishedAt));
    if (point) point[session.kind === "practice" ? "practices" : "simulations"]++;
  }
  return [...points.values()].map((point) => ({ ...point, minutes: Math.round(point.minutes) }));
}

/**
 * The roadmap replayed day by day: for each of the last `days` days, oldest
 * first, how many of `topicIds` stood started, strong or better, and
 * mastered at that day's end, and their mean progress — the same rules as
 * today's, fed only the answers given by then. A topic marked familiar
 * counts throughout.
 */
export function statusSeries(state: DashboardState, profile: ExamProfile, log: AnswerRecord[], topicIds: string[], days: number, now = new Date()) {
  const prefs = state.topicPrefs[profile.id] ?? {};
  const byTopic = new Map<string, AnswerRecord[]>(topicIds.map((id) => [id, []]));
  for (const record of log) for (const topicId of recordTopics(record)) byTopic.get(topicId)?.push(record);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Array.from({ length: days }, (_, index) => {
    const cut = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1 - index)).getTime();
    let started = 0;
    let practiced = 0;
    let mastered = 0;
    let progress = 0;
    for (const [topicId, records] of byTopic) {
      const entry = statsFor(topicId, records.filter((record) => new Date(record.at).getTime() < cut), !!prefs[topicId]?.familiar);
      if (entry.status !== "not_started") started++;
      if (entry.status === "practiced" || entry.status === "mastered") practiced++;
      if (entry.status === "mastered") mastered++;
      progress += entry.progress;
    }
    return { started, practiced, mastered, progress: byTopic.size ? Math.round(progress / byTopic.size) : 0 };
  });
}

/** Accuracy over a window of days ago, e.g. [0, 30) this month, [30, 60) the month before. */
export function accuracyBetween(log: AnswerRecord[], fromDaysAgo: number, toDaysAgo: number, now = new Date()) {
  const start = windowStart(toDaysAgo, now);
  const end = windowStart(fromDaysAgo, now);
  const window = log.filter((record) => {
    const time = new Date(record.at).getTime();
    return time >= start && time < end;
  });
  return { answered: window.length, accuracy: window.length ? window.filter((record) => record.correct).length / window.length : null };
}

/** The activity graph (§44): how much happened each day, for the last `weeks` weeks ending this week. */
export function activityGrid(state: DashboardState, profileId: string, weeks: number, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Weeks start on Monday, as in Poland.
  const weekday = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(start.getDate() - weekday - (weeks - 1) * 7);
  const total = weeks * 7;
  const series = daySeries(state, profileId, Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1, undefined, now);
  const byDay = new Map(series.map((point) => [point.day, point]));
  const cells = Array.from({ length: total }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = dayKey(date);
    const point = byDay.get(key);
    const future = date.getTime() > today.getTime();
    return { day: key, date, future, answered: point?.answered ?? 0, practices: point?.practices ?? 0, simulations: point?.simulations ?? 0 };
  });
  return cells;
}

/** The activity graph's shade for a day, 0–4. */
export function activityLevel(answered: number) {
  if (answered === 0) return 0;
  if (answered < 5) return 1;
  if (answered < 12) return 2;
  if (answered < 25) return 3;
  return 4;
}

/* ── Building practice ───────────────────────────────────────────────────── */

/** Whether a question belongs to the profile's exam. */
function fitsProfile(question: Question, profile: ExamProfile) {
  const tags = examTags(profile, question.subject);
  return question.exams.some((tag) => tags.includes(tag));
}

/**
 * The questions for a practice. Topics are taken in turns, so "all topics"
 * is a balanced mix; within a topic the closest difficulty comes first.
 * When the bank runs short, maths templates draw new numbers rather than
 * repeating a question. Review mode leads with what was answered wrong.
 */
export function pickQuestions(config: PracticeConfig, profile: ExamProfile, state: DashboardState): string[] {
  const prefs = state.topicPrefs[profile.id] ?? {};
  const onRoadmap = new Set(roadmapTopics(profile, prefs, config.subject).map((topic) => topic.id));
  const topics = config.topicIds.length ? new Set(config.topicIds) : onRoadmap;
  let pool = allQuestions().filter((question) => question.subject === config.subject && topics.has(question.topicId));
  if (!config.topicIds.length) pool = pool.filter((question) => fitsProfile(question, profile));
  if (!pool.length) pool = allQuestions().filter((question) => question.subject === config.subject && fitsProfile(question, profile));

  const log = answerLog(state, profile.id);
  const wrong = new Set(log.filter((record) => !record.correct).map((record) => record.questionId.split("~")[0]));
  const seenCount = new Map<string, number>();
  for (const record of log) seenCount.set(record.questionId.split("~")[0], (seenCount.get(record.questionId.split("~")[0]) ?? 0) + 1);

  const rank = (question: Question) => {
    let score = difficultyDistance(question.difficulty, config.difficulty) * 10;
    if (config.mode === "review") score -= wrong.has(question.base) ? 50 : 0;
    score += (seenCount.get(question.base) ?? 0) * 2;
    return score;
  };

  const byTopic = new Map<string, Question[]>();
  for (const question of [...pool].sort((a, b) => rank(a) - rank(b))) {
    const list = byTopic.get(question.topicId) ?? [];
    list.push(question);
    byTopic.set(question.topicId, list);
  }
  // "Mieszany": within each topic the levels take turns, as they do in an exam paper.
  if (config.difficulty === "mixed") {
    for (const [topicId, list] of byTopic) {
      const levels = (["medium", "easy", "hard", "advanced"] as const).map((level) => list.filter((question) => question.difficulty === level));
      const mixed: Question[] = [];
      for (let index = 0; mixed.length < list.length; index++) for (const level of levels) if (level[index]) mixed.push(level[index]);
      byTopic.set(topicId, mixed);
    }
  }
  const queues = [...byTopic.values()];
  if (config.mode === "review") queues.sort((a, b) => Number(wrong.has(b[0].base)) - Number(wrong.has(a[0].base)));

  const ids: string[] = [];
  // A question never comes twice in one session — not even as a "variant" that drew the same numbers.
  const prompts = new Set<string>();
  const push = (id: string) => {
    if (ids.length >= config.count || ids.includes(id)) return;
    const prompt = getQuestion(id)?.prompt;
    if (prompt && prompts.has(prompt)) return;
    if (prompt) prompts.add(prompt);
    ids.push(id);
  };
  // First every question as written, a topic at a time…
  const longest = Math.max(0, ...queues.map((queue) => queue.length));
  for (let index = 0; index < longest && ids.length < config.count; index++) for (const queue of queues) if (queue[index]) push(queue[index].id);
  // …then new numbers for the templates that can draw them, still in turns — a template's second
  // appearance only once every template has had its first, so a set doesn't repeat itself while there is more to draw.
  const used = () => new Set(ids.map((id) => id.split("~")[0]));
  for (const strict of [true, false]) {
    for (let pass = 1; ids.length < config.count && pass < 60; pass++) {
      let drew = false;
      for (const queue of queues) {
        const variable = queue.filter((question) => question.variable && !(strict && used().has(question.base)));
        if (!variable.length) continue;
        drew = true;
        const question = variable[(pass - 1) % variable.length];
        push(`${question.base}~${pass + (seenCount.get(question.base) ?? 0) * 5}`);
      }
      if (!drew) break;
    }
  }
  // Topics with only a few fixed questions (Polish, English) are topped up
  // from their own chapter first, then from the rest of the subject.
  if (ids.length < config.count && config.topicIds.length) {
    const chapters = new Set(config.topicIds.map((topicId) => TOPICS[topicId]?.chapterId));
    const related = allQuestions().filter((question) => question.subject === config.subject && !ids.includes(question.id) && fitsProfile(question, profile));
    const sameChapter = related.filter((question) => chapters.has(TOPICS[question.topicId]?.chapterId));
    for (const question of [...sameChapter, ...related.filter((question) => !sameChapter.includes(question))].sort((a, b) => rank(a) - rank(b))) push(question.id);
  }
  return ids;
}

/**
 * The subject whose diagnostic quiz comes next (5b): the profile's subjects in their order, the first not finished
 * (`diagnosticsDone`, from the server and this browser). Null once every subject's is done.
 */
export function nextDiagnostic(state: Pick<DashboardState, "diagnosticsDone">, profile: ExamProfile): SubjectId | null {
  const done = state.diagnosticsDone?.[profile.id] ?? [];
  return profile.subjects.find((subject) => !done.includes(subject)) ?? null;
}

/**
 * The builder's own name for a practice left unnamed (TrainingBuilder's `autoTitle`): the subject and its one topic,
 * how many topics, or all of them. Also the name of a past session restored without one (H1).
 */
export function practiceAutoTitle(subject: SubjectId, topicIds: string[], names: (id: string) => string | undefined = (id) => TOPICS[id]?.name) {
  const subjectName = SUBJECT_DATA[subject].name;
  if (topicIds.length === 1) return `${subjectName} · ${names(topicIds[0]) ?? "Trening"}`;
  return topicIds.length ? `${subjectName} · ${topicsCount(topicIds.length)}` : `${subjectName} · wszystkie tematy`;
}

export { pickTopics } from "@/lib/dashboard/picks";

/** "Quiz diagnostyczny · Matematyka". */
export const diagnosticTitle = (subject: SubjectId) => `Quiz diagnostyczny · ${SUBJECT_SHORT[subject]}`;

/**
 * The quick first quiz of one subject (PRODUCT.md): one question from each covered roadmap topic of the next
 * subject without a finished diagnostic. With the bank on, the server picks instead (private.pick_diagnostic).
 */
export function diagnosticIds(profile: ExamProfile, state: DashboardState, count = 12, subject = nextDiagnostic(state, profile) ?? profile.subjects[0] ?? "math"): { subject: SubjectId; ids: string[] } {
  const prefs = state.topicPrefs[profile.id] ?? {};
  const onRoadmap = new Set(roadmapTopics(profile, prefs, subject).map((topic) => topic.id));
  const pool = allQuestions().filter((question) => onRoadmap.has(question.topicId) && fitsProfile(question, profile) && question.difficulty !== "advanced");
  const seen = new Set<string>();
  const ids = pool.filter((question) => (seen.has(question.topicId) ? false : (seen.add(question.topicId), true))).slice(0, count).map((question) => question.id);
  return { subject, ids };
}

/** The most questions one practice can hold on the student's plan (`perQuiz`); without a state, the absolute ceiling. */
export function practiceLimit(state?: Pick<DashboardState, "plan">) {
  return state ? Math.min(PRACTICE_MAX, PLAN_LIMITS[state.plan].perQuiz) : PRACTICE_MAX;
}

/**
 * The student's default length as their plan allows it: a length saved on a higher plan counts as the plan's most, and
 * stays saved for when that plan returns (LEN, 19 Dec 2026). Every start reads this, never `settings.length`.
 */
export const trainingLength = (state: Pick<DashboardState, "plan" | "settings">) => Math.min(state.settings.length, practiceLimit(state));

/* ── Scoring ─────────────────────────────────────────────────────────────── */

export type ScoreSummary = {
  answered: number;
  correct: number;
  points: number;
  max: number;
  /** 0–100. */
  percent: number;
  byTopic: Array<{ topicId: string; name: string; correct: number; total: number; percent: number }>;
  mistakes: ReturnType<typeof mistakesByConcept>;
};

export function scoreAnswers(questionIds: string[], answers: Record<string, Answer>): ScoreSummary {
  // A task never reached in any session has only its points; an older session's, whose texts are gone from here, its summary.
  const known = (id: string) => getQuestion(id) ?? (answers[id] || unreachedPoints(id) === null ? summaryOf(id) : null);
  const all = questionIds.map(known).filter((question) => !!question);
  // A CKE open answer waiting for CKE's marking is answered but not scored: it is left out of the points, the max and the topics.
  const questions = all.filter((question) => !answers[question.id]?.pending);
  // A bank task the student never reached has no content here, only its points (brief L): 0 of them, as before.
  const unreached = questionIds.reduce((sum, id) => sum + (known(id) ? 0 : (unreachedPoints(id) ?? 0)), 0);
  const max = questions.reduce((sum, question) => sum + question.points, 0) + unreached;
  const given = questions.filter((question) => answers[question.id]);
  const points = given.reduce((sum, question) => sum + answers[question.id].points, 0);
  const correct = given.filter((question) => answers[question.id].correct).length;
  const topics = new Map<string, { topicId: string; name: string; correct: number; total: number }>();
  for (const question of questions) {
    const entry = topics.get(question.topicId) ?? { topicId: question.topicId, name: question.topicName, correct: 0, total: 0 };
    entry.total++;
    if (answers[question.id]?.correct) entry.correct++;
    topics.set(question.topicId, entry);
  }
  const records: AnswerRecord[] = given.map((question) => ({ ...answers[question.id], questionId: question.id, topicId: question.topicId, concept: question.concept, subject: question.subject, max: question.points, source: "practice", sourceId: "" }));
  return {
    answered: all.filter((question) => answers[question.id]).length,
    correct,
    points,
    max,
    percent: max ? Math.round((points / max) * 100) : 0,
    byTopic: [...topics.values()].map((entry) => ({ ...entry, percent: Math.round((entry.correct / entry.total) * 100) })).sort((a, b) => a.percent - b.percent),
    mistakes: mistakesByConcept(records),
  };
}

/** A simulation's time analysis (§54): the slowest and fastest questions against the paper's average pace. */
export function timeAnalysis(attempt: SimulationAttempt) {
  const entries = attempt.questionIds.map((id, index) => ({ id, index, ms: attempt.timeMs[id] ?? 0 }));
  const spent = entries.filter((entry) => entry.ms > 0);
  const mean = average(spent.map((entry) => entry.ms));
  const sorted = [...spent].sort((a, b) => b.ms - a.ms);
  return {
    entries,
    mean,
    total: entries.reduce((sum, entry) => sum + entry.ms, 0),
    slow: sorted.filter((entry) => entry.ms > mean * 1.5).slice(0, 3),
    fast: [...sorted].reverse().filter((entry) => entry.ms < mean * 0.5).slice(0, 3),
  };
}

/* ── Recommendations ─────────────────────────────────────────────────────── */

export type Recommendation = {
  id: string;
  source: "roadmap" | "mistakes" | "analytics" | "diagnostic";
  title: string;
  reason: string;
  config: PracticeConfig;
  topicId?: string;
};

export const SOURCE_LABEL: Record<Recommendation["source"], string> = {
  roadmap: "Z roadmapy",
  mistakes: "Z Twoich błędów",
  analytics: "Z wyników",
  diagnostic: "Na start",
};

export const SUBJECT_GENITIVE: Record<SubjectId, string> = { math: "matematyki", polish: "polskiego", english: "angielskiego" };

/**
 * One subject's diagnostic quiz as a recommendation: the next one's heads the list below, a subject's page offers its
 * own, and Polecane's card shows the same name, length and subject as the row beside it.
 */
export function diagnosticRecommendation(state: DashboardState, subject: SubjectId): Recommendation {
  const title = diagnosticTitle(subject);
  return {
    id: "diagnostic",
    source: "diagnostic",
    title,
    reason: "Krótki przekrój materiału, po którym roadmapa wie, od czego zacząć.",
    config: { title, subject, topicIds: [], difficulty: state.settings.difficulty, mode: "test", count: Math.min(12, practiceLimit(state)) },
  };
}

/**
 * What to practise next (§14), never "do this now" (§39): the next topic on
 * the roadmap, the topics that keep going wrong, and the weakest subject.
 * A brand-new profile is offered the diagnostic quiz first.
 */
export function recommendations(state: DashboardState, profile: ExamProfile, stats: Record<string, TopicStats>, log = answerLog(state, profile.id)): Recommendation[] {
  const covered = new Set(allQuestions().map((question) => question.topicId));
  const prefs = state.topicPrefs[profile.id] ?? {};
  const roadmap = roadmapTopics(profile, prefs).filter((topic) => covered.has(topic.id));
  const out: Recommendation[] = [];
  const length = trainingLength(state);
  const base = (subject: SubjectId, topicIds: string[], title: string): PracticeConfig => ({ title, subject, topicIds, difficulty: state.settings.difficulty, mode: "learning", count: length });

  // One subject's diagnostic at a time, until each subject has a finished one (5b): starting other quizzes doesn't hide it.
  const diagnostic = nextDiagnostic(state, profile);
  if (diagnostic) out.push(diagnosticRecommendation(state, diagnostic));

  const inProgress = roadmap.find((topic) => stats[topic.id]?.status === "learning");
  const next = inProgress ?? roadmap.find((topic) => (stats[topic.id]?.status ?? "not_started") === "not_started");
  if (next) {
    out.push({
      id: `roadmap:${next.id}`,
      source: "roadmap",
      topicId: next.id,
      title: inProgress ? `Dokończ temat: ${next.name}` : `Zacznij temat: ${next.name}`,
      // No reason for a topic already in progress: the title says it (C1, 2026-11-20).
      reason: inProgress ? "" : "Następny nierozpoczęty temat na Twojej roadmapie.",
      config: base(next.subject, [next.id], next.name),
    });
  }

  const { weak } = strengths(stats);
  const concepts = mistakesByConcept(log.slice(-60));
  for (const entry of weak.slice(0, 2)) {
    const topic = TOPICS[entry.topicId];
    if (!topic || out.some((item) => item.topicId === topic.id)) continue;
    const concept = concepts.find((item) => item.topicId === topic.id)?.concept;
    out.push({
      id: `mistakes:${topic.id}`,
      source: "mistakes",
      topicId: topic.id,
      title: `Przećwicz: ${concept ?? topic.name}`,
      // The title already says it ("Przećwicz: …"); a filler line was cut (C1, 2026-11-20).
      reason: "",
      config: { ...base(topic.subject, [topic.id], concept ?? topic.name), mode: "learning", count: Math.min(10, length) },
    });
  }

  const subjects = profile.subjects
    .map((subject) => {
      const records = log.filter((record) => record.subject === subject);
      return { subject, answered: records.length, accuracy: records.length ? records.filter((record) => record.correct).length / records.length : 0 };
    })
    .filter((entry) => entry.answered >= 5)
    .sort((a, b) => a.accuracy - b.accuracy);
  if (subjects.length >= 2 && subjects.at(-1)!.accuracy - subjects[0].accuracy >= 0.15) {
    const weakest = subjects[0];
    out.push({
      id: `analytics:${weakest.subject}`,
      source: "analytics",
      title: `Więcej zadań z ${SUBJECT_GENITIVE[weakest.subject]}`,
      reason: `Tu masz ${Math.round(weakest.accuracy * 100)}% poprawnych odpowiedzi, w najmocniejszym przedmiocie ${Math.round(subjects.at(-1)!.accuracy * 100)}%.`,
      config: base(weakest.subject, [], "Zadania mieszane"),
    });
  }
  return out;
}

/* ── Share codes (retired) ───────────────────────────────────────────────── */

/*
 * Trainings are shared by link only (encodeSharedTraining below). The code
 * lookup stays solely because the data source still declares it
 * (lib/dashboard/data/source.ts `findTrainingByCode`, contract.ts
 * `SharedTrainingDTO`); nothing in the UI creates or asks for a code any
 * more, so it finds only codes saved by older builds.
 */

const SHARE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const SHARE_CODE_LENGTH = 6;

/** A saved training by an old share code; null for anything else. */
export function findTrainingByCode(state: Pick<DashboardState, "templates" | "practices">, code: string): PracticeConfig | null {
  const wanted = code.trim().toUpperCase().replace(/[\s-]/g, "");
  if (wanted.length !== SHARE_CODE_LENGTH || ![...wanted].every((letter) => SHARE_CODE_ALPHABET.includes(letter))) return null;
  return state.templates.find((training) => training.shareCode === wanted) ?? state.practices.find((training) => training.shareCode === wanted) ?? null;
}

/* ── Share links ─────────────────────────────────────────────────────────── */

/**
 * A training's settings as a share link carries them (/dashboard/training/new?t=…), so it opens for anyone,
 * in any browser: the subject, topics, level, mode, length, split and question kinds, and the sender's exam
 * and level for reference. Never profile data, answers or history.
 */
export type SharedTraining = {
  subject: SubjectId;
  topicIds: string[];
  difficulty: Difficulty;
  mode: PracticeMode;
  count: number;
  exam?: "e8" | "matura";
  level?: Level;
  split?: { shares: number[]; order: "mixed" | "sequence" };
  kinds?: QuestionKind[];
  /** The builder's other settings; the split keeps its own field, as older links have it. */
  setup?: TrainingSetup;
};

/** The longest payload a link may carry; anything longer is refused before it is read. */
export const SHARE_LINK_MAX = 4096;
const QUESTION_KINDS: QuestionKind[] = ["choice", "numeric", "text", "open"];

function toBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string) {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/** A shared training as it is stored and sent (version 1), short field names. */
export function sharedTrainingData(training: SharedTraining) {
  return {
    v: 1,
    s: training.subject,
    t: training.topicIds,
    d: training.difficulty,
    m: training.mode,
    n: training.count,
    ...(training.exam ? { e: training.exam } : {}),
    ...(training.level ? { l: training.level } : {}),
    ...(training.split ? { p: training.split } : {}),
    ...(training.kinds?.length ? { k: training.kinds } : {}),
    ...(training.setup ? { a: training.setup } : {}),
  };
}

/** The payload of a share link: its data as compact JSON, base64url. */
export function encodeSharedTraining(training: SharedTraining) {
  return toBase64Url(JSON.stringify(sharedTrainingData(training)));
}

/**
 * A share link's payload read back, or null when it is not a training: every field is checked against what
 * the dashboard knows (unknown topics dropped, the length kept within 1–PRACTICE_MAX), and anything else —
 * too long, not base64url, not JSON, a wrong version or value — is refused whole.
 */
export function decodeSharedTraining(payload: string): SharedTraining | null {
  if (!payload || payload.length > SHARE_LINK_MAX || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  let data: unknown;
  try {
    data = JSON.parse(fromBase64Url(payload));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  if (raw.v !== 1) return null;
  const subject = SUBJECT_IDS.find((id) => id === raw.s);
  const difficulty = (Object.keys(DIFFICULTY_LABEL) as Difficulty[]).find((value) => value === raw.d);
  const mode = (Object.keys(MODE_LABEL) as PracticeMode[]).find((value) => value === raw.m);
  if (!subject || !difficulty || !mode || typeof raw.n !== "number" || !Number.isFinite(raw.n)) return null;
  const topicIds = Array.isArray(raw.t) ? [...new Set(raw.t.filter((id): id is string => typeof id === "string" && Object.hasOwn(TOPICS, id) && TOPICS[id].subject === subject))].slice(0, 100) : [];
  const training: SharedTraining = { subject, topicIds, difficulty, mode, count: Math.min(PRACTICE_MAX, Math.max(1, Math.round(raw.n))) };
  if (raw.e === "e8" || raw.e === "matura") training.exam = raw.e;
  if (raw.l === "basic" || raw.l === "extended") training.level = raw.l;
  const split = raw.p as { shares?: unknown; order?: unknown } | undefined;
  if (split && typeof split === "object" && Array.isArray(split.shares) && (split.order === "mixed" || split.order === "sequence")) {
    const shares = split.shares.filter((share): share is number => typeof share === "number" && Number.isInteger(share) && share > 0 && share <= 100);
    if (shares.length === split.shares.length && shares.length === topicIds.length && shares.reduce((sum, share) => sum + share, 0) === 100) training.split = { shares, order: split.order };
  }
  if (Array.isArray(raw.k)) {
    const kinds = QUESTION_KINDS.filter((kind) => (raw.k as unknown[]).includes(kind));
    if (kinds.length) training.kinds = kinds;
  }
  const setup = readSetup(raw.a, topicIds.length);
  if (setup) training.setup = setup;
  return training;
}

/* ── Simulations ─────────────────────────────────────────────────────────── */

/** How many simulations the plan still allows: the Free trial once, Pro's four this month, Max without limit. */
/** Simulation sittings started in the plan's allowance period: ever on Free, this calendar month on Pro and Max. */
export function simulationsUsed(state: DashboardState, now = new Date()) {
  const limits = PLAN_LIMITS[state.plan];
  return state.simulations.filter((attempt) => {
    if (limits.simulationsPer === "total") return true;
    const date = new Date(attempt.startedAt);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }).length;
}

export function simulationsLeft(state: DashboardState, now = new Date()): number | null {
  const limits = PLAN_LIMITS[state.plan];
  if (limits.simulations === null) return null;
  return Math.max(0, limits.simulations - simulationsUsed(state, now));
}

/** Korepetytor AI's numbers for a plan: the server's (`state.ai`, private.plan_settings) once read, the shared defaults before. */
export function aiPlan(state: Pick<DashboardState, "plan" | "ai">, plan: PlanTier = state.plan): AiPlan {
  return state.ai?.plans[plan] ?? DEFAULT_AI_PLANS[plan];
}

/**
 * Study sessions opened today, of the plan's daily number (`used`, `limit`), and how many can still be opened. `by`
 * says what stops them: the day, or the month's AI budget ("month": none left whatever today says, 29 Nov). No weekly
 * cap since 29 Nov.
 */
export function sessionsLeft(state: DashboardState, now = new Date()) {
  const used = state.usage.day === dayKey(now) ? (state.usage.sessions ?? 0) : 0;
  const limit = aiPlan(state).sessionsDaily;
  const month = !!state.ai?.monthExhausted;
  return { used, limit, left: month ? 0 : Math.max(0, limit - used), by: (month ? "month" : "day") as "day" | "month" };
}

const RENEWAL = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", timeZone: "Europe/Warsaw" });

/** The month's AI budget is spent: the one line every AI entry point shows, with the renewal date. */
export function monthLimitMessage(renewsOn: string | undefined, now = new Date()) {
  const day = renewsOn ?? monthRenewal(now);
  return `Limit wyczerpany do odnowienia ${RENEWAL.format(new Date(`${day}T12:00:00Z`))}.`;
}

/** What to say once no study session can be opened, by what stops it. */
export function limitMessage(by: "day" | "month", state?: Pick<DashboardState, "ai">) {
  return by === "month" ? monthLimitMessage(state?.ai?.renewsOn) : "Limit sesji na dziś wykorzystany. Wróć jutro.";
}

/**
 * The study sessions still to open, as every AI limit is told (2026-11-16): "zostało 9 z 10 na dziś"; null when none
 * are left (`limitMessage` then).
 */
export function sessionsLeftText({ left, limit }: { left: number; limit: number }) {
  if (left <= 0) return null;
  return `zostało ${left} z ${limit} na dziś`;
}

export function sessionLimitMessage(state: DashboardState, now = new Date()) {
  return limitMessage(sessionsLeft(state, now).by, state);
}

/* ── Study sessions ──────────────────────────────────────────────────────── */

/**
 * A message's share of a session's context, in estimated tokens: about four characters a token, plus 40
 * for each step the tutor shows it took and 60 for a reply's own overhead. A "dzięki" costs next to
 * nothing; a long worked explanation, hundreds.
 */
export function estimateTokens(text: string, { reply = false, steps = 0 }: { reply?: boolean; steps?: number } = {}) {
  return Math.ceil(text.length / 4) + steps * 40 + (reply ? 60 : 0);
}

/** One message's cost, as `estimateTokens` counts it. */
export function messageCost(message: { role: "user" | "assistant"; text: string; steps?: string[] }) {
  return estimateTokens(message.text, { reply: message.role === "assistant", steps: message.steps?.length ?? 0 });
}

/** Whether a conversation is shown in an exam profile: its own, or any when it has none. */
export const inProfile = (chat: Pick<Chat, "profileId">, profileId: string) => !chat.profileId || chat.profileId === profileId;

/**
 * The student's own messages in a conversation, as the plan's messages per session count them, the same rule as the
 * server's: not the app's own lines, not a message the guard refused (the server never keeps one), and never the
 * consent answer (the server doesn't keep it as a message either; the app never adds one).
 */
export const askedIn = (chat: Chat) => chat.messages.filter((message) => message.role === "user" && !message.local && !message.refused).length;

/**
 * Where a conversation stands as a study session: `new` before the student's first message (opening it
 * takes one of the day's sessions), `open`, `asked` once the plan's messages per session are used (29 Nov),
 * `full` once its context is spent (only a safety net now), or `closed` once left. A conversation from before
 * sessions, with messages and no session, reads as closed. A question that got no answer was never in a session.
 */
export function sessionOf(chat: Chat | null | undefined, state: Pick<DashboardState, "plan" | "ai">) {
  const { messagesPerSession } = aiPlan(state);
  const budget = contextBudget(messagesPerSession, DEFAULT_AI_CALLS[state.plan].replyTokens);
  const used = chat?.session?.used ?? 0;
  const asked = chat ? askedIn(chat) : 0;
  const phase: "new" | "open" | "asked" | "full" | "closed" =
    !chat || (!chat.session && !chat.messages.some((message) => !message.local && !message.refused)) ? "new" : !chat.session ? "closed" : asked >= messagesPerSession && !chat.messages.at(-1)?.streaming && chat.messages.at(-1)?.role === "assistant" ? "asked" : used >= budget ? "full" : chat.session.closedAt ? "closed" : "open";
  // The meter (E6): the share of this session's messages used, never a token budget the student can't steer.
  return { phase, used, budget, share: Math.min(1, asked / messagesPerSession), asked, messages: messagesPerSession };
}

/**
 * Whether a course's unwritten steps can't be opened: the month's AI budget is spent, the guard closed the
 * conversation, or a practice exam is running. A session whose messages are used, or that was left, still opens them (20 Dec 2026); nothing is taken from the day.
 */
export const stepsStopped = (chat: Chat, state: DashboardState) => sessionsLeft(state).by === "month" || !!chat.session?.guarded || !!chat.testLimit || !!runningSitting(state);

/**
 * The practice exam the student is sitting now: opened, not handed in, its time not up. While there is one the tutor
 * answers nothing in any conversation (AI2-LAST item 1); the server decides the same from its own rows.
 */
export const runningSitting = (state: Pick<DashboardState, "simulations">, now = Date.now()) => state.simulations.find((attempt) => attempt.status === "in_progress" && !attempt.sealed && Date.parse(attempt.deadline) > now) ?? null;

/** What the tutor's bar says meanwhile. */
export const SITTING_LINE = "Trwa symulacja. Korepetytor wróci, gdy oddasz arkusz.";

/* ── Labels ──────────────────────────────────────────────────────────────── */

/**
 * The levels a student can pick for a training, in the builder's order (2026-11-16). "advanced" stays in
 * `Difficulty` only for the sample bank's own question data; it is never offered.
 */
export const TRAINING_LEVELS: Difficulty[] = ["easy", "medium", "hard", "mixed"];

/** A level from anywhere (an older saved training, a link, the tutor) as one of the four: "advanced" is Trudny. */
export function trainingLevel(difficulty: Difficulty | undefined): Difficulty | undefined {
  return difficulty === "advanced" ? "hard" : difficulty;
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Łatwy", medium: "Średni", hard: "Trudny", advanced: "Zaawansowany", mixed: "Mieszany" };

export const MODE_LABEL: Record<PracticeMode, string> = { learning: "Nauka", test: "Test", review: "Powtórka" };

export const MODE_DETAIL: Record<PracticeMode, string> = {
  learning: "Podpowiedzi, wyjaśnienia i pomoc Korepetytora AI po każdej odpowiedzi.",
  test: "Sprawdź swoją wiedzę bez pomocy podczas rozwiązywania.",
  review: "Ćwicz swoje wcześniejsze błędy i słabsze obszary.",
};

/** "12 min", "1 h 5 min". */
export function formatMinutes(minutes: number) {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** "02:45", "1:02:45" — a clock. */
export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(hours ? 2 : 1, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

const DATE = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short" });
const DATE_LONG = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const formatDate = (iso: string) => DATE.format(new Date(iso));

/** The greeting for the hour: morning until ten, evening from six (Start's hero, Korepetytor AI's new conversation). */
export function helloFor(date: Date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return "Dzień dobry";
  if (hour >= 18 || hour < 5) return "Dobry wieczór";
  return "Cześć";
}
export const formatDateLong = (iso: string) => DATE_LONG.format(new Date(iso));
export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));

/** "przed chwilą", "5 min temu", "wczoraj", "3 dni temu", then the date. */
export function timeAgo(iso: string, now = new Date()) {
  const diff = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "przed chwilą";
  if (diff < 3600) return `${Math.floor(diff / 60)} min temu`;
  if (diff < 86_400) return `${Math.floor(diff / 3600)} godz. temu`;
  const days = Math.floor(diff / 86_400);
  if (days === 1) return "wczoraj";
  if (days < 7) return `${days} dni temu`;
  return formatDate(iso);
}
