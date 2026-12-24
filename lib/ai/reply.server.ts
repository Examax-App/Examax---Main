import "server-only";

import type { runTutor } from "@/lib/ai/gateway.server";
import { withoutEmoji } from "@/lib/ai/emoji";
import { estimateTokens } from "@/lib/ai/limits";
import { MAX_ASKS } from "@/lib/ai/actions";
import { ASK_TOOL, SentenceGate, type AskKind } from "@/lib/ai/permission";
import type { Outcome } from "@/lib/ai/tools.server";

/*
 * One reply of the tutor's, from the model to the student (AI-core items 0 and 3). It reads the model's stream to its
 * end and says how it ended, so the route never has to guess:
 *
 *   finished  the answer is whole, or it ends with a request for the app's pane
 *   cut       some of it was shown, then the ceiling, the time limit or a broken stream ended it: what was shown stays,
 *             up to the last whole sentence; the same when the student pressed "Zatrzymaj"
 *   failed    nothing was shown and nothing was asked: the question isn't counted
 *
 * Text goes out a sentence at a time (permission.ts SentenceGate): a permission question is never shown. When one was
 * written, or the student asked for something by name (a course, a training, a roadmap change, a note), and the pane for
 * it didn't open, one more short step must call the matching tool, with what was wrong the last time in its note
 * (AI-REAL item 1). Those steps are apart from the plan's tool steps, silent, one for each missing kind, MAX_ASKS at
 * most. What still can't be asked about ends in one plain line of the app's.
 * Emoji are taken out of everything shown (AI2 item 1): the instructions say none, and this is the floor.
 */

export type ReplyEnd = "finished" | "cut" | "failed";
export type ReplyResult = { text: string; end: ReplyEnd; /** Written to its own end: not stopped, broken off, out of time or ended by the plan's ceiling. */ whole: boolean; usage: { input: number; output: number }; error: unknown };

type Run = ReturnType<typeof runTutor>;

/** What was asked for by name and still has no pane: what the student can do about it. */
const ASK_AGAIN: Partial<Record<AskKind, string>> = {
  course: "Napisz, z którego tematu ma być kurs.",
  training: "Napisz, z którego tematu chcesz zadania.",
  roadmap: "Napisz, który temat zmienić w roadmapie i jak.",
  simulation: "Napisz, z którego przedmiotu ma być symulacja.",
  memory: "Napisz jednym zdaniem, co mam zapamiętać.",
};

