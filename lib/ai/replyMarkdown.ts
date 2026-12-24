import katex from "katex";
import { withoutPlots } from "@/lib/ai/plot";

/*
 * A tutor's reply, made ready for the one renderer CKE text has (lib/cke/markdown.tsx; AI-core item 1). A model writes
 * Markdown and LaTeX its own way — \(…\), \[…\], "## " headings, "* " bullets, tables without outer pipes, a \frac with
 * no dollars, a "%" that LaTeX reads as a comment — and the renderer understands only what CKE transcriptions use. So:
 *
 *   replyMarkdown  the reply as that Markdown: every formula checked with KaTeX first, one it can't set as readable text
 *   holdBack       the part of a reply still arriving that can be drawn already: never half a formula, mark or table
 *   readableReply  the reply as plain text, for "Kopiuj"
 *
 * Pure text in, text out: nothing here becomes markup.
 */

type Part = { math: false; text: string } | { math: true; tex: string; display: boolean };

/* ── Formulas ────────────────────────────────────────────────────────────── */

const SYMBOL: Record<string, string> = {
  cdot: "·", times: "×", div: ":", pm: "±", mp: "∓", le: "≤", leq: "≤", leqslant: "≤", ge: "≥", geq: "≥", geqslant: "≥", ne: "≠", neq: "≠", approx: "≈", sim: "~", equiv: "≡", infty: "∞", pi: "π", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", varphi: "φ", phi: "φ", lambda: "λ", mu: "μ", sigma: "σ", omega: "ω", theta: "θ", varepsilon: "ε", epsilon: "ε",
  in: "∈", notin: "∉", cup: "∪", cap: "∩", subset: "⊂", emptyset: "∅", varnothing: "∅", to: "→", rightarrow: "→", Rightarrow: "⇒", implies: "⇒", iff: "⇔", Leftrightarrow: "⇔", land: "∧", lor: "∨", wedge: "∧", vee: "∨", neg: "¬", forall: "∀", exists: "∃", angle: "∠", sphericalangle: "∢", measuredangle: "∡", triangle: "△", parallel: "∥", perp: "⊥", circ: "°", degree: "°", ldots: "…", dots: "…", cdots: "…", sum: "Σ", int: "∫", mid: "|", backslash: "", quad: " ", qquad: " ", langle: "⟨", rangle: "⟩", Omega: "Ω", lim: "lim", prime: "'", setminus: "\u2216", lbrace: "(", rbrace: ")",
};
const RAISED: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", n: "ⁿ" };
const LOWERED: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", n: "ₙ" };
const GROUP = String.raw`\{([^{}]*)\}`;
const wrapped = (side: string) => (/^[\p{L}\d.,√π°²³]*$/u.test(side.trim()) ? side.trim() : `(${side.trim()})`);
const script = (marks: Record<string, string>, sign: string) => (_: string, group: string | undefined, single: string | undefined) => {
  const inside = (group ?? single ?? "").trim();
  if (inside === "°") return "°";
  return inside && [...inside].every((letter) => marks[letter]) ? [...inside].map((letter) => marks[letter]).join("") : sign === "^" ? `^${wrapped(inside)}` : `_${inside}`;
};

