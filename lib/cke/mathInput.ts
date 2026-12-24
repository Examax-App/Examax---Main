/*
 * Maths as a student types it into an answer field, and as it is stored.
 *
 * The field holds the typed form, which is already the maths as it reads (brief M1, 14 Dec 2026): "2²+√16", "x⁻¹",
 * "3⁄4", "(x+1)/2", "x ≤ 2", Polish words between. What is stored and sent is the same text with each run of maths set
 * in $…$ TeX ("$2^{2}+\\sqrt{16}$", "$\\frac{3}{4}$"), so every place that already renders CKE text (lib/cke/markdown.tsx)
 * shows it as maths. A line with nothing to typeset (a plain number, a word) is stored exactly as typed, so old answers
 * and simple ones keep their value.
 *
 * - `typeInput` turns what was just typed into its sign, in the field itself: x^2 → x², ^(n+1) → ⁿ⁺¹, sqrt → √,
 *   <= → ≤, * → ·, pi → π, deg → °, a/b → a⁄b. Each conversion says how to undo it (Backspace right after it).
 * - `pasteMath` converts a pasted text the same way, all at once.
 * - `suggest` offers one maths word as the student starts it (brief M1b): sq → √(, de → Δ, pm → ±; `accept` takes it.
 * - `storeMath` sets the typed form as stored text; `typedMath` reads stored text back into the field.
 * The two are inverse for anything the field can produce, up to equivalent spellings (√(16) comes back as √16).
 */

/** What an exponent can show raised, in the text itself (Unicode superscripts), and back. */
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", x: "ˣ" };
const UNSUP: Record<string, string> = Object.fromEntries(Object.entries(SUP).filter(([plain]) => plain !== "−").map(([plain, raised]) => [raised, plain]));
const RAISED = new RegExp(`[${Object.keys(UNSUP).join("")}]`);
/** An exponent's text raised, or null when some character of it has no raised form (then it stays as ^(…)). */
const raise = (text: string) => ([...text].every((char) => SUP[char]) && text ? [...text].map((char) => SUP[char]).join("") : null);

/**
 * The two slashes a fraction shows with: ⁄ between plain numbers (Inter sets 3⁄4 as ¾), a plain / anywhere else
 * (Inter has no ∕, and ⁄ would also shrink a raised digit before it: 2ⁿ⁺¹⁄5 would read as 2ⁿ + ¹⁄₅, and √3⁄2 as √(³⁄₂)).
 */
const FRACTION = "⁄";
const DIVISION = "/";
/** A term's last character: where a ^, a / or a ° can follow. */
const TERM_END = /[\p{L}\d)\]πΔ°∞⁰¹²³⁴⁵⁶⁷⁸⁹ⁿⁱˣ⁾]$/u;

/** Spelled-out signs, each matched where it was just finished (the end of the text before the caret). */
const WORDS: Array<[RegExp, string]> = [
  [/sqrt$/i, "√"],
  [/cbrt$/i, "∛"],
  // "v/" for a root, as on a calculator: never after a letter or a number ("2v/" isn't one).
  [/(?<![\p{L}\d])v\/$/u, "√"],
  // "pierw" only before a radicand: "pierwszy" is a word.
  [/(?<!\p{L})pierw(?=[(\d]$)/iu, "√"],
  // "pi" only on its own, once the next character shows it isn't a word ("pisze", "spis").
  [/(?<![\p{L}\\])pi(?=[^\p{L}]$)/u, "π"],
  [/<=$/, "≤"],
  [/>=$/, "≥"],
  [/!=$/, "≠"],
  [/\+-$/, "±"],
  [/\*$/, "·"],
  // Degrees after a number or a bracket: 30deg → 30°.
  [/(?<=[\d)])deg$/, "°"],
];

/** Each fraction's slash, as the font should set it: ⁄ only with a plain number on both sides. */
export function fractionSlashes(text: string) {
  return text.replace(/[⁄∕/]/g, (_, at: number) => (/(?<![\p{L}\d⁰¹²³⁴⁵⁶⁷⁸⁹ⁿⁱˣ⁾)√∛]|\d[.,])\d+$/u.test(text.slice(0, at)) && /^\d+(?![\p{L}\d^(⁰¹²³⁴⁵⁶⁷⁸⁹ⁿⁱˣ]|[.,]\d)/u.test(text.slice(at + 1)) ? FRACTION : DIVISION));
}