export async function streamReply(input: {
  /** The reply itself. */
  start: () => Run;
  /** A line of the app's in place of the model's own words: only tasks were asked for, or a course was just allowed. */
  line?: string | null;
  /** The one step that must call the kind's tool; null when the tutor doesn't have it. `last`: what came of the call before. */
  force: (kind: AskKind, written: string, last?: Outcome) => Promise<Run | null>;
  /** Whether a request for the pane was made so far. */
  asked: () => boolean;
  /** What came of the last call for a kind; nothing when there was none. */
  outcome: (kind: AskKind) => Outcome | undefined;
  /** What the student asked for by name in this message: the app sees to it that each reaches the pane. */
  wanted?: AskKind[];
  /** The history's pane is open: the student answers it before anything else. */
  waiting?: () => boolean;
  /** A call the schema refused, which never reached the tool. */
  refused?: (tool: string, error: unknown) => void;
  /** A tool starts ("get_topic_guide"): the app says what is happening. */
  working?: (tool: string) => void;
  /** Whether the student stopped the reply. */
  stopped?: () => boolean;
  /** About how many tokens one step reads: a step that was stopped reports none, and they were spent all the same. */
  stepInput?: number;
  /** The text is only the overview before panes the app opens itself (AI-REAL item 10). */
  overview?: boolean;
  /** Whether an action of this kind was allowed in the conversation: only then may the text say it is there. */
  done?: (kind: AskKind) => boolean;
  /** Shows more text. */
  show: (text: string) => void;
}): Promise<ReplyResult> {
  const gate = new SentenceGate({ overview: input.overview, done: input.done });
  const usage = { input: 0, output: 0 };
  let text = "";
  let reason: string | null = null;
  let error: unknown = null;
  let between = false;
  let unreported = "";

  const out = (more: string) => {
    more = withoutEmoji(more);
    if (!more) return;
    // Words before a tool and after it are two paragraphs; nothing starts with a blank line.
    let next = between && text.trim() ? `\n\n${more.trimStart()}` : more;
    if (!text.trim()) next = next.trimStart();
    if (!next) return;
    between = false;
    text += next;
    input.show(next);
  };

  /** Reads one run to its end; `silent` takes its tool call only. */
  const read = async (run: Run, silent: boolean) => {
    try {
      for await (const part of run.stream) {
        if (input.stopped?.()) break;
        if (part.type === "text-delta" || part.type === "tool-input-delta") unreported += part.type === "text-delta" ? part.text : part.delta;
        if (part.type === "text-delta" && !silent) out(gate.push(part.text));
        else if (part.type === "tool-input-start") input.working?.(part.toolName);
        else if (part.type === "tool-call" && part.invalid) input.refused?.(part.toolName, part.error);
        else if (part.type === "finish-step") {
          unreported = "";
          usage.input += part.usage.inputTokens ?? 0;
          usage.output += part.usage.outputTokens ?? 0;
          if (!silent) {
            reason = part.finishReason;
            // A cut or broken step keeps its unfinished sentence back (below); a whole one ends here.
            if (!error && (reason === "stop" || reason === "tool-calls")) {
              out(gate.end());
              between = true;
            }
          }
        } else if (part.type === "error") error ??= part.error;
        else if (part.type === "abort") error ??= Object.assign(new Error("The reply took too long."), { name: "TimeoutError" });
      }
    } catch (failure) {
      error ??= failure;
    }
  };

  if (input.line) {
    out(input.line);
    between = true;
    reason = "stop";
  } else await read(input.start(), false);
  const stopped = !!input.stopped?.();
  if (stopped) {
    error = null;
    usage.input += input.stepInput ?? 0;
    usage.output += estimateTokens(unreported);
  }
  const cut = stopped || !!error || ["length", "error", "content-filter", "interrupted"].includes(reason ?? "");
  const rest = gate.end();
  // Cut short, the reply ends on its last whole sentence; with not one whole sentence, what there is stays.
  if (!cut || !text.trim()) out(rest);

  const wanted = input.wanted ?? [];
  const offered = gate.asked && gate.asked !== "unknown" ? [gate.asked] : [];
  // A reply that only reached its ceiling still gets its panes; one that was stopped or broke off doesn't.
  for (const kind of stopped || error || input.waiting?.() ? [] : [...new Set([...wanted, ...offered])].slice(0, MAX_ASKS)) {
    if (input.outcome(kind)?.settled) continue;
    if (input.stopped?.()) break;
    const run = await input.force(kind, `${text}${gate.held}`.trim(), input.outcome(kind));
    if (!run) continue;
    await read(run, true);
    if (input.stopped?.()) break;
    const outcome = input.outcome(kind);
    // The provider is down and nothing was said: a failed reply, not a question to the student.
    const down = !!error && !outcome && (error as Error).name !== "AI_ToolChoiceViolationError";
    if (down && !text.trim() && !input.asked()) break;
    const say = wanted.includes(kind) ? (outcome?.say ?? (outcome?.settled ? null : ASK_AGAIN[kind])) : null;
    if (say) {
      between = true;
      out(say);
    }
    // The answer stands without the pane when this step fails.
    if (text.trim() || input.asked()) error = null;
  }

  text = cut ? closed(text) : text.trim();
  const end: ReplyEnd = !text && !input.asked() ? "failed" : cut && !input.asked() ? "cut" : "finished";
  const whole = end !== "failed" && !stopped && !error && (reason === "stop" || (reason === "tool-calls" && input.asked()));
  return { text, end, whole, usage, error };
}

/** A reply cut inside a display formula or a list mark loses that open end, never shown as signs. */
function closed(text: string) {
  let kept = text;
  // Half a drawing is no drawing.
  if ((kept.match(/```/g)?.length ?? 0) % 2) kept = kept.slice(0, kept.lastIndexOf("```"));
  if ((kept.match(/\$\$/g)?.length ?? 0) % 2) kept = kept.slice(0, kept.lastIndexOf("$$"));
  return kept.replace(/\n\s*(?:[-*•]|\d+[.)]|#{1,6})?\s*$/, "").trim() || text.trim();
}

export const forcedTool = (kind: AskKind) => ASK_TOOL[kind];
