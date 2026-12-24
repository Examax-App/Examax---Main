import "server-only";

import type { AttachmentRef, HistoryBlock, MemoryBlock, PaperAttachment, RoadmapBlock, StudentBlock, TaskAttachment, TutorPayload } from "@/lib/ai/context";
import { MEMORY_ITEMS, MEMORY_TOKENS, ROADMAP_TOPICS, askedNumber, inputTokensOf, roadmapSchema, tokensOf, tutorPayloadSchema } from "@/lib/ai/context";
import { PAPER_TOKENS } from "@/lib/ai/planDefaults";
import { TASK_CHARS, plain, taskText, type TaskSource } from "@/lib/ai/taskText";
import { CHAPTER_BY_ID, TOPICS, chapterFor, roadmapTopics } from "@/lib/dashboard/curriculum";
import { judge } from "@/lib/dashboard/engine";
import type { ExamProfile, TopicPrefs } from "@/lib/dashboard/types";
import type { TutorContext } from "@/lib/ai/store.server";
import { warsawDayStart } from "@/lib/dashboard/limits";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";

/*
 * Builds the model's one context (lib/ai/context.ts) for the signed-in student (round 2026-11-26, C1–C3). The
 * student's own client reads what RLS lets it; content the student can't read (keys, task text, topics) is read with
 * the secret client only after the student's own rows prove the right to it. Nothing personal is read at all.
 */

export const PAPER_KIND: Record<string, string> = { exam: "Arkusz CKE", probny: "Arkusz próbny CKE", diagnostyczny: "Arkusz diagnostyczny CKE", pokazowy: "Arkusz pokazowy CKE", informator: "Informator CKE", zbior: "Zbiór zadań CKE" };
const WARSAW_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
export const warsawDay = (at = new Date()) => WARSAW_DAY.format(at);

/** Exam, level, subjects, exam date, plan and what's left today. */
export async function studentBlock(ctx: TutorContext): Promise<StudentBlock> {
  const [profile, usage] = await Promise.all([
    ctx.student.from("profiles").select("active_exam_profile_id").eq("id", ctx.userId).maybeSingle(),
    ctx.student.from("ai_usage_daily").select("sessions_used").eq("user_id", ctx.userId).eq("day", warsawDay()).maybeSingle(),
  ]);
  const exam = profile.data?.active_exam_profile_id
    ? (await ctx.student.from("exam_profiles").select("exam_kind, level, exam_date, subjects").eq("id", profile.data.active_exam_profile_id).maybeSingle()).data
    : null;
  // Questions served today in counting sessions, as the practice limits count them (reviews and simulations aside).
  const { data: sessions } = await ctx.student.from("training_sessions").select("id, kind, mode").gte("started_at", warsawDayStart().toISOString());
  const counting = (sessions ?? []).filter((session) => session.kind !== "simulation" && session.mode !== "review" && session.mode !== "exam").map((session) => session.id);
  const served = counting.length ? ((await ctx.student.from("session_tasks").select("id", { count: "exact", head: true }).in("session_id", counting)).count ?? 0) : 0;
  const limits = PLAN_LIMITS[ctx.plan];
  const kind = exam?.exam_kind === "e8" || exam?.exam_kind === "matura" ? exam.exam_kind : null;
  return {
    exam: kind,
    level: kind === "matura" ? (exam?.level === "extended" ? "pr" : "pp") : null,
    subjects: ((exam?.subjects ?? []) as string[]).filter((subject): subject is "math" | "polish" | "english" => subject === "math" || subject === "polish" || subject === "english"),
    examDate: exam?.exam_date ?? null,
    plan: ctx.plan,
    limits: { sessionsLeft: Math.max(0, ctx.settings.plans[ctx.plan].sessionsDaily - (usage.data?.sessions_used ?? 0)), questionsLeft: Math.max(0, limits.questionsDaily - served) },
  };
}