export type Typed = {
  text: string;
  caret: number;
  /** Still raising: the next digit (or n, i, x) typed right here goes up too, until a space, a sign or an arrow. */
  script: boolean;
  /** What the field held just before a conversion: Backspace right after it puts this back. */
  undo: { text: string; caret: number } | null;
};

/** The index of the "(" that the ")" at `close` closes, or -1. */
function opening(text: string, close: number) {
  let depth = 0;
  for (let at = close; at >= 0; at--) {
    if (text[at] === ")") depth++;
    else if (text[at] === "(" && --depth === 0) return at;
  }
  return -1;
}

/**
 * The field after one change: `previous` is what it held, `text` and `caret` what the browser made of the keystroke.
 * Only a single character typed at the caret is converted; anything else (a deletion, an IME's or autocorrect's
 * replacement) is kept as it came. `script` is whether the field was raising.
 */
export function typeInput(previous: string, text: string, caret: number, script: boolean): Typed {
  const kept = (raising = false): Typed => ({ text: fractionSlashes(text), caret, script: raising, undo: null });
  if (text.length !== previous.length + 1 || caret < 1 || text.slice(0, caret - 1) + text.slice(caret) !== previous) return kept();
  const char = text[caret - 1];
  const before = text.slice(0, caret - 1);
  const after = text.slice(caret);
  const undo = { text, caret };
  const done = (head: string, raising = false, withUndo = true): Typed => ({ text: fractionSlashes(head + after), caret: head.length, script: raising, undo: withUndo ? undo : null });

  // Raising: a digit (or n, i, x) right after a raised one goes up too.
  if (script && /[\dnix]/.test(char) && RAISED.test(before.slice(-1))) return done(before + SUP[char], true, false);
  // ^2, ^n, ^-…: raised at once, after a term.
  if (before.endsWith("^") && char !== "(" && SUP[char] && /[)\]=+]/.test(char) === false && TERM_END.test(before.slice(0, -1))) return done(before.slice(0, -1) + SUP[char], true);
  if (char === ")") {
    const open = opening(before + char, before.length);
    // ^(n+1) once closed: raised whole, when every character of it can be.
    if (open > 0 && before[open - 1] === "^" && TERM_END.test(before.slice(0, open - 1))) {
      const raised = raise(before.slice(open + 1));
      if (raised) return done(before.slice(0, open - 1) + raised);
    }
    // √(16), √(x): one number or one letter needs no brackets.
    if (open > 0 && /[√∛]/.test(before[open - 1]) && /^(?:\d+(?:[.,]\d+)?|[a-zA-ZπΔ])$/.test(before.slice(open + 1))) return done(before.slice(0, open) + before.slice(open + 1));
  }
  for (const [pattern, sign] of WORDS) {
    const head = before + char;
    // A sign matched before a lookahead (pi, pierw) keeps the character that finished it, as replace leaves it.
    if (pattern.test(head)) return done(head.replace(pattern, sign));
  }
  // a/b: a fraction's slash after a term (the font sets it; which one, fractionSlashes decides).
  if (char === "/" && TERM_END.test(before)) return done(before + DIVISION, false, false);
  return kept();
}

/* ── One suggestion while a maths word is being typed (brief M1b) ────────── */

/** The words the field completes: from `min` letters typed, the rest shows in grey and Tab, → or a tap takes `sign`. */
const SUGGESTIONS: Array<{ word: string; min: number; sign: string }> = [
  { word: "sqrt", min: 2, sign: "√(" },
  // "pi" alone is π; from "pie" on it is a root.
  { word: "pi", min: 2, sign: "π" },
  { word: "pierw", min: 3, sign: "√(" },
  { word: "cbrt", min: 2, sign: "∛(" },
  { word: "delta", min: 2, sign: "Δ" },
  { word: "inf", min: 2, sign: "∞" },
  { word: "nieskończoność", min: 4, sign: "∞" },
  { word: "pm", min: 2, sign: "±" },
];

export type Suggestion = { from: number; rest: string; sign: string };

/**
 * The one suggestion for a field whose caret stands at the end of `text`: the letters just typed (on their own, not the
 * end of a longer word or a TeX command) are the start of a maths word. Nothing is guessed from digits or from timing.
 */
export function suggest(text: string): Suggestion | null {
  const typed = /(?<![\p{L}\\])\p{L}+$/u.exec(text)?.[0];
  if (!typed) return null;
  const lower = typed.toLowerCase();
  const found = SUGGESTIONS.find(({ word, min }) => lower.length >= min && word.startsWith(lower) && (word !== "pi" || lower === "pi"));
  return found ? { from: text.length - typed.length, rest: found.word.slice(lower.length), sign: found.sign } : null;
}