/** A formula as a person would type it: \frac{1}{2} → 1/2, \sqrt{2} → √2, x^{2} → x². Never a "$", "\", "{" or "}". */
export function plainTex(tex: string): string {
  let text = tex
    .replace(/\\begin\{[^}]*\}(\{[^}]*\}|\[[^\]]*\])?|\\end\{[^}]*\}/g, " ")
    .replace(/\\\\(\[[^\]]*\])?/g, "; ")
    .replace(/&/g, " ")
    .replace(/\\(left|right|big|Big|bigg|Bigg|displaystyle|textstyle|limits|allowbreak|nolimits)(?![a-zA-Z])\.?/g, "")
    .replace(/\\([,;:! ])/g, " ")
    .replace(/\\([%#&_$])/g, "$1")
    .replace(/\\([{}|])/g, (_, sign: string) => (sign === "{" ? "⦃" : sign === "}" ? "⦄" : "|"))
    .replace(/\\(text|mathrm|textbf|mathbf|mathit|operatorname|boldsymbol|textit|overline|underline|vec|widehat|hat|boxed|mathbb|mathcal)\*?(?=\s*\{)/g, "")
    .replace(/\\([a-zA-Z]+)/g, (whole, name: string) => (/^(d|t|c)?frac$|^sqrt$|^d?binom$/.test(name) ? whole : (SYMBOL[name] ?? ` ${name} `)))
    // "sin²", "log₂": a function keeps its index; "2 3/4": a mixed number keeps its whole part apart.
    .replace(/([a-z]) (?=[\^_])/g, "$1")
    .replace(/(\d)\s*(?=\\[dtc]?frac\s*\{\s*\d+\s*\}\s*\{\s*\d+\s*\})/g, "$1 ");
  // From the innermost braces out.
  for (let turn = 0; turn < 12 && /[{}\\]/.test(text); turn += 1) {
    const before = text;
    text = text
      .replace(new RegExp(String.raw`\\[dtc]?frac\s*${GROUP}\s*${GROUP}`, "g"), (_, over: string, under: string) => `${wrapped(over)}/${/^(\d+([.,]\d+)?|\p{L}|√\d+)$/u.test(under.trim()) ? under.trim() : `(${under.trim()})`}`)
      .replace(/\\[dtc]?frac\s*(\w)\s*(\w)/g, "$1/$2")
      .replace(new RegExp(String.raw`\\d?binom\s*${GROUP}\s*${GROUP}`, "g"), "($1 po $2)")
      .replace(new RegExp(String.raw`\\sqrt\s*\[([^\]]*)\]\s*${GROUP}`, "g"), (_, root: string, inside: string) => `${[...root].map((letter) => RAISED[letter] ?? letter).join("")}√${wrapped(inside)}`)
      .replace(new RegExp(String.raw`\\sqrt\s*${GROUP}`, "g"), (_, inside: string) => `√${wrapped(inside)}`)
      .replace(/\\sqrt\s*(\w)/g, "√$1")
      .replace(new RegExp(String.raw`\^\s*${GROUP}`, "g"), (whole, group: string) => script(RAISED, "^")(whole, group, undefined))
      .replace(new RegExp(String.raw`_\s*${GROUP}`, "g"), (whole, group: string) => script(LOWERED, "_")(whole, group, undefined))
      .replace(/(?<![\\^_}]|frac|sqrt|binom|\])\{([^{}\\]*)\}/g, "$1");
    if (text === before) break;
  }
  return text
    .replace(/\\([dtc]?frac|sqrt|d?binom)/g, " ")
    .replace(/\^\s*\{?([\dn°])(?!\d|[.,]\d)/g, (whole, single: string) => script(RAISED, "^")(whole, undefined, single))
    .replace(/_\s*\{?(\d)/g, (whole, single: string) => script(LOWERED, "_")(whole, undefined, single))
    .replace(/[\\{}$]/g, "")
    .replace(/⦃/g, "(")
    .replace(/⦄/g, ")")
    .replace(/\s+/g, " ")
    .replace(/ (?=[,;)])/g, "")
    .trim();
}

const known = new Map<string, string | null>();
/** The formula as KaTeX can set it (its small slips repaired), or null when it can't. */
function settable(tex: string): string | null {
  const cached = known.get(tex);
  if (cached !== undefined) return cached;
  // A bare "%" starts a comment in LaTeX and would swallow the rest; "$" can't be inside; unicode signs KaTeX has no glyph for.
  const repaired = tex
    .trim()
    .replace(/(?<!\\)%/g, "\\%")
    .replace(/(?<!\\)\$/g, "")
    .replace(/√\s*(\d+|[a-zA-Z])/g, "\\sqrt{$1}")
    .replace(/[−–]/g, "-")
    .replace(/\s*\n\s*/g, " ");
  let result: string | null = null;
  try {
    const html = katex.renderToString(repaired, { throwOnError: true, strict: "ignore", displayMode: false, output: "html" });
    // An escaped brace or dollar is set as that sign: a set {1, 2} is fine as a formula.
    if (repaired && html) result = repaired;
  } catch {
    result = null;
  }
  if (known.size > 2000) known.clear();
  known.set(tex, result);
  return result;
}

/* ── Splitting ───────────────────────────────────────────────────────────── */

/** Where a formula starts, and what ends it. */
const body0 = (match: RegExpExecArray) => match.index + match[0].length;
const OPEN = /\$\$|\\\[|\\\(|\$|\\begin\{([a-z]+\*?)\}/g;

/** The reply as text and formulas, in order. `open`: where a formula starts that never ends (still arriving, or forgotten). */
function split(text: string): { parts: Part[]; open: number | null } {
  const parts: Part[] = [];
  let from = 0;
  const add = (value: string) => value && parts.push({ math: false, text: value });
  OPEN.lastIndex = 0;
  for (let match = OPEN.exec(text); match; match = OPEN.exec(text)) {
    const at = match.index;
    const mark = match[0];
    // An escaped dollar, or an amount ("20 $ za bilet"), opens nothing.
    if (mark.startsWith("$") && (text[at - 1] === "\\" || (mark === "$" && /\d\s?$/.test(text.slice(Math.max(0, at - 3), at)) && /^($|[\s.,;:)!?])/.test(text.slice(body0(match)))))) {
      OPEN.lastIndex = at + 1;
      continue;
    }
    const body = at + mark.length;
    const environment = match[1];
    let end = -1;
    let after = -1;
    if (environment) {
      const close = `\\end{${environment}}`;
      end = text.indexOf(close, body);
      after = end < 0 ? -1 : (end += close.length);
    } else if (mark === "$") {
      // An inline formula stays in its paragraph.
      const close = /(?<!\\)\$/g;
      close.lastIndex = body;
      const found = close.exec(text);
      if (found && !/\n\s*\n/.test(text.slice(body, found.index))) end = found.index;
      after = end < 0 ? -1 : end + 1;
    } else {
      const close = mark === "$$" ? "$$" : mark === "\\[" ? "\\]" : "\\)";
      end = text.indexOf(close, body);
      after = end < 0 ? -1 : end + 2;
    }
    if (end < 0) return { parts: (add(text.slice(from)), parts), open: at };
    add(text.slice(from, at));
    const tex = environment ? text.slice(at, end) : text.slice(body, end);
    if (tex.trim()) parts.push({ math: true, tex, display: mark === "$$" || mark === "\\[" || !!environment });
    from = after;
    OPEN.lastIndex = after;
  }
  add(text.slice(from));
  return { parts, open: null };
}

/** The finished reply's parts: a formula whose end was forgotten ends with its line, never left as signs. */
function whole(text: string): Part[] {
  const { parts, open } = split(text);
  if (open === null) return parts;
  const from = text.slice(open);
  const mark = from.match(/^(\$\$|\\[[(]|\$)/)?.[0] ?? "";
  const end = from.indexOf("\n", mark.length) < 0 ? from.length : from.indexOf("\n", mark.length);
  const line = from.slice(mark.length, end);
  // split() left the text from here on as its last part.
  const before = split(text.slice(0, open)).parts;
  // A lone sign before ordinary words is only that sign; the formula, if any, is found by its LaTeX (words()).
  return [...before, { math: false, text: line }, ...whole(from.slice(end))];
}

/* ── Words ───────────────────────────────────────────────────────────────── */

/** LaTeX with no delimiters around it, as a model sometimes writes it: "\frac{1}{2}", "x^{2}", "\sqrt{9} = 3". */
const ARGS = String.raw`(?:\s*(?:\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|\[[^\]\n]*\]))*`;
const ATOM = String.raw`(?:\\(?:sin|cos|tan|tg|ctg|cot|log|ln)(?![a-zA-Z])(?:[\^_](?:\{[^{}]*\}|\w))?\s*(?:\d+|[a-zA-Z](?![\p{L}]))?|\\[a-zA-Z]+${ARGS}|(?:\d+|[a-zA-Z]|\))?[\^_](?:\{(?:[^{}]|\{[^{}]*\})*\}|\\[a-zA-Z]+|-?\d+|[a-zA-Z](?![\p{L}])))`;
/** One term: LaTeX, a number, a variable or a bracket; terms join only through a sign, so Polish words around them stay words. */
const TERM = String.raw`(?:[(]?-?(?:(?:\d+(?:[.,]\d+)?|[a-zA-Z](?![\p{L}]))?(?:${ATOM})+|\d+(?:[.,]\d+)?[a-zA-Z]{0,3}(?![\p{L}])|[a-zA-Z](?![\p{L}]))[)]?)`;
const JOIN = String.raw`\s*(?:[=+\-−·<>≤≥≠]|\\(?:cdot|times|div|pm|le|leq|ge|geq|ne|neq|approx|in|to)(?![a-zA-Z]))\s*`;
const BARE = new RegExp(String.raw`(?<![\p{L}\d])${TERM}(?:${JOIN}${TERM})*`, "gu");

/**
 * Fractions typed with a slash, set as fractions: "1/2", "(−b)/(2a)". A side counts as maths when it holds a digit, sits
 * in brackets, or is a one- or two-letter variable, so a slash between ordinary words is left alone.
 */
const SIDE = String.raw`[−-]?(?:\([^()\n$]{1,24}\)|[0-9a-zA-Z²³√π]{1,8}(?:[.,]\d+)?)`;
const FRACTION = new RegExp(String.raw`(?<![\p{L}\d/.,])(${SIDE})\s*/\s*(${SIDE})(?![\p{L}\d/])`, "gu");
const mathy = (side: string) => /\d/.test(side) || /^[−-]?\(/.test(side) || /^[−-]?[a-z]{1,2}$/.test(side);
/** "60 km/h", "5 m/s", "2024/2025": a unit or a school year, not a fraction. */
const unit = (over: string, under: string, before: string) => (/^\d{4}$/.test(over) && /^\d{2,4}$/.test(under)) || (/^[a-z]+$/i.test(over) && /^[a-z]+$/i.test(under) && (over.length > 1 || under.length > 1 || /\d\s*$/.test(before)));
const unwrapped = (side: string) => side.replace(/^([−-]?)\(([^()]*)\)$/, (_, sign: string, inside: string) => (sign ? `${sign}(${inside})` : inside)).replace(/²/g, "^2").replace(/³/g, "^3").replace(/√(\w+)/g, "\\sqrt{$1}").replace(/π/g, "\\pi ");

/** One stretch of ordinary words: bare LaTeX and slash fractions become formulas; single-star italics the renderer's own. */
function words(text: string, formula: (tex: string) => string): string {
  const kept: string[] = [];
  const keep = (value: string) => `\uE000${kept.push(value) - 1}\uE001`;
  return text
    // An amount in dollars; any other lone "$" is a forgotten mark. The renderer would read two of them as a formula.
    .replace(/(\d\s?)\\?\$/g, "$1USD")
    .replace(/\\?\$\s?(?=\d)/g, "USD ")
    .replace(/\\?\$/g, "")
    .replace(BARE, (whole) => (/[\\^]|_[{\d]/.test(whole) ? keep(formula(whole.trim())) + (/\s$/.test(whole) ? " " : "") : whole))
    .replace(FRACTION, (whole, over: string, under: string, at: number, all: string) => (mathy(over) && mathy(under) && !unit(over, under, all.slice(0, at)) ? keep(formula(`\\frac{${unwrapped(over)}}{${unwrapped(under)}}`)) : whole))
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\s]+\)/g, "$1")
    .replace(/__(?=\S)([^_\n]+?)(?<=\S)__/g, "**$1**")
    .replace(/(?<![*\p{L}\d])\*(?![*\s])([^*\n]+?)(?<![*\s])\*(?![*\p{L}\d])/gu, "<i>$1</i>")
    // What is left of a LaTeX command or a brace is dropped as a sign and kept as a word.
    .replace(/\\([a-zA-Z]+)/g, (_, name: string) => SYMBOL[name] ?? name)
    .replace(/\\([^\w\s])/g, "$1")
    .replace(/\\/g, "")
    .replace(/\uE000(\d+)\uE001/g, (_, index: string) => kept[Number(index)]);
}

/* ── The renderer's Markdown ─────────────────────────────────────────────── */

const DISPLAY = /\uE100(\d+)\uE101/;
const ROW = /^\|.*\|$/;
const RULE = /^\|?(\s*:?-{1,}:?\s*\|)+\s*(:?-{1,}:?\s*)?$/;
const row = (line: string) => `| ${line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((cell) => cell.trim()).join(" | ")} |`;

/** The reply with its formulas out of the way (placeholders), laid out in the blocks the renderer knows. */
function blocksOf(text: string): string {
  const out: string[] = [];
  let kind: "text" | "bullets" | "numbers" | "table" | null = null;
  /** Adds a line to the block it belongs to, or starts one. */
  const put = (line: string, next: "text" | "bullets" | "numbers" | "table", fresh = false) => {
    if (!out.length || kind !== next || fresh) out.push(line);
    else out[out.length - 1] += `\n${line}`;
    kind = next;
  };
  const lines = text.replace(/\r\n?/g, "\n").replace(/^\s*(```|~~~).*$/gm, "").split("\n");
  let blank = true;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) {
      blank = true;
      continue;
    }
    const gap = blank;
    blank = false;
    const heading = line.match(/^#{1,6}\s+(.*?)\s*#*$/);
    const bullet = line.match(/^(?:[-*•–+]|◦)\s+(.*)$/);
    const number = line.match(/^(\d{1,2})[.)]\s+(.*)$/);
    const alone = line.match(new RegExp(`^${DISPLAY.source}([.,;]?)$`));
    if (/^([-*_])(\s*\1){2,}$/.test(line)) {
      kind = null;
    } else if (alone) {
      put(line, "text", true);
      kind = null;
    } else if (heading) {
      put(`**${heading[1].replace(/\*\*/g, "")}**`, "text", true);
      kind = null;
    } else if (line.includes("|") && (kind === "table" || (RULE.test(lines[index + 1]?.trim() ?? "") && (lines[index + 1] ?? "").includes("|")))) {
      if (kind !== "table") {
        const columns = row(line).split("|").length - 2;
        put(row(line), "table", true);
        put(`|${"---|".repeat(columns)}`, "table");
        index += 1;
      } else put(row(line), "table");
    } else if (bullet) put(`• ${bullet[1]}`, "bullets");
    else if (number) put(`${number[1]}. ${number[2]}`, "numbers");
    // A list item's own second line goes on with the item.
    else if ((kind === "bullets" || kind === "numbers") && !gap && /^\s/.test(lines[index])) out[out.length - 1] += ` ${line}`;
    else put(line.replace(/^>\s?/, ""), "text", gap);
  }
  return out.join("\n\n");
}

/** A long or stacked formula reads better on its own line; inside a list or a table it stays in the line. */
export function replyMarkdown(text: string): string {
  const parts = whole(text);
  const formulas: Array<{ tex: string | null; plain: string; display: boolean }> = [];
  const hold = (tex: string, display: boolean) => {
    const set = settable(tex);
    formulas.push({ tex: set, plain: plainTex(tex), display });
    return `\uE100${formulas.length - 1}\uE101`;
  };
  const laid = blocksOf(
    parts
      .map((part) => {
        if (part.math) return hold(part.tex, part.display);
        return words(part.text, (tex) => hold(tex, false));
      })
      .join(""),
  );
  return laid
    .split("\n\n")
    .flatMap((block) => {
      // A display formula inside a paragraph gets its own block; in a list or a table it stays in the line.
      const listed = /^(• |\d+\. |\|)/.test(block);
      const pieces = listed ? [block] : block.split(/(\uE100\d+\uE101[.,;]?)/).reduce<string[]>((all, piece) => {
        const own = piece.match(DISPLAY);
        if (own && formulas[Number(own[1])].display && formulas[Number(own[1])].tex !== null) all.push(`\uE102${piece}`);
        else if (all.length && !all[all.length - 1].startsWith("\uE102")) all[all.length - 1] += piece;
        else all.push(piece);
        return all;
      }, []);
      return pieces.map((piece) => piece.trim()).filter(Boolean);
    })
    .map((block) => {
      if (block.startsWith("\uE102")) {
        const own = block.match(DISPLAY)!;
        return `$$${formulas[Number(own[1])].tex}$$`;
      }
      return block.replace(/\uE100(\d+)\uE101/g, (_, index: string) => {
        const { tex, plain } = formulas[Number(index)];
        return tex === null ? plain : `$${tex}$`;
      });
    })
    .filter((block) => !/^[.,;]$/.test(block))
    .join("\n\n");
}

/* ── While it arrives ────────────────────────────────────────────────────── */

/** As much of an arriving reply as can be drawn already; the rest waits for its end. */
export function holdBack(text: string): string {
  const { open } = split(text);
  let shown = open === null ? text : text.slice(0, open);
  // Bare LaTeX still being written: from its first command in the last, unfinished word on.
  shown = shown.replace(/\S*\\[a-zA-Z]*$|\S*\\[a-zA-Z]+(?:\{[^{}\n]*\})*\s*\{[^}\n]*$|\S*[\^_]\{?[^}\s]*$/, "");
  const line = shown.slice(shown.lastIndexOf("\n") + 1);
  // A table needs its header, its rule and whole rows; a list or heading mark needs its first word.
  if (line.trimStart().startsWith("|") && !ROW.test(line.trim())) shown = shown.slice(0, shown.length - line.length);
  else if (/^\s*([-*•+–]|#{1,6}|\d{1,2}[.)]|>)\s*$/.test(line)) shown = shown.slice(0, shown.length - line.length);
  const tail = shown.trimEnd().split("\n");
  if (tail.length && ROW.test(tail[tail.length - 1].trim()) && !(tail.length > 1 && tail[tail.length - 2].includes("|"))) shown = tail.slice(0, -1).join("\n");
  // A mark opened and not closed yet reads as signs; its words may already show without it.
  const last = shown.slice(shown.lastIndexOf("\n") + 1);
  if ((last.match(/\*\*/g)?.length ?? 0) % 2) shown = `${shown.replace(/\*+$/, "")}**`.replace(/\*\*\s*\*\*$/, "");
  else if (/(^|\s)\*$/.test(last)) shown = shown.replace(/\*$/, "");
  return shown;
}

/* ── "Kopiuj" ────────────────────────────────────────────────────────────── */

/** The reply as text to paste anywhere: its words, "1/2" for a fraction, a table as rows with tabs. */
export function readableReply(text: string): string {
  return replyMarkdown(withoutPlots(text))
    .replace(/\$\$([^$]+)\$\$|\$([^$]+)\$/g, (_, display: string | undefined, inline: string | undefined) => plainTex(display ?? inline ?? ""))
    .split("\n")
    .filter((line) => !/^\|(---\|)+$/.test(line))
    .map((line) => (ROW.test(line) ? line.slice(1, -1).split("|").map((cell) => cell.trim()).join("\t") : line))
    .join("\n")
    .replace(/\*\*|<\/?[iu]>/g, "");
}