/** The learning history (C2; a removed exam profile's sessions left out): the five weakest topics over 30 days, mistakes to review, the last ten results by topic. */
export async function historyBlock(ctx: TutorContext): Promise<HistoryBlock> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await ctx.student.from("attempts").select("task_id, correct, created_at, training_sessions!inner(profile_removed_at)").is("training_sessions.profile_removed_at", null).eq("status", "graded").gte("created_at", since).order("created_at", { ascending: false }).limit(1000);
  const rows = data ?? [];
  const taskIds = [...new Set(rows.map((row) => row.task_id))];
  const topicOf = new Map<string, string>();
  if (taskIds.length) {
    const { data: tags } = await ctx.service.from("task_topics").select("task_id, topics!inner(name, kind, parent:parent_id(name))").in("task_id", taskIds).eq("is_primary", true);
    for (const tag of (tags ?? []) as unknown as Array<{ task_id: string; topics: { name: string; kind: string; parent: { name: string } | null } }>) {
      topicOf.set(tag.task_id, tag.topics.kind === "concept" && tag.topics.parent ? tag.topics.parent.name : tag.topics.name);
    }
  }
  const byTopic = new Map<string, { right: number; answers: number }>();
  const latest = new Map<string, boolean>();
  const recent: HistoryBlock["recent"] = [];
  for (const row of rows) {
    if (!latest.has(row.task_id)) latest.set(row.task_id, row.correct === true);
    const topic = topicOf.get(row.task_id);
    if (!topic) continue;
    const entry = byTopic.get(topic) ?? { right: 0, answers: 0 };
    entry.answers += 1;
    if (row.correct) entry.right += 1;
    byTopic.set(topic, entry);
  }
  // The last ten results, one per topic in the order they came, as right / total within the 30 days.
  for (const row of rows) {
    const topic = topicOf.get(row.task_id);
    if (!topic || recent.some((entry) => entry.topic === topic)) continue;
    const entry = byTopic.get(topic)!;
    recent.push({ topic, right: entry.right, total: entry.answers });
    if (recent.length === 10) break;
  }
  return {
    weakTopics: [...byTopic.entries()]
      .filter(([, entry]) => entry.answers >= 3)
      .map(([topic, entry]) => ({ topic, accuracy: Math.round((entry.right / entry.answers) * 100), answers: entry.answers }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 5),
    mistakesToReview: [...latest.values()].filter((right) => !right).length,
    recent,
  };
}

const altsOf = (md: string) => [...md.matchAll(/!\[([^\]]+)\]\(asset:\d+\)/g)].map((match) => match[1].slice(0, 400));

/** An attachment the browser pointed at, resolved for this student; null when it isn't theirs or doesn't exist. */
export async function resolveAttachment(ctx: TutorContext, ref: AttachmentRef | null, message = ""): Promise<TaskAttachment | PaperAttachment | null> {
  if (!ref) return null;
  if (ref.kind === "task") {
    // The student's own session task (RLS), then the content with the secret client.
    const { data: pointed } = await ctx.student.from("session_tasks").select("id, task_id, delivered_at").eq("id", ref.sessionTaskId).maybeSingle();
    if (!pointed) return null;
    // Only a task they were given (delivered_at). The browser knows a task by its newest session, so one answered earlier
    // can point at a row not reached yet: the newest row they were given of the same task stands in for it.
    const own = pointed.delivered_at
      ? pointed
      : (await ctx.student.from("session_tasks").select("id, task_id").eq("task_id", pointed.task_id).not("delivered_at", "is", null).order("delivered_at", { ascending: false }).limit(1).maybeSingle()).data;
    if (!own) return null;
    const [{ data: task }, { data: answered }] = await Promise.all([
      ctx.service.from("tasks").select("number, content_md, choices, answer_spec, group_id, papers!inner(source_kind, cke_code, year)").eq("id", own.task_id).maybeSingle(),
      ctx.student.from("attempts").select("id").eq("session_task_id", own.id).in("status", ["graded", "awaiting_marking"]).limit(1).maybeSingle(),
    ]);
    if (!task) return null;
    const paper = (task as unknown as { papers: { source_kind: string; cke_code: string | null; year: number } }).papers;
    const intro = task.group_id ? ((await ctx.service.from("task_groups").select("intro_md").eq("id", task.group_id).maybeSingle()).data?.intro_md ?? "") : "";
    const md = [intro, task.content_md, ...(Array.isArray(task.choices) ? (task.choices as Array<{ md?: string }>).map((choice) => choice.md ?? "") : [])].join("\n\n");
    const attachment: TaskAttachment = { kind: "task", source: `${PAPER_KIND[paper.source_kind] ?? "Arkusz CKE"} · ${paper.cke_code ?? paper.year}`, number: task.number, text: taskText(intro, task), figures: altsOf(md).slice(0, 12), answered: !!answered };
    if (answered) {
      const [solution, explanation] = await Promise.all([
        ctx.service.from("task_solutions").select("answer, official_solution_md").eq("task_id", own.task_id).maybeSingle(),
        ctx.service.from("task_explanations").select("steps").eq("task_id", own.task_id).eq("status", "published").maybeSingle(),
      ]);
      attachment.key = solution.data?.answer ?? null;
      attachment.solution = solution.data?.official_solution_md?.slice(0, 6000) ?? null;
      attachment.steps = (explanation.data?.steps ?? []).slice(0, 20).map((step) => step.slice(0, 600));
    }
    return attachment;
  }
  // A whole paper: published only, its task list trimmed to half the plan's context budget.
  const { data: paper } = await ctx.service.from("papers").select("id, source_kind, cke_code, year").eq("slug", ref.slug).eq("status", "published").maybeSingle();
  if (!paper) return null;
  const { data: tasks } = await ctx.service.from("tasks").select("number, content_md, choices, answer_spec, task_groups(intro_md)").eq("paper_id", paper.id).eq("status", "published").order("source_page").order("number");
  const budget = PAPER_TOKENS[ctx.plan];
  const list: PaperAttachment["tasks"] = [];
  // The task the message asks about goes in full first (within the same budget); the list fills the rest.
  const number = askedNumber(message);
  const hit = number ? (tasks ?? []).find((task) => task.number === number) : undefined;
  const asked = hit ? { number: hit.number, text: taskText((hit as unknown as { task_groups?: { intro_md: string | null } | null }).task_groups?.intro_md ?? "", hit as TaskSource, Math.min(TASK_CHARS, budget * 2)) } : null;
  let used = asked ? tokensOf(asked.text) : 0;
  for (const task of tasks ?? []) {
    const entry = { number: task.number, text: plain(task.content_md).split("\n")[0].slice(0, 400) };
    used += tokensOf(entry.number + entry.text) + 4;
    if (used > budget || list.length === 60) break;
    list.push(entry);
  }
  return { kind: "paper", source: `${PAPER_KIND[paper.source_kind] ?? "Arkusz CKE"} · ${paper.cke_code ?? paper.year}`, tasks: list, trimmed: list.length < (tasks?.length ?? 0), asked };
}