/** The text once the suggestion is taken: the word replaced by its sign, the caret after it (inside a root's bracket). */
export function accept(text: string, suggestion: Suggestion) {
  return text.slice(0, suggestion.from) + suggestion.sign;
}

/** How many of the text's round brackets are still open: each shows as a grey ")" after the caret, never stored. */
export function openBrackets(text: string) {
  let open = 0;
  for (const char of text) {
    if (char === "(") open++;
    else if (char === ")" && open > 0) open--;
  }
  return open;
}

/** Raised exponents in a whole text: ^(…) and ^2, ^-1, ^n runs, after a term. */
function raiseAll(text: string) {
  let out = text;
  for (let at = out.indexOf("^"); at !== -1; at = out.indexOf("^", at + 1)) {
    if (!TERM_END.test(out.slice(0, at))) continue;
    if (out[at + 1] === "(") {
      const close = (() => {
        let depth = 0;
        for (let index = at + 1; index < out.length; index++) {
          if (out[index] === "(") depth++;
          else if (out[index] === ")" && --depth === 0) return index;
        }
        return -1;
      })();
      const raised = close > 0 ? raise(out.slice(at + 2, close)) : null;
      if (raised) out = out.slice(0, at) + raised + out.slice(close + 1);
      continue;
    }
    const run = /^[-−]?(?:\d+|[nix])/.exec(out.slice(at + 1))?.[0];
    if (run) out = out.slice(0, at) + raise(run) + out.slice(at + 1 + run.length);
  }
  return out;
}

/** A pasted text as if it had been typed: its spelled-out signs, roots, exponents and fractions converted. */
export function pasteMath(text: string) {
  let out = text
    .replace(/sqrt/gi, "√")
    .replace(/cbrt/gi, "∛")
    .replace(/(?<![\p{L}\d])v\//gu, "√")
    .replace(/(?<!\p{L})pierw(?=[(\d])/giu, "√")
    .replace(/(?<![\p{L}\\])pi(?![\p{L}])/gu, "π")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/!=/g, "≠")
    .replace(/\+-/g, "±")
    .replace(/\*/g, "·")
    .replace(/(?<=[\d)])deg/g, "°");
  out = raiseAll(out);
  out = out.replace(/([√∛])\((\d+(?:[.,]\d+)?|[a-zA-ZπΔ])\)/g, "$1$2");
  out = out.replace(/\//g, (slash, at: number) => (TERM_END.test(out.slice(0, at)) ? DIVISION : slash));
  return fractionSlashes(out);
}

/** The typed maths in words, for a screen reader (aria-describedby): "x do kwadratu plus pierwiastek z 16". */
export function spokenMath(typed: string) {
  return typed
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱˣ]+/g, (run) => {
      const plain = [...run].map((char) => UNSUP[char]).join("");
      return plain === "2" ? " do kwadratu" : plain === "3" ? " do sześcianu" : ` do potęgi ${plain}`;
    })
    .replace(/∛/g, " pierwiastek sześcienny z ")
    .replace(/√/g, " pierwiastek z ")
    .replace(/[⁄∕/]/g, " przez ")
    .replace(/≤/g, " mniejsze lub równe ")
    .replace(/≥/g, " większe lub równe ")
    .replace(/≠/g, " różne od ")
    .replace(/±/g, " plus minus ")
    .replace(/·/g, " razy ")
    .replace(/π/g, " pi ")
    .replace(/Δ/g, " delta ")
    .replace(/°/g, " stopni")
    .replace(/\s+/g, " ")
    .trim();
}

/* ── Typed → stored ─────────────────────────────────────────────────────── */

const FUNCTIONS: Record<string, string> = { sin: "\\sin", cos: "\\cos", tan: "\\tan", tg: "\\operatorname{tg}", ctg: "\\operatorname{ctg}", cot: "\\cot", log: "\\log", ln: "\\ln" };
const SPELLED = new Set([...Object.keys(FUNCTIONS), "sqrt", "pierw", "cbrt", "pi"]);
/** One-letter Polish words that join two pieces of maths ("x = 2 i y = 3"). */
const CONJUNCTIONS = new Set(["i", "a", "w", "z", "o", "u"]);
const OPERATOR_EDGE = /^[=+\-<>≤≥≠·:/⁄∕^*±]|[=+\-<>≤≥≠·:/⁄∕^*±]$/;
/** What makes a run of text worth typesetting: a structure, a sign, a letter as a variable. */
const NEEDS_TEX = /[\^_√∛/⁄∕·≤≥≠πΔ°±⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱˣ×∞∈⟨⟩\\=<>a-zA-Z]/;

