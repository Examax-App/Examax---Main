import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pool } from "@/lib/ai/course";
import type { Database } from "@/lib/dashboard/data/db.types";
import { bankExams } from "@/lib/dashboard/data/map";

/*
 * The tasks a course may use (AI-core item 6), read with the server's key: ids, difficulty and year only, never a
 * task's content, key or solution. Published tasks of the student's own exam, each once (no duplicates), without the
 * ones a running simulation holds.
 */

type Db = SupabaseClient<Database>;
type Row = { is_primary: boolean; topics: { key: string }; tasks: { id: string; difficulty: string | null; papers: { year: number } } };

const ok = <T>({ data, error }: { data: T | null; error: { code?: string } | null }): T => {
  if (error || data === null) throw new Error(`course: ${error?.code ?? "no data"}`, { cause: error });
  return data;
};

/** One pool per target: a topic with its concepts, or a single concept. */
export async function coursePools(service: Db, userId: string, targets: Array<{ key: string; name: string; concept: boolean }>, exam: "e8" | "matura", level: "basic" | "extended" | null): Promise<Map<string, Pool>> {
  const codes = bankExams(exam, level);
  const topics = ok(await service.from("topics").select("id, key").or(targets.map(({ key }) => `key.eq.${key},key.like.${key}.*`).join(",")));
  const [tags, answered, locked] = await Promise.all([
    service
      .from("task_topics")
      .select("is_primary, topics!inner(key), tasks!inner(id, difficulty, papers!inner(year, exams!inner(code)))")
      .in("topic_id", topics.map((topic) => topic.id))
      .eq("tasks.status", "published")
      .is("tasks.duplicate_of", null)
      .is("tasks.outside_requirements", null)
      .eq("tasks.papers.status", "published")
      .in("tasks.papers.exams.code", codes),
    service.from("attempts").select("task_id").eq("user_id", userId).order("created_at", { ascending: false }).limit(1000),
    service.from("session_tasks").select("task_id, training_sessions!inner(user_id, kind, status, deadline)").eq("training_sessions.user_id", userId).eq("training_sessions.kind", "simulation").eq("training_sessions.status", "in_progress").gt("training_sessions.deadline", new Date().toISOString()),
  ]);
  const seen = new Set(ok(answered).map((row) => row.task_id));
  const held = new Set((ok(locked) as unknown as Array<{ task_id: string }>).map((row) => row.task_id));
  const rows = ok(tags) as unknown as Row[];
  // Asked for by its topic, a course's concept steps prefer tasks whose main topic is the course's.
  const mainly = new Set(rows.filter((row) => row.is_primary).map((row) => row.tasks.id));
  return new Map(
    targets.map((target) => {
      const tasks: Pool["tasks"] = [];
      const at = new Map<string, number>();
      for (const row of rows) {
        if (row.topics.key !== target.key && !row.topics.key.startsWith(`${target.key}.`)) continue;
        if (held.has(row.tasks.id)) continue;
        // A course on one concept: a task that carries its tag is about it.
        const main = row.is_primary || (target.concept && (targets[0].concept || mainly.has(row.tasks.id)));
        const known = at.get(row.tasks.id);
        if (known !== undefined) tasks[known].main ||= main;
        else at.set(row.tasks.id, tasks.push({ id: row.tasks.id, difficulty: row.tasks.difficulty, main, seen: seen.has(row.tasks.id), year: row.tasks.papers.year }) - 1);
      }
      return [target.key, { key: target.key, name: target.name, tasks }];
    }),
  );
}

/** Of these tasks, the ones still published, in their order: what a course's step starts with later on. */
export async function stillPublished(service: Db, ids: string[]) {
  const rows = ok(await service.from("tasks").select("id, papers!inner(status)").in("id", ids).eq("status", "published").eq("papers.status", "published"));
  const there = new Set(rows.map((row) => row.id));
  return ids.filter((id) => there.has(id));
}