/** Examax's automatic notes that say nothing of the student's results: their preferences and the exam they chose. */
const PLAIN_AUTO_KEY = /^(pref:|roadmap:exam$)/;
/**
 * Whether a note may reach the model without the history's consent (AI-core item 0): one the student wrote or allowed
 * always may; an automatic one only when it isn't drawn from their answers (weak and strong topics, mistakes, finished
 * chapters, when and what they practise). The student sees all of them in Pamięć AI either way.
 */
export const noteNeedsHistory = (note: { source: string; key: string | null }) => note.source === "auto" && !PLAIN_AUTO_KEY.test(note.key ?? "");

/**
 * Pamięć AI (E6): Max only, with "Korzystaj z pamięci" on. The newest items first, within MEMORY_TOKENS (characters ÷ 3)
 * and MEMORY_ITEMS; null otherwise. The student's own rows (RLS). `history`: whether the learning history is allowed.
 */
export async function memoryBlock(ctx: TutorContext, history: boolean): Promise<MemoryBlock | null> {
  if (ctx.plan !== "max") return null;
  const { data: settings } = await ctx.student.from("user_settings").select("ai_use_memory").eq("user_id", ctx.userId).maybeSingle();
  if (settings && settings.ai_use_memory === false) return null;
  const { data } = await ctx.student.from("tutor_memory").select("section, text, source, key, updated_at").order("updated_at", { ascending: false }).limit(200);
  const block: MemoryBlock = [];
  let used = 0;
  for (const row of (data ?? []) as Array<{ section: string; text: string; source: string; key: string | null }>) {
    if (!history && noteNeedsHistory(row)) continue;
    used += inputTokensOf(row.text) + 4;
    if (used > MEMORY_TOKENS || block.length === MEMORY_ITEMS) break;
    block.push({ section: row.section as MemoryBlock[number]["section"], text: row.text });
  }
  return block.length ? block : null;
}

/**
 * The roadmap for get_student_summary (E6): the active exam profile's chapters and topics in the roadmap's own order,
 * read only, at most ROADMAP_TOPICS topics (the ones not yet mastered first within each chapter). `withStatus` (Pro and
 * Max, with the history's consent) adds each topic's status, derived from the student's graded answers as the app
 * derives it (lib/dashboard/engine judge). Never a task, an answer or a date.
 */