const SIGNS: Record<string, string> = {
  "·": "\\cdot ",
  "*": "\\cdot ",
  "×": "\\times ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "≠": "\\ne ",
  "±": "\\pm ",
  "∓": "\\mp ",
  "π": "\\pi ",
  "Δ": "\\Delta ",
  "∞": "\\infty ",
  "∈": "\\in ",
  "∉": "\\notin ",
  "⟨": "\\langle ",
  "⟩": "\\rangle ",
  "%": "\\%",
  "#": "\\#",
  "&": "\\&",
  "~": "\\sim ",
  "−": "-",
};

type Item = { kind: "term"; tex: string; inner?: string } | { kind: "slash" } | { kind: "space"; raw: string } | { kind: "sign"; tex: string };

/** A small reader for one run of typed maths: numbers, letters, groups, roots, powers, fractions, signs. */
class Reader {
  private at = 0;
  constructor(private readonly source: string) {}

  read() {
    return this.expression();
  }

  private peek(offset = 0) {
    return this.source[this.at + offset] ?? "";
  }

  private expression(close?: string): string {
    const items: Item[] = [];
    while (this.at < this.source.length) {
      const char = this.peek();
      if (close && char === close) break;
      if (/\s/.test(char)) {
        const start = this.at;
        while (/\s/.test(this.peek()) && this.at < this.source.length) this.at++;
        items.push({ kind: "space", raw: this.source.slice(start, this.at) });
      } else if (char === "/" || char === "⁄" || char === "∕") {
        this.at++;
        items.push({ kind: "slash" });
      } else {
        const term = this.term();
        items.push(term ?? { kind: "sign", tex: this.sign() });
      }
    }
    return join(fold(items));
  }

  /** A sign or any other character, as TeX. */
  private sign(): string {
    const char = this.peek();
    const pair = char + this.peek(1);
    if (pair === "<=" || pair === ">=" || pair === "!=" || pair === "+-") {
      this.at += 2;
      return { "<=": "\\le ", ">=": "\\ge ", "!=": "\\ne ", "+-": "\\pm " }[pair]!;
    }
    this.at++;
    if (char === "$") return "";
    if (char === "}") return "\\}";
    if (char === "{") return "\\{";
    return SIGNS[char] ?? char;
  }

  /** An atom with what follows it (powers, indices, degrees), or null where a sign stands. */
  private term(): Item | null {
    const atom = this.atom();
    if (!atom) return null;
    let { tex } = atom;
    let inner = atom.inner;
    for (;;) {
      const char = this.peek();
      if (char === "^" || char === "_") {
        this.at++;
        const script = this.script();
        if (script === null) {
          tex += char === "^" ? "\\hat{}" : "\\_";
          break;
        }
        tex += `${char}{${script}}`;
      } else if (UNSUP[char]) {
        // A run of raised characters is one exponent: 2¹⁰ → 2^{10}, xⁿ⁺¹ → x^{n+1}.
        let plain = "";
        while (UNSUP[this.peek()]) plain += UNSUP[this.source[this.at++]];
        tex += `^{${new Reader(plain).read()}}`;
      } else if (char === "°") {
        this.at++;
        tex += "^{\\circ}";
      } else break;
      inner = undefined;
    }
    return { kind: "term", tex, inner };
  }

  /** What a ^ or _ raises or lowers: a group's inside, a signed number, or one atom. */
  private script(): string | null {
    const char = this.peek();
    if (char === "(" || char === "{") return this.group(char === "(" ? ")" : "}").inner;
    if ((char === "-" || char === "−") && /\d/.test(this.peek(1))) {
      this.at++;
      return `-${this.number()}`;
    }
    const atom = this.atom();
    return atom ? (atom.inner ?? atom.tex) : null;
  }

  private number() {
    const match = /^\d+(?:[.,]\d+)?/.exec(this.source.slice(this.at))![0];
    this.at += match.length;
    return match.replace(",", "{,}");
  }

  private group(close: ")" | "}" | "]") {
    const open = this.peek();
    this.at++;
    const inner = this.expression(close);
    const closed = this.peek() === close;
    if (closed) this.at++;
    if (open === "{") return { tex: `{${inner}}`, inner };
    if (open === "[") return { tex: `[${inner}${closed ? "]" : ""}`, inner };
    return { tex: closed ? `\\left(${inner}\\right)` : `(${inner}`, inner };
  }

