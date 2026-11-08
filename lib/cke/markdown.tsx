import katex from "katex";
import { cn } from "@/lib/cn";

/*
 * CKE task text as it is stored (docs/database/SCHEMA.md §3): Markdown with
 * inline LaTeX, figures as ![alt](asset:N). Only what transcriptions use is
 * understood: paragraphs (a single newline is a line break), $$display$$
 * math, numbered lists, **bold**, $inline$ math, <u>underline</u> (the one
 * HTML tag allowed) and figures. Text always goes through React, so nothing in
 * it can become markup; only KaTeX's own output is set as HTML.
 *
 * Maths is KaTeX's MathML, which the browser draws natively: no stylesheet,
 * no fonts to load, and the CSP stays as it is.
 */

export type Figure = { id: string; alt: string; width: number; height: number };

/** The figures a text may reference, by position, and where the page fetches them. */
export type FigureSource = { figures: Record<number, Figure>; url: (id: string) => string };

/**
 * KaTeX's MathML wraps \boldsymbol{…} as <mi><mrow>…</mrow></mi>, which is not
 * valid MathML: a token holds text only, so browsers flatten it and lose its
 * superscripts. The group is unwrapped to its <mrow>; the bold stays on the
 * tokens inside, where KaTeX also sets it.
 */
/**
 * MathML Core draws only mathvariant="normal"; a bold or bold-italic letter or
 * digit (\boldsymbol, as CKE prints its commands) is the Unicode mathematical
 * alphanumeric character itself: m → 𝒎, 2 → 𝟐. Bold digits have no italic form.
 */
const BOLD_START = { bold: { upper: 0x1d400, lower: 0x1d41a }, "bold-italic": { upper: 0x1d468, lower: 0x1d482 } } as const;
function boldChars(text: string, variant: keyof typeof BOLD_START) {
  return Array.from(text, (char) => {
    const code = char.codePointAt(0)!;
    if (code >= 65 && code <= 90) return String.fromCodePoint(BOLD_START[variant].upper + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(BOLD_START[variant].lower + code - 97);
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ce + code - 48);
    return char;
  }).join("");
}

const math = (tex: string, display: boolean) =>
  katex
    .renderToString(tex, { output: "mathml", displayMode: display, throwOnError: false, strict: "ignore" })
    .replaceAll("<mi><mrow>", "<mrow>")
    .replaceAll("</mrow></mi>", "</mrow>")
    .replace(/<(mi|mn)([^>]*?) mathvariant="(bold|bold-italic)"([^>]*)>([^<]*)<\/\1>/g, (_, tag: string, before: string, variant: "bold" | "bold-italic", after: string, text: string) => `<${tag}${before}${after}>${boldChars(text, variant)}</${tag}>`)
    // TeX's thin space around a function name (2 sin α, log₃ 108, √3 tg α), which MathML Core leaves at zero: after the name, at the invisible function application, and before it when it follows a number, letter or root.
    // log with a base: the space goes after log₃, not between log and its base.
    .replace(/<msub><mrow>(<mi>log<\/mi>)<mo>⁡<\/mo><\/mrow>(<mn>[^<]*<\/mn>)<\/msub>/g, '<msub>$1$2</msub><mspace width="0.1667em"></mspace>')
    .replaceAll("<mo>⁡</mo>", '<mo lspace="0em" rspace="0.1667em">⁡</mo>')
    // CKE sets "2 sin α" and "√3 tg α" apart but "2log₃" tight, so the space before is for the trigonometric names only.
    .replace(/(<\/mn>|<\/mi>|<\/msqrt>|<\/msub>)(<mi[^>]*>(?:sin|cos|tg|ctg)<\/mi>)/g, '$1<mspace width="0.1667em"></mspace>$2')
    // A cases brace stretches over its rows.
    .replaceAll('<mo fence="true">{</mo>', '<mo fence="true" stretchy="true" symmetric="true">{</mo>')
    // A minus that opens a number, as in (−2), [−4, −2] or x = −3: KaTeX leaves it an infix operator, which browsers space as "( − 2)". It is set tight, as printed.
    .replace(/((?:<mo[^>]*>[([,=]<\/mo>)|<mrow>|<mtd>|<math[^>]*>)<mo>−<\/mo>/g, '$1<mo lspace="0em" rspace="0em">−</mo>');

/**
 * The maths font is named, because a browser's default `math` family is not
 * always an OpenType MATH font, and without one braces don't stretch and
 * spacing is off. STIX Two Math ships with macOS (Cambria Math with Windows);
 * nothing is downloaded. \text{…} keeps the page's text face, as CKE prints
 * its words. Cases and systems align left, as printed: MathML Core ignores
 * columnalign, so that is CSS on the cells.
 */
const MATH_STYLE = "[&_math]:[font-family:'STIX_Two_Math','Cambria_Math',math] [&_mtext]:font-sans [&_mtd]:py-[0.18em] [&_mtd]:pr-[1em] [&_mtd]:text-left [&_mtd:last-child]:pr-0";

function TeX({ tex, display = false }: { tex: string; display?: boolean }) {
  return <span className={cn(MATH_STYLE, display && "block overflow-x-auto py-1 text-center")} dangerouslySetInnerHTML={{ __html: math(tex, display) }} />;
}

/**
 * A figure on a white plate with a hairline edge, in both themes and never
 * inverted, at its printed size (the stored pixels are 3× that, at least).
 */
function FigureImage({ figure, url, inline = false }: { figure: Figure; url: string; inline?: boolean }) {
  const width = Math.round(figure.width / 3);
  const height = Math.round(figure.height / 3);
  return (
    <span className={cn("inline-block max-w-full rounded-lg border border-ash bg-[#ffffff] p-2 align-middle", !inline && "my-2")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a same-origin dev route with its own size; next/image adds nothing here */}
      <img src={url} alt={figure.alt} width={width} height={height} className="block h-auto max-w-full" style={{ width }} />
    </span>
  );
}

const INLINE = /(\$[^$]+\$|!\[[^\]]*\]\(asset:\d+\)|\*\*|<u>|<\/u>|\n)/g;
const TOKEN = /^(\$[^$]+\$|!\[[^\]]*\]\(asset:\d+\)|\*\*|<\/?u>|\n)$/;
/** Punctuation that closes a formula ("$S$;", "$4\sqrt{3}$)") stays on its line: browsers may break after inline maths. */
const TRAILING = /^[.,;:!?)\]]+/;

