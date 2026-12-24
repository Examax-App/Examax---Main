/*
 * The topic guide gives nothing away (AI-TEACH item 1, 20 Dec 2026): builds get_topic_guide for every topic and concept
 * at every exam level from examax-dev and holds it against every published task.
 *
 *   pnpm ai:guide          the check
 *   pnpm ai:guide --list   and every line of `ideas` it lets through, to read by eye
 *
 * Reads only. No model, no key to a provider.
 */
const { devClient } = await import("@/scripts/cke/env");
const { topicGuide } = await import("@/lib/ai/topicGuide.server");
const { guideTargets, safeIdea } = await import("@/lib/ai/topicGuide");

const service = devClient() as unknown as Parameters<typeof topicGuide>[0];
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}`);
  if (!ok) failures += 1;
};

/** A reading of a whole table: the API hands out at most 1 000 rows at once. */
async function every<T>(table: string, columns: string, order: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await service.from(table as "tasks").select(columns).order(order as "id").range(from, from + 499);
    if (error) throw new Error(`${table}: ${error.code}`);
    rows.push(...(data as unknown as T[]));
    if (data.length < 500) return rows;
  }
}
type Task = { id: string; content_md: string; choices: unknown };
const [tasks, solutions, notes] = await Promise.all([
  every<Task>("tasks", "id, content_md, choices", "id"),
  every<{ task_id: string; answer: unknown; official_solution_md: string | null }>("task_solutions", "task_id, answer, official_solution_md", "task_id"),
  every<{ task_id: string; steps: string[] | null; mistakes: string[] | null; hints: string[] | null; tutor_notes: { ask_first?: unknown } | null }>("task_explanations", "task_id, steps, mistakes, hints, tutor_notes", "task_id"),
]);

const flat = (value: unknown): string => (value === null || value === undefined ? "" : typeof value === "object" ? Object.values(value).map(flat).join(" | ") : String(value));
const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** Every run of five words in the bank's hidden or unseen text. */
const RUN = 5;
const hidden = new Set<string>();
const hide = (texts: string[]) => {
  for (const text of texts) {
    const list = wordsOf(text);
    for (let at = 0; at + RUN <= list.length; at += 1) hidden.add(list.slice(at, at + RUN).join(" "));
  }
};
/** Read one by one, 20 Dec 2026: the names of textbook rules, which a solution spells the same way. Any other match fails. */
const RULE_NAMES = new Set(["Suma logarytmów o tej samej podstawie", "Różnica logarytmów o tej samej podstawie", "Wzór na n-ty wyraz ciągu arytmetycznego", "Wzór na n-ty wyraz ciągu geometrycznego"]);
for (const task of tasks) hide([task.content_md, flat(task.choices)]);
for (const row of solutions) hide([flat(row.answer), row.official_solution_md ?? ""]);
for (const row of notes) hide([...(row.steps ?? []), ...(row.mistakes ?? []), ...(row.hints ?? []), flat(row.tutor_notes?.ask_first)]);
/** Short written answers ("mesjanizm"), which a line of the guide must not name outside maths. */
const answers = new Set(solutions.map((row) => wordsOf(flat(row.answer)).join(" ")).filter((answer) => answer.length > 3));

const KEYS = "concepts,exam,ideas,key,name,papers,prerequisites,requirements,tasks";
const shown = new Map<string, Set<string>>();
let guides = 0;
let largest = { key: "", size: 0 };
const bad = { shape: [] as string[], unsafe: [] as string[], run: [] as string[], answer: [] as string[], digit: [] as string[] };
const jobs = (["math", "polish", "english"] as const).flatMap((subject) => guideTargets(subject).flatMap((target) => ([["e8", null], ["matura", "basic"], ["matura", "extended"]] as const).map(([exam, level]) => ({ subject, target, exam, level }))));
const one = async ({ subject, target, exam, level }: (typeof jobs)[number]) => {
  const guide = await topicGuide(service, subject, target.key, exam, level);
  if (!guide) return void bad.shape.push(`${target.key}: no guide`);
  guides += 1;
  const size = JSON.stringify(guide).length;
  if (size > largest.size) largest = { key: `${guide.exam}: ${target.key}`, size };
  if (Object.keys(guide).sort().join() !== KEYS) bad.shape.push(target.key);
  for (const line of guide.ideas) {
    shown.set(subject, (shown.get(subject) ?? new Set()).add(line));
    if (!safeIdea(line)) bad.unsafe.push(line);
    if (/\d/.test(line)) bad.digit.push(line);
    if (answers.has(wordsOf(line).join(" "))) bad.answer.push(line);
    const list = wordsOf(line);
    if (!RULE_NAMES.has(line)) for (let at = 0; at + RUN <= list.length; at += 1) if (hidden.has(list.slice(at, at + RUN).join(" "))) bad.run.push(line);
  }
};
// Eight at a time: quick, and light on the dev project.
for (let at = 0; at < jobs.length; at += 8) await Promise.all(jobs.slice(at, at + 8).map(one));
const named = (list: string[]) => (list.length ? `: ${[...new Set(list)].slice(0, 12).join(" / ")}` : "");
check(guides > 200 && !bad.shape.length, `${guides} guides built, each with the agreed fields only${named(bad.shape)}`);
check(!bad.unsafe.length && !bad.digit.length, `no line carries a number, a sign or a name${named([...bad.unsafe, ...bad.digit])}`);
check(!bad.answer.length, `no line is a task's answer${named(bad.answer)}`);
check(!bad.run.length, `no line shares five words in a row with a task, its choices, answer, solution, steps or mistakes${named(bad.run)}`);
check(largest.size < 4500, `the largest guide is ${largest.size} characters (about ${Math.ceil(largest.size / 3)} tokens): ${largest.key}`);

if (process.argv.includes("--list")) for (const [subject, lines] of shown) console.log(`\n${subject} (${lines.size})\n${[...lines].sort().join("\n")}`);
console.log(failures ? `\n${failures} failed` : "\nall good");
process.exit(failures ? 1 : 0);
