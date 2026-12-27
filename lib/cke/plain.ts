/*
 * A CKE task's text as one plain line for list rows (5b item 8): the maths written out in characters (7⁴⁵, aₙ, √2,
 * 3/4, ≤, π) instead of KaTeX, whose raised exponents escape a truncated row. No "$" and no backslash commands are
 * left; what can't be raised or lowered in Unicode keeps a caret or underscore with brackets, still one line.
 */

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "(": "⁽", ")": "⁾", "=": "⁼", n: "ⁿ", i: "ⁱ", x: "ˣ", y: "ʸ", k: "ᵏ", m: "ᵐ", a: "ᵃ", b: "ᵇ", c: "ᶜ", t: "ᵗ", "°": "°" };
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", o: "ₒ", x: "ₓ", n: "ₙ", k: "ₖ", m: "ₘ", i: "ᵢ", j: "ⱼ", r: "ᵣ", s: "ₛ", t: "ₜ", p: "ₚ", l: "ₗ", h: "ₕ" };

const SYMBOLS: Record<string, string> = {
  cdot: "·", times: "×", div: ":", le: "≤", leq: "≤", leqslant: "≤", ge: "≥", geq: "≥", geqslant: "≥", neq: "≠", ne: "≠", approx: "≈",
  pi: "π", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", varepsilon: "ε", epsilon: "ε", lambda: "λ", mu: "μ", sigma: "σ", varphi: "φ", phi: "φ", omega: "ω", Omega: "Ω",
  infty: "∞", in: "∈", notin: "∉", cup: "∪", cap: "∩", subset: "⊂", emptyset: "∅", varnothing: "∅", pm: "±", mp: "∓", circ: "°", degree: "°",
  angle: "∠", perp: "⊥", parallel: "∥", triangle: "△", to: "→", rightarrow: "→", Rightarrow: "⇒", Leftrightarrow: "⇔", ldots: "…", dots: "…", cdots: "⋯",
  "%": "%", "{": "{", "}": "}", "|": "|", ",": " ", ";": " ", ":": " ", "!": "", quad: " ", qquad: " ", " ": " ",
};
const SETS: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ" };
/** Commands dropped with nothing in their place (sizing and spacing). */
const DROP = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "displaystyle", "textstyle", "limits", "nolimits"]);
/** Commands whose one argument is kept as it is. */
const KEEP = new Set(["text", "textrm", "mathrm", "mathit", "mathbf", "textbf", "textit", "operatorname", "boldsymbol", "overline", "underline", "vec", "hat", "bar", "widehat"]);

/** Reads one argument at `at`: a {group} or a single character; returns it and where it ends. */
function argument(tex: string, at: number): [string, number] {
  while (tex[at] === " ") at++;
  // A command as the argument (^\circ, _\alpha): the whole command.
  if (tex[at] === "\\") {
    const name = /^[A-Za-z]+/.exec(tex.slice(at + 1))?.[0] ?? tex[at + 1] ?? "";
    return [tex.slice(at, at + 1 + name.length), at + 1 + name.length];
  }
  if (tex[at] !== "{") return [tex[at] ?? "", at + 1];
  let depth = 0;
  for (let index = at; index < tex.length; index++) {
    if (tex[index] === "{") depth++;
    else if (tex[index] === "}" && --depth === 0) return [tex.slice(at + 1, index), index + 1];
  }
  return [tex.slice(at + 1), tex.length];
}

const grouped = (text: string) => (/^[\w.,]+$|^\(.*\)$/.test(text) ? text : `(${text})`);

function shift(text: string, map: Record<string, string>, mark: string) {
  const chars = [...text.replace(/\s+/g, "")];
  return chars.length && chars.every((char) => map[char]) ? chars.map((char) => map[char]).join("") : `${mark}(${text})`;
}

/** One maths snippet (the inside of $…$) as plain characters. */
export function plainTex(tex: string): string {
  let out = "";
  for (let at = 0; at < tex.length; ) {
    const char = tex[at];
    if (char === "\\") {
      const name = /^[A-Za-z]+/.exec(tex.slice(at + 1))?.[0] ?? tex[at + 1] ?? "";
      at += 1 + name.length;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const [top, afterTop] = argument(tex, at);
        const [bottom, afterBottom] = argument(tex, afterTop);
        out += `${grouped(plainTex(top))}/${grouped(plainTex(bottom))}`;
        at = afterBottom;
      } else if (name === "sqrt") {
        let degree = "";
        if (tex[at] === "[") {
          const close = tex.indexOf("]", at);
          degree = tex.slice(at + 1, close < 0 ? tex.length : close);
          at = close < 0 ? tex.length : close + 1;
        }
        const [inside, after] = argument(tex, at);
        out += `${degree ? shift(plainTex(degree), SUP, "^") : ""}√${grouped(plainTex(inside))}`;
        at = after;
      } else if (name === "mathbb") {
        const [inside, after] = argument(tex, at);
        out += SETS[inside] ?? inside;
        at = after;
      } else if (KEEP.has(name)) {
        const [inside, after] = argument(tex, at);
        out += plainTex(inside);
        at = after;
      } else if (DROP.has(name)) {
        continue;
      } else out += SYMBOLS[name] ?? name;
    } else if (char === "^" || char === "_") {
      const [inside, after] = argument(tex, at + 1);
      const text = plainTex(inside);
      out += char === "^" && (text === "°" || inside === "\\circ") ? "°" : shift(text, char === "^" ? SUP : SUB, char);
      at = after;
    } else if (char === "{" || char === "}") at++;
    else if (char === "~") {
      out += " ";
      at++;
    } else {
      out += char;
      at++;
    }
  }
  return out.replace(/\s{2,}/g, " ");
}

/** Maths first, so a "<" inside it is never read as a tag; then the only HTML tags the bank's texts use. */
const MATHS_OR_TAG = /(\$\$[^$]+\$\$|\$[^$]+\$|\\\([^]*?\\\))|<br\s*\/?>|<\/?[iu]>/gi;

/** A CKE Markdown snippet as one plain line: maths written out, images, emphasis, formatting tags and line breaks gone. */
export function plainLine(text: string): string {
  return text
    .replace(MATHS_OR_TAG, (match, maths?: string) => maths ?? (/^<br/i.test(match) ? " " : ""))
    .replace(/!\[[^\]]*\]\(asset:\d+\)/g, "")
    .replace(/\$\$([^$]+)\$\$/g, (_, tex: string) => plainTex(tex))
    .replace(/\$([^$]+)\$/g, (_, tex: string) => plainTex(tex))
    .replace(/\\\(([^]*?)\\\)/g, (_, tex: string) => plainTex(tex))
    .replace(/(\*\*\*|\*\*|\*|__)(?=[^\s*])([^*\n]*?[^\s*])\1/g, "$2")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
