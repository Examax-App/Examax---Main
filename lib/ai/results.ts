import { inputTokensOf, resultsSchema, type ResultsBlock, type TutorPayload } from "@/lib/ai/context";
import { taskText, type TaskSource } from "@/lib/ai/taskText";

/*
 * The results of the one training or exam a conversation is about ("Omów", 24 Dec 2026), as the model reads them: one
 * short line per task, then the wrong ones whole, as far as the call's room goes. Pure: the rows come from
 * results.server.ts, which reads them for the signed-in student only and only after their consent.
 */

export type ResultRow = {
  /** 1-based place in the training; an exam's tasks go by the paper's own number. */
  n: string;
  topic: string | null;
  /** "unopened": never delivered to the student, so its text, key and solution aren't here either (24 Dec 2026). */
  result: "right" | "wrong" | "skipped" | "unmarked" | "unopened";
  points: number | null;
  max: number;
  seconds: number | null;
  /** What the student chose or typed: data, never an instruction. */
  answer: string | null;
  /** Null for an unopened one. */
  task: TaskSource | null;
  intro: string;
  key: unknown;
  solution: string | null;
};
export type ResultsHead = { kind: "training" | "exam"; source: string | null; subject: string };

const WORD: Record<ResultRow["result"], string> = { right: "dobrze", wrong: "źle", skipped: "pominięte", unmarked: "do oceny", unopened: "nieotwarte" };
const line = (row: ResultRow) =>
  [row.result === "unopened" ? `${row.n}. ${WORD.unopened}` : `${row.n}. ${row.topic ?? "bez tematu"}: ${WORD[row.result]}`, row.result === "unmarked" ? `max ${row.max} pkt` : `${row.points ?? 0}/${row.max} pkt`, ...(row.seconds !== null ? [`${row.seconds} s`] : [])].join(", ").slice(0, 200);

const ANSWER_CHARS = 600;
const SOLUTION_CHARS = 1200;
const TASK_TEXT_CHARS = 2400;

/**
 * Fits the results into `room` tokens (characters ÷ 3, as the call's cap is counted). Every task's line first; then
 * whole tasks: the one the student names (`asked`), then the wrong and skipped ones in order. `linesLeft` and
 * `wrongLeft` say what didn't fit. A task the student never opened keeps its line and is never given whole, not even
 * when they name it. Null when not even the score does.
 */
export function resultsOf(head: ResultsHead, rows: ResultRow[], room: number, asked: string | null = null): ResultsBlock | null {
  const count = (result: ResultRow["result"]) => rows.filter((row) => row.result === result).length;
  const missed = rows.filter((row) => row.result === "wrong" || row.result === "skipped");
  const block: ResultsBlock = {
    ...head,
    points: rows.reduce((sum, row) => sum + (row.points ?? 0), 0),
    max: rows.reduce((sum, row) => sum + row.max, 0),
    right: count("right"),
    wrong: count("wrong"),
    skipped: count("skipped"),
    unmarked: count("unmarked"),
    unopened: count("unopened"),
    tasks: [],
    whole: [],
    linesLeft: rows.length,
    wrongLeft: missed.length,
  };
  const size = () => inputTokensOf(JSON.stringify(block));
  if (size() > room) return null;
  const list = (from: ResultRow[]) => {
    block.tasks = [];
    for (const row of from.slice(0, 80)) {
      block.tasks.push(line(row));
      if (size() <= room) continue;
      block.tasks.pop();
      break;
    }
    block.linesLeft = rows.length - block.tasks.length;
  };
  list(rows);
  // Not all of them fit: the missed ones first.
  if (block.linesLeft) list([...missed, ...rows.filter((row) => !missed.includes(row))]);
  const first = asked ? rows.find((row) => row.n === asked && row.task) : undefined;
  for (const row of [...(first ? [first] : []), ...missed.filter((entry) => entry !== first)]) {
    if (block.whole.length === 20) break;
    if (!row.task) continue;
    const isMissed = missed.includes(row);
    block.whole.push({
      n: row.n,
      text: taskText(row.intro, row.task, TASK_TEXT_CHARS),
      studentAnswer: row.answer?.slice(0, ANSWER_CHARS) ?? null,
      key: row.key ?? null,
      solution: row.solution?.slice(0, SOLUTION_CHARS) ?? null,
    });
    if (isMissed) block.wrongLeft -= 1;
    if (size() <= room) continue;
    // The solution goes first: with the key and the task the tutor can still explain it.
    block.whole.at(-1)!.solution = null;
    if (size() <= room) continue;
    block.whole.pop();
    if (isMissed) block.wrongLeft += 1;
  }
  return resultsSchema.parse(block);
}

/**
 * The context with the results in it. The 30 days' history gives way to them: the talk is about one training, and
 * request_history still reads it. In the smallest room the summary of the older turns goes too, before the results do.
 */
export function withResults(payload: TutorPayload, head: ResultsHead, rows: ResultRow[], roomIn: (payload: TutorPayload) => number, asked: string | null = null): TutorPayload {
  const base = { ...payload, history: null };
  const results = resultsOf(head, rows, roomIn(base), asked);
  if (results?.tasks.length || !base.earlier) return { ...base, results };
  const bare = { ...base, earlier: null };
  return { ...bare, results: resultsOf(head, rows, roomIn(bare), asked) };
}
