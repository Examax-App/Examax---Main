/*
 * A CKE task as the tutor's model reads it: its shared source text, the question, and the options or statements the bank
 * keeps in columns of their own. One place for every way a task reaches the model (an attached task, the task a message
 * names in an attached paper, get_task_help), checked over the whole bank by `pnpm ai:mock`. Never the key.
 */

/** The most characters a task may take; past it the source text is cut, never the question or its options. */
export const TASK_CHARS = 6000;
const CUT = "\n[dalsza część tekstu pominięta]\n\n";

/** Markdown marks and figure links out, figures kept as their alt text; formulas ($…$) and gaps (____) as they are. */
export function plain(md: string) {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "[rysunek: $1]")
    .split(/(\$\$[\s\S]*?\$\$|\$[^$]*\$)/)
    .map((part, index) => (index % 2 ? part : part.replace(/^[ \t]*(?:#{1,6}|>)[ \t]?/gm, "").replace(/\*{1,3}|`/g, "").replace(/(?<![\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, "$1")))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type TaskSource = { content_md: string; choices?: unknown; answer_spec?: unknown };

/** The options ("A. …"), the statements to judge, and which options each gap takes. */
function optionsText({ choices, answer_spec }: TaskSource) {
  const spec = (answer_spec ?? {}) as { form?: string; labels?: string[]; gaps?: Array<{ label?: string | null; options?: string[] }> };
  const lines = (Array.isArray(choices) ? (choices as Array<{ key?: string; md?: string }>) : []).map((choice) => `${choice.key ?? ""}. ${plain(choice.md ?? "")}`);
  if (!lines.length) return "";
  if (spec.form === "true_false") return `Zdania do oceny (${(spec.labels ?? ["P", "F"]).join(" albo ")}):\n${lines.join("\n")}`;
  const gaps = (spec.gaps ?? []).map((gap, index) => `${gap.label?.trim() || `${index + 1}.`} ${(gap.options ?? []).join("/")}`);
  return `Odpowiedzi do wyboru:\n${lines.join("\n")}${gaps.length ? `\nLuki: ${gaps.join("; ")}` : ""}`;
}

export function taskText(intro: string, task: TaskSource, limit = TASK_CHARS) {
  const source = plain(intro);
  const asked = [plain(task.content_md), optionsText(task)].filter(Boolean).join("\n\n");
  const whole = [source, asked].filter(Boolean).join("\n\n");
  if (whole.length <= limit) return whole;
  const room = limit - asked.length - CUT.length;
  return room > 0 ? `${source.slice(0, room)}${CUT}${asked}` : asked.slice(0, limit);
}