export async function roadmapBlock(ctx: TutorContext, withStatus: boolean): Promise<RoadmapBlock | null> {
  const { data: me } = await ctx.student.from("profiles").select("active_exam_profile_id").eq("id", ctx.userId).maybeSingle();
  if (!me?.active_exam_profile_id) return null;
  const [{ data: row }, { data: prefRows }] = await Promise.all([
    ctx.student.from("exam_profiles").select("*").eq("id", me.active_exam_profile_id).maybeSingle(),
    ctx.student.from("user_topic_prefs").select("familiar, lesson_done, removed, added, priority, topics!inner(key)").eq("exam_profile_id", me.active_exam_profile_id),
  ]);
  if (!row) return null;
  const profile = { id: row.id, exam: row.exam_kind, level: row.level, extendedSubject: row.extended_subject ?? null, subjects: row.subjects, examDate: row.exam_date } as unknown as ExamProfile;
  const prefs: Record<string, TopicPrefs> = {};
  for (const pref of (prefRows ?? []) as unknown as Array<{ familiar: boolean; lesson_done: boolean; removed: boolean; added: boolean; priority: number | null; topics: { key: string } }>) {
    prefs[pref.topics.key] = { familiar: pref.familiar, lessonDone: pref.lesson_done, removed: pref.removed, added: pref.added, ...(pref.priority !== null ? { priority: pref.priority } : {}) } as TopicPrefs;
  }
  const topics = roadmapTopics(profile, prefs);

  // Each topic's answers, oldest first, when the status may be shown.
  const answers = new Map<string, Array<{ correct: boolean }>>();
  if (withStatus) {
    const { data: attempts } = await ctx.student.from("attempts").select("task_id, correct, created_at, training_sessions!inner(profile_removed_at)").is("training_sessions.profile_removed_at", null).eq("status", "graded").order("created_at").limit(2000);
    const taskIds = [...new Set((attempts ?? []).map((attempt) => attempt.task_id))];
    const topicOf = new Map<string, string>();
    if (taskIds.length) {
      const { data: tags } = await ctx.service.from("task_topics").select("task_id, topics!inner(key)").in("task_id", taskIds).eq("is_primary", true);
      for (const tag of (tags ?? []) as unknown as Array<{ task_id: string; topics: { key: string } }>) {
        // A concept's key rolls up to its topic (concept → topic → chapter).
        let key = tag.topics.key;
        while (key.includes(".") && !TOPICS[key]) key = key.slice(0, key.lastIndexOf("."));
        if (TOPICS[key]) topicOf.set(tag.task_id, key);
      }
    }
    for (const attempt of attempts ?? []) {
      const key = topicOf.get(attempt.task_id);
      if (key) answers.set(key, [...(answers.get(key) ?? []), { correct: attempt.correct === true }]);
    }
  }
  const statusOf = (key: string) => judge(answers.get(key) ?? [], !!prefs[key]?.familiar, !!prefs[key]?.lessonDone);

  const chapters = new Map<string, RoadmapBlock["chapters"][number]>();
  let kept = 0;
  let trimmed = false;
  // The ones still to learn first, so a cut keeps what matters next.
  const ordered = withStatus ? [...topics].sort((a, b) => Number(statusOf(a.id) === "mastered") - Number(statusOf(b.id) === "mastered")) : topics;
  for (const topic of ordered) {
    const chapterId = chapterFor(topic.id)?.id ?? topic.chapterId;
    const chapter = chapters.get(chapterId) ?? { key: chapterId, name: (CHAPTER_BY_ID[chapterId]?.name ?? topic.chapterName).slice(0, 120), ...(withStatus ? { done: 0 } : {}), topics: [] };
    chapters.set(chapterId, chapter);
    const status = withStatus ? statusOf(topic.id) : undefined;
    if (status === "mastered" && chapter.done !== undefined) chapter.done += 1;
    if (kept >= ROADMAP_TOPICS || chapter.topics.length >= 40) {
      trimmed = true;
      continue;
    }
    chapter.topics.push({ key: topic.id, name: topic.name.slice(0, 120), ...(status ? { status } : {}) });
    kept += 1;
  }
  return roadmapSchema.parse({ chapters: [...chapters.values()].slice(0, 30), trimmed });
}

/** The whole context, validated (a field the schema doesn't know fails here, never reaches the model). */
export async function buildPayload(ctx: TutorContext, input: { attachment: AttachmentRef | null; history: boolean; message?: string; earlier?: string | null }): Promise<TutorPayload> {
  const [student, attachment, history, memory] = await Promise.all([studentBlock(ctx), resolveAttachment(ctx, input.attachment, input.message), input.history ? historyBlock(ctx) : Promise.resolve(null), memoryBlock(ctx, input.history)]);
  return tutorPayloadSchema.parse({ student, attachment, history, memory, earlier: input.earlier ?? null });
}