/** A run of text with its marks; a newline is a line break. Bold and underline may wrap maths and carry over line breaks. */
function Inline({ text, source }: { text: string; source?: FigureSource }) {
  const parts = text.split(INLINE).filter((part) => part !== "");
  const out: React.ReactNode[] = [];
  let bold = false;
  let underline = false;
  parts.forEach((part, index) => {
    if (part === "") return;
    if (part === "\n") {
      out.push(<br key={index} />);
      return;
    }
    if (part === "**") {
      bold = !bold;
      return;
    }
    if (part === "<u>" || part === "</u>") {
      underline = part === "<u>";
      return;
    }
    let node: React.ReactNode;
    const image = part.match(/^!\[([^\]]*)\]\(asset:(\d+)\)$/);
    if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
      const next = parts[index + 1];
      const glued = next && !TOKEN.test(next) ? next.match(TRAILING)?.[0] : undefined;
      if (glued) {
        parts[index + 1] = next.slice(glued.length);
        node = (
          <span className="whitespace-nowrap">
            <TeX tex={part.slice(1, -1)} />
            {glued}
          </span>
        );
      } else node = <TeX tex={part.slice(1, -1)} />;
    } else if (image) {
      const figure = source?.figures[Number(image[2])];
      node = figure && source ? <FigureImage figure={figure} url={source.url(figure.id)} inline /> : <span className="text-alert-red">[brak rysunku {image[2]}]</span>;
    } else node = part;
    out.push(
      <span key={index} className={cn(bold && "font-semibold", underline && "underline underline-offset-2")}>
        {node}
      </span>,
    );
  });
  return <>{out}</>;
}

export function CkeMarkdown({ text, source, className }: { text: string; source?: FigureSource; className?: string }) {
  const blocks = text.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {blocks.map((block, index) => {
        if (block.startsWith("$$") && block.endsWith("$$") && block.length > 4) return <TeX key={index} tex={block.slice(2, -2)} display />;
        const lines = block.split("\n");
        const figure = lines.length === 1 ? block.match(/^!\[[^\]]*\]\(asset:(\d+)\)$/) : null;
        if (figure) {
          const found = source?.figures[Number(figure[1])];
          return found && source ? (
            <div key={index} className="flex justify-center">
              <FigureImage figure={found} url={source.url(found.id)} />
            </div>
          ) : (
            <p key={index} className="text-alert-red">
              [brak rysunku {figure[1]}]
            </p>
          );
        }
        if (lines.every((line) => /^\d+\.\s/.test(line))) {
          return (
            <ol key={index} className="flex flex-col gap-2">
              {lines.map((line, item) => {
                const [, number, rest] = line.match(/^(\d+\.)\s(.*)$/)!;
                return (
                  <li key={item} className="flex gap-2">
                    <span className="shrink-0 font-semibold tabular-nums">{number}</span>
                    <span className="min-w-0">
                      <Inline text={rest} source={source} />
                    </span>
                  </li>
                );
              })}
            </ol>
          );
        }
        return (
          <p key={index}>
            <Inline text={block} source={source} />
          </p>
        );
      })}
    </div>
  );
}

/** A renderer for the practice Question component's `renderText`: options and prompts as CKE Markdown. */
export function renderWith(source?: FigureSource) {
  return function renderCkeText(text: string) {
    return <CkeMarkdown text={text} source={source} />;
  };
}
