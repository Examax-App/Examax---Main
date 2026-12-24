import "server-only";

import type { ResultRow, ResultsHead } from "@/lib/ai/results";
import { PAPER_KIND } from "@/lib/ai/context.server";
import type { TutorContext } from "@/lib/ai/store.server";

/*
 * One finished training's or exam's results for "Omów" (24 Dec 2026). The browser sends only the session's id; the
 * session, its tasks and the answers are read with the student's own client (RLS), and only then the tasks' text, keys
 * and solutions with the server's. Another student's id, an unfinished training, a running exam and one of a removed
 * exam profile read as nothing. Never a name, an e-mail, a photo or the student's own title.
 */

export type FinishedSession = { id: string; kind: string; paper_id: string | null; subject_id: string };

export async function finishedSession(ctx: TutorContext, sessionId: string): Promise<FinishedSession | null> {
  const { data } = await ctx.student.from("training_sessions").select("id, kind, paper_id, subject_id").eq("id", sessionId).eq("user_id", ctx.userId).eq("status", "completed").is("profile_removed_at", null).maybeSingle();
  return data;
}

/** A read that failed is never an empty answer: the tutor would say everything was skipped. */
function read<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

/**
 * The call is made only once the student has allowed it (the route: access === "allow"). A task never delivered to them
 * (`delivered_at`, the rule of 20261212150000_my_history_delivered) gives its number and maximum only, so the score is
 * the report's; its text, topic, key and solution aren't read at all. Throws when any read fails.
 */
export async function sessionResults(ctx: TutorContext, session: FinishedSession): Promise<{ head: ResultsHead; rows: ResultRow[] }> {
  const [placedRead, attemptsRead, subjectRead, paperRead] = await Promise.all([
    ctx.student.from("session_tasks").select("id, task_id, position, delivered_at").eq("session_id", session.id).order("position"),
    ctx.student.from("attempts").select("session_task_id, answer_raw, status, correct, points, time_ms, try_number").eq("session_id", session.id).neq("status", "superseded").order("try_number"),
    ctx.service.from("subjects").select("code").eq("id", session.subject_id).maybeSingle(),
    session.paper_id ? ctx.service.from("papers").select("source_kind, cke_code, year").eq("id", session.paper_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const placed = read(placedRead) ?? [];
  const attempts = read(attemptsRead) ?? [];
  const subject = read(subjectRead);
  const paper = read(paperRead);
  const reached = placed.filter((row) => row.delivered_at).map((row) => row.task_id);
  const [worthRead, tasksRead, solutionsRead, tagsRead] = await Promise.all([
    ctx.service.from("tasks").select("id, number, max_points").in("id", placed.map((row) => row.task_id)),
    ctx.service.from("tasks").select("id, content_md, choices, answer_spec, task_groups(intro_md)").in("id", reached),
    ctx.service.from("task_solutions").select("task_id, answer, official_solution_md").in("task_id", reached),
    ctx.service.from("task_topics").select("task_id, topics!inner(name, kind, parent:parent_id(name))").in("task_id", reached).eq("is_primary", true),
  ]);
  const worth = new Map((read(worthRead) ?? []).map((task) => [task.id, task]));
  const byTask = new Map((read(tasksRead) ?? []).map((task) => [task.id, task]));
  const keys = new Map((read(solutionsRead) ?? []).map((solution) => [solution.task_id, solution]));
  const topics = new Map(((read(tagsRead) ?? []) as unknown as Array<{ task_id: string; topics: { name: string; kind: string; parent: { name: string } | null } }>).map((tag) => [tag.task_id, tag.topics.kind === "concept" && tag.topics.parent ? tag.topics.parent.name : tag.topics.name]));
  // The last attempt that stands, as the report counts it.
  const answers = new Map(attempts.map((attempt) => [attempt.session_task_id, attempt]));
  const exam = session.kind === "simulation";
  const rows = placed.flatMap((row, index): ResultRow[] => {
    const known = worth.get(row.task_id);
    if (!known) return [];
    const place = { n: exam ? known.number : String(index + 1), max: Number(known.max_points) };
    const task = row.delivered_at ? byTask.get(row.task_id) : undefined;
    if (!task) return [{ ...place, topic: null, result: "unopened", points: 0, seconds: null, answer: null, task: null, intro: "", key: null, solution: null }];
    const attempt = answers.get(row.id);
    const points = attempt?.status === "graded" ? Number(attempt.points ?? 0) : null;
    const result = !attempt ? "skipped" : attempt.status !== "graded" ? "unmarked" : attempt.correct ? "right" : "wrong";
    const solution = keys.get(row.task_id);
    return [{ ...place, topic: topics.get(row.task_id) ?? null, result, points, seconds: attempt?.time_ms ? Math.round(attempt.time_ms / 1000) : null, answer: attempt?.answer_raw ?? null, task, intro: (task as unknown as { task_groups?: { intro_md: string | null } | null }).task_groups?.intro_md ?? "", key: solution?.answer ?? null, solution: solution?.official_solution_md ?? null }];
  });
  return { head: { kind: exam ? "exam" : "training", source: paper ? `${PAPER_KIND[paper.source_kind] ?? "Arkusz CKE"} · ${paper.cke_code ?? paper.year}` : null, subject: subject?.code ?? "" }, rows };
}