  /** A radicand: a group's inside, or the one atom after the sign. */
  private radicand() {
    if (this.peek() === "(" || this.peek() === "{") return this.group(this.peek() === "(" ? ")" : "}").inner;
    const atom = this.atom();
    return atom ? (atom.inner ?? atom.tex) : "";
  }

  private atom(): { tex: string; inner?: string } | null {
    const char = this.peek();
    if (/\d/.test(char)) return { tex: this.number() };
    if (char === "(") return this.group(")");
    if (char === "{") return this.group("}");
    if (char === "√" || char === "∛") {
      this.at++;
      const index = char === "∛" ? "[3]" : this.peek() === "[" ? `[${this.group("]").inner}]` : "";
      return { tex: `\\sqrt${index}{${this.radicand()}}` };
    }
    if (char === "\\") {
      const command = /^\\(?:[a-zA-Z]+|.)/.exec(this.source.slice(this.at))![0];
      this.at += command.length;
      return { tex: /[a-zA-Z]$/.test(command) ? `${command} ` : command };
    }
    const letters = /^[a-zA-Z]+/.exec(this.source.slice(this.at))?.[0];
    if (letters) {
      this.at += letters.length;
      const word = letters.toLowerCase();
      if (word === "sqrt" || word === "pierw" || word === "cbrt") return { tex: `\\sqrt${word === "cbrt" ? "[3]" : ""}{${this.radicand()}}` };
      if (word === "pi") return { tex: "\\pi " };
      if (FUNCTIONS[word]) return { tex: `${FUNCTIONS[word]} ` };
      return { tex: letters };
    }
    if (char === "π" || char === "Δ" || char === "∞") {
      this.at++;
      return { tex: SIGNS[char] };
    }
    return null;
  }
}

/** Fractions: a term, a slash and a term (spaces around it allowed) become one \frac, left to right. */
function fold(items: Item[]): Item[] {
  const out: Item[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.kind !== "slash") {
      out.push(item);
      continue;
    }
    while (out.at(-1)?.kind === "space") out.pop();
    let next = index + 1;
    while (items[next]?.kind === "space") next++;
    const numerator = out.at(-1);
    const denominator = items[next];
    if (numerator?.kind === "term" && denominator?.kind === "term") {
      out.pop();
      out.push({ kind: "term", tex: `\\frac{${numerator.inner ?? numerator.tex}}{${denominator.inner ?? denominator.tex}}` });
      index = next;
    } else out.push({ kind: "sign", tex: "/" });
  }
  return out;
}

/** The items as TeX: a space between two terms is a visible space ("2 x"), any other space is kept as written (TeX ignores it). */
function join(items: Item[]) {
  return items
    .map((item, index) => {
      if (item.kind === "space") return items[index - 1]?.kind === "term" && items[index + 1]?.kind === "term" ? "\\ " : item.raw;
      return item.kind === "slash" ? "/" : item.tex;
    })
    .join("");
}

/** Whether a whitespace-separated piece of a line is prose (a Polish word) rather than maths. */
function isProse(token: string, previous?: string, next?: string) {
  const word = token.replace(/^\(/, "").replace(/[.,;:!?)]+$/, "");
  // ⁿ, ⁱ and ˣ are letters to Unicode, but a raised one makes it maths (xⁿ).
  if (/^\p{L}{2,}$/u.test(word) && !RAISED.test(word)) return !SPELLED.has(word.toLowerCase());
  if (CONJUNCTIONS.has(token.toLowerCase())) return !(previous && OPERATOR_EDGE.test(previous)) && !(next && OPERATOR_EDGE.test(next)) && !!previous && !!next;
  return false;
}

/** One line of typed text as stored: its runs of maths in $…$, its words as they are. */
function storeLine(line: string) {
  const parts = line.split(/(\s+)/);
  const tokens = parts.map((part, index) => ({ part, space: index % 2 === 1 }));
  const words = tokens.filter((token) => !token.space && token.part);
  const prose = new Set<number>();
  words.forEach((token, index) => {
    if (isProse(token.part, words[index - 1]?.part, words[index + 1]?.part)) prose.add(tokens.indexOf(token));
  });
  let out = "";
  let run = "";
  const flush = () => {
    const trimmed = run.trimEnd();
    const trailing = run.slice(trimmed.length);
    if (trimmed) out += NEEDS_TEX.test(trimmed) ? `$${new Reader(trimmed).read().trim()}$` : trimmed;
    out += trailing;
    run = "";
  };
  tokens.forEach((token, index) => {
    if (!token.part) return;
    if (prose.has(index)) {
      flush();
      out += token.part;
    } else if (token.space) {
      if (run) run += token.part;
      else out += token.part;
    } else run += token.part;
  });
  flush();
  return out;
}

