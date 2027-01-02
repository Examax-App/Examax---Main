import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildGuide, findTarget, type GuideRequirement, type GuideSubject, type GuideTask, type TopicGuide } from "@/lib/ai/topicGuide";
import type { Database } from "@/lib/dashboard/data/db.types";
import { bankExams } from "@/lib/dashboard/data/map";

/*
 * The topic guide's rows, read with the server's key (students can't read a task's topics or requirements). Only the
 * columns named here leave the database: no content, choices, answer, solution, steps or mistakes.
 */

type Db = SupabaseClient<Database>;
type TagRow = { topic_id: string; is_primary: boolean; tasks: { id: string; type: string; difficulty: string | null; papers: { year: number; source_kind: string } } };

/** The curriculum changes with an import, not with a question: one guide is read once in ten minutes. */
const KEPT = new Map<string, { at: number; guide: TopicGuide }>();
const KEEP_MS = 10 * 60_000;

const ok = <T>({ data, error }: { data: T | null; error: { code?: string } | null }): T => {
  if (error || data === null) throw new Error(`topic guide: ${error?.code ?? "no data"}`, { cause: error });
  return data;
};

/** The guide for a topic's key or name; null when the curriculum has no such topic. */
export async function topicGuide(service: Db, subject: GuideSubject, asked: string, exam: "e8" | "matura", level: "basic" | "extended" | null): Promise<TopicGuide | null> {
  const target = findTarget(subject, asked);
  if (!target) return null;
  const codes = bankExams(exam, level);
  const id = `${codes.join()}:${target.key}`;
  const kept = KEPT.get(id);
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.guide;

  // The topic with its concepts, or the one concept.
  const topics = ok(await service.from("topics").select("id, key").or(`key.eq.${target.key},key.like.${target.key}.*`));
  const keyOf = new Map(topics.map((topic) => [topic.id, topic.key]));
  const topicIds = [...keyOf.keys()];
  const [tagRows, paperRows] = await Promise.all([
    service
      .from("task_topics")
      .select("topic_id, is_primary, tasks!inner(id, type, difficulty, papers!inner(year, source_kind, exams!inner(code)))")
      .in("topic_id", topicIds)
      .eq("tasks.status", "published")
      .is("tasks.duplicate_of", null)
      .is("tasks.outside_requirements", null)
      .eq("tasks.papers.status", "published")
      .in("tasks.papers.exams.code", codes),
    service.from("papers").select("year, subjects!inner(code), exams!inner(code)").eq("status", "published").eq("source_kind", "exam").eq("subjects.code", subject).in("exams.code", codes),
  ]);

  const tasks = new Map<string, GuideTask>();
  for (const row of ok(tagRows) as unknown as TagRow[]) {
    const seen = tasks.get(row.tasks.id);
    // A concept is a tag of its own: a task that carries it is about it.
    const main = target.concept || row.is_primary || !!seen?.main;
    tasks.set(row.tasks.id, { id: row.tasks.id, type: row.tasks.type, difficulty: row.tasks.difficulty, year: row.tasks.papers.year, source: row.tasks.papers.source_kind, main, keys: [...(seen?.keys ?? []), keyOf.get(row.topic_id)!], idea: null, prerequisites: [] });
  }
  const mainIds = [...tasks.values()].filter((task) => task.main).map((task) => task.id);

  const requirements: GuideRequirement[] = [];
  if (mainIds.length) {
    const [notes, links] = await Promise.all([
      service.from("task_explanations").select("task_id, idea:tutor_notes->>key_idea, prerequisites:tutor_notes->prerequisites").in("task_id", mainIds),
      service.from("task_requirements").select("task_id, requirement_id, requirements!inner(code, description, parent_id)").in("task_id", mainIds),
    ]);
    for (const row of ok(notes) as unknown as Array<{ task_id: string; idea: string | null; prerequisites: unknown }>) {
      const task = tasks.get(row.task_id)!;
      task.idea = row.idea;
      task.prerequisites = Array.isArray(row.prerequisites) ? row.prerequisites.filter((key) => typeof key === "string") : [];
    }
    const linked = ok(links) as unknown as Array<{ task_id: string; requirement_id: string; requirements: { code: string; description: string; parent_id: string | null } }>;
    const ids = [...new Set(linked.map((row) => row.requirement_id))];
    const sections = [...new Set(linked.flatMap((row) => row.requirements.parent_id ?? []))];
    const siblings = sections.length ? ok(await service.from("requirements").select("id, parent_id").in("parent_id", sections)) : [];
    const sectionOf = new Map(siblings.map((row) => [row.id, row.parent_id]));
    const wanted = [...new Set([...ids, ...sectionOf.keys()])];
    // Every task linked to each requirement and its section, so one that belongs to another topic can be told apart.
    const all = ids.length ? (ok(await service.from("task_requirements").select("requirement_id, task_id, tasks!inner(papers!inner(exams!inner(code)))").in("requirement_id", wanted).eq("tasks.status", "published").in("tasks.papers.exams.code", codes)) as unknown as Array<{ requirement_id: string; task_id: string }>) : [];
    const mine = new Set(mainIds);
    for (const requirementId of ids) {
      const own = linked.filter((row) => row.requirement_id === requirementId);
      const section = own[0].requirements.parent_id;
      const beside = section ? all.filter((row) => sectionOf.get(row.requirement_id) === section) : [];
      requirements.push({
        code: own[0].requirements.code,
        text: own[0].requirements.description,
        year: Math.max(...own.map((row) => tasks.get(row.task_id)!.year)),
        here: own.length,
        total: all.filter((row) => row.requirement_id === requirementId).length,
        section: section ? { here: beside.filter((row) => mine.has(row.task_id)).length, total: beside.length } : null,
      });
    }
  }

  const guide = buildGuide(target, exam === "e8" ? "egzamin ósmoklasisty" : level === "extended" ? "matura podstawowa i rozszerzona" : "matura podstawowa", subject, {
    tasks: [...tasks.values()],
    requirements,
    years: (ok(paperRows) as Array<{ year: number }>).map((paper) => paper.year),
  });
  KEPT.set(id, { at: Date.now(), guide });
  return guide;
}