/** The typed text as stored: each line's maths in $…$. Text with nothing to typeset comes back unchanged. */
export function storeMath(typed: string) {
  return typed
    .split("\n")
    .map((line) => (NEEDS_TEX.test(line) ? storeLine(line) : line))
    .join("\n");
}

/* ── Stored → typed ─────────────────────────────────────────────────────── */

/** A piece short enough to stand after √, ^ or _ or around a / without brackets: a number, a letter, π, Δ, or a root of one. */
const SIMPLE = /^[√∛]?(?:\d+(?:[.,]\d+)?|[a-zA-Z]|π|Δ)[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱˣ]*$/;
const wrap = (text: string) => (SIMPLE.test(text) ? text : `(${text})`);

/** The brace group starting at `at` (which must be "{"): its inside and the index after it. */
function braced(tex: string, at: number) {
  let depth = 0;
  for (let index = at; index < tex.length; index++) {
    if (tex[index] === "\\") {
      index++;
      continue;
    }
    if (tex[index] === "{") depth++;
    else if (tex[index] === "}" && --depth === 0) return { inner: tex.slice(at + 1, index), end: index + 1 };
  }
  return { inner: tex.slice(at + 1), end: tex.length };
}

const COMMANDS: Record<string, string> = { cdot: "·", times: "×", le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", pm: "±", mp: "∓", pi: "π", Delta: "Δ", infty: "∞", in: "∈", notin: "∉", langle: "⟨", rangle: "⟩", sim: "~", sin: "sin", cos: "cos", tan: "tan", cot: "cot", log: "log", ln: "ln" };

/** TeX this module writes, read back into the typed form. TeX from elsewhere comes back as written. */
function typedTex(tex: string): string {
  let out = "";
  for (let at = 0; at < tex.length; ) {
    const rest = tex.slice(at);
    let match: RegExpExecArray | null;
    if (rest.startsWith("\\frac{")) {
      const top = braced(tex, at + 5);
      const bottom = tex[top.end] === "{" ? braced(tex, top.end) : { inner: "", end: top.end };
      out += `${wrap(typedTex(top.inner))}${DIVISION}${wrap(typedTex(bottom.inner))}`;
      at = bottom.end;
    } else if ((match = /^\\sqrt(?:\[(\d+)\])?\{/.exec(rest))) {
      const radicand = braced(tex, at + match[0].length - 1);
      out += (match[1] === "3" ? "∛" : match[1] ? `√[${match[1]}]` : "√") + wrap(typedTex(radicand.inner));
      at = radicand.end;
    } else if ((rest[0] === "^" || rest[0] === "_") && rest[1] === "{") {
      const script = braced(tex, at + 1);
      // An exponent the text can raise is raised (x², 2¹⁰, xⁿ⁺¹); any other stays as ^(…).
      const raised = rest[0] === "^" && TERM_END.test(out) ? raise(typedTex(script.inner)) : null;
      out += script.inner === "\\circ" ? "°" : raised ?? rest[0] + wrap(typedTex(script.inner));
      at = script.end;
    } else if (rest.startsWith("\\left(")) {
      out += "(";
      at += 6;
    } else if (rest.startsWith("\\right)")) {
      out += ")";
      at += 7;
    } else if (rest.startsWith("{,}")) {
      out += ",";
      at += 3;
    } else if ((match = /^\\operatorname\{([a-z]+)\} ?/.exec(rest))) {
      out += match[1];
      at += match[0].length;
    } else if ((match = /^\\([a-zA-Z]+) ?/.exec(rest)) && COMMANDS[match[1]]) {
      out += COMMANDS[match[1]];
      at += match[0].length;
    } else if (rest.startsWith("\\hat{}")) {
      out += "^";
      at += 6;
    } else if ((match = /^\\([ %#&_{}])/.exec(rest))) {
      out += match[1];
      at += 2;
    } else {
      out += rest[0];
      at++;
    }
  }
  return out;
}

/** Stored text read back into the field: its $…$ maths in the typed form, everything else as it is. */
export function typedMath(stored: string) {
  return fractionSlashes(stored.replace(/\$([^$]+)\$/g, (_, tex: string) => typedTex(tex)));
}
