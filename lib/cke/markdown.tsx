import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/cn";
import { FitMath } from "@/lib/cke/FitMath";
import { FIGURE_THEME, InlineFigure, STILL_FIGURE, stopDrag } from "@/lib/cke/InlineFigure";

/*
 * CKE task text as it is stored (docs/database/SCHEMA.md §3): Markdown with
 * inline LaTeX, figures as ![alt](asset:N). Only what transcriptions use is
 * understood: paragraphs (a single newline is a line break), $$display$$
 * math, numbered lists, bullet lists ("• " or "- "), pipe tables ("| a | b |"
 * with a "|---|" second row), **bold**, $inline$ math, <u>underline</u> and <i>italics</i> (titles in
 * Polish texts; the only HTML tags allowed) and figures. Text always goes through React, so nothing in
 * it can become markup; only KaTeX's own output is set as HTML.
 *
 * Maths is KaTeX's HTML output, set as TeX sets it, with a MathML copy for
 * screen readers. Its stylesheet and fonts come from the pinned katex package,
 * bundled by this import, so they load only where CKE text renders and are
 * served from our origin (the CSP's font-src 'self' and style-src already
 * allow them).
 */

export type Figure = { id: string; alt: string; width: number; height: number };

/**
 * The figures a text may reference, by position, and where the page fetches them. `overlay` (the review
 * tool's "Porównaj") lays something exactly over a figure's drawing; students never get one.
 */
export type FigureSource = {
  figures: Record<number, Figure>;
  url: (id: string) => string;
  overlay?: (figure: Figure) => React.ReactNode;
  /** A blank the student fills in place of its printed dots: the text marks it `⟦g:N⟧` (lib/dashboard/bank/cke.ts). */
  gap?: (index: number) => React.ReactNode;
  /** The source line set under each figure on its own line ("Źródło: CKE, …"); a figure inside a line of text gets none. */
  credit?: React.ReactNode;
};

/*
 * A display formula is set in KaTeX's inline mode with \displaystyle: the same size and style as display mode, but
 * KaTeX can then break it after a top-level relation or operator (=, <, ≤, ⇔, +) or a wide space (\quad, \qquad),
 * so a long chain wraps onto the next line instead of running out of the column. The stored TeX is never changed:
 * only break points are added for rendering. Centring comes from the block.
 */
const math = (tex: string, display: boolean) =>
  katex.renderToString(display ? `\\displaystyle ${breakable(tex)}` : tex, { output: "htmlAndMathml", displayMode: false, throwOnError: false, strict: "ignore" });
/** Wide spaces between side-by-side parts (two systems "\qquad" apart) are also places a display formula may wrap; nothing is drawn differently. */
const breakable = (tex: string) => tex.replace(/\\(q?quad)(?![a-zA-Z])/g, "\\$1\\allowbreak ");

/**
 * Words inside a formula (\text{dla każdej liczby…}) are set as CKE prints
 * them: in the page's text face at the text's size, not KaTeX's serif at its
 * 1.21em (which also has no Polish letters). A display formula keeps the
 * block's own spacing, is centred, and wraps after a relation sign when it
 * is wider than the column; a piece that still doesn't fit is scaled down
 * (FitMath), and scrolls sideways only below that floor.
 */
const TEXT_IN_MATH = "[&_.katex_.text]:font-sans [&_.katex_.text]:text-[0.8265em]";
/** TeX longer than this can be wider than a phone's column. */
const LONG_FORMULA = 30;

function TeX({ tex, display = false }: { tex: string; display?: boolean }) {
  if (display) return <FitMath className={cn(TEXT_IN_MATH, "block overflow-x-auto overflow-y-hidden text-center [&_.katex-base]:my-1")} html={math(tex, true)} />;
  // Fractions on two lines of one text keep a little air between them.
  return <span className={cn(TEXT_IN_MATH, tex.includes("frac") && "[&_.katex-base]:my-0.5")} dangerouslySetInnerHTML={{ __html: math(tex, false) }} />;
}

/**
 * A figure at its printed size (the stored pixels are 3× that, at least), on a frame with a hairline edge.
 * A redrawn SVG is drawn inline in the page's theme (InlineFigure: its palette mapped to the dashboard's
 * tokens, a dark twin for each); a photo stays an image on the same neutral frame. The review tool's
 * "Porównaj" overlay needs the stored drawing exactly as printed, so with an overlay the figure is the
 * light image on a white plate, as it is scored.
 */
function FigureImage({ figure, url, inline = false, overlay }: { figure: Figure; url: string; inline?: boolean; overlay?: React.ReactNode }) {
  const width = Math.round(figure.width / 3);
  const height = Math.round(figure.height / 3);
  if (!overlay)
    return (
      <span className={cn("inline-block max-w-full rounded-lg border border-ash bg-[var(--fig-paper)] p-2 align-middle", FIGURE_THEME, STILL_FIGURE, !inline && "my-2")} onDragStart={stopDrag}>
        <InlineFigure url={url} alt={figure.alt} width={width} height={height} />
      </span>
    );
  return (
    <span className={cn("inline-block max-w-full rounded-lg border border-ash bg-[#ffffff] p-2 align-middle", !inline && "my-2")}>
      <span className="relative block">
        {/* eslint-disable-next-line @next/next/no-img-element -- a same-origin dev route with its own size; next/image adds nothing here */}
        <img src={url} alt={figure.alt} width={width} height={height} draggable={false} className="block h-auto max-w-full" style={{ width }} />
        {overlay}
      </span>
    </span>
  );
}

const INLINE = /(\$[^$]+\$|!\[[^\]]*\]\(asset:\d+\)|⟦g:\d+⟧|\*\*|<\/?[ui]>|\n)/g;
const TOKEN = /^(\$[^$]+\$|!\[[^\]]*\]\(asset:\d+\)|⟦g:\d+⟧|\*\*|<\/?[ui]>|\n)$/;
/** Punctuation that closes a formula ("$S$;", "$4\sqrt{3}$)") stays on its line: browsers may break after inline maths. */
const TRAILING = /^[.,;:!?)\]]+/;

/** A whole line set in single stars ("*Wskazówka: …*"): CKE's italics, formulas inside included. Any other lone "*" is a footnote's mark and stays. */
const ITALIC_LINE = /^\*([^\s*](?:[^*\n]*[^\s*])?)\*$/gm;

/** A run of text with its marks; a newline is a line break. Bold, italics and underline may wrap maths and carry over line breaks. */
function Inline({ text, source }: { text: string; source?: FigureSource }) {
  // Bold italics as transcribed ("***Mistrza i Małgorzaty***") read as bold around <i>; a lone "*" (a footnote) stays.
  const parts = text.replace(/\*\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*\*/g, "**<i>$1</i>**").split(INLINE).filter((part) => part !== "");
  const out: React.ReactNode[] = [];
  let bold = false;
  let underline = false;
  let italic = false;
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
    if (part === "<i>" || part === "</i>") {
      italic = part === "<i>";
      return;
    }
    let node: React.ReactNode;
    const image = part.match(/^!\[([^\]]*)\]\(asset:(\d+)\)$/);
    const blank = part.match(/^⟦g:(\d+)⟧$/);
    if (blank) node = source?.gap ? source.gap(Number(blank[1])) : "…………";
    else if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
      const next = parts[index + 1];
      const glued = next && !TOKEN.test(next) ? next.match(TRAILING)?.[0] : undefined;
      if (glued) {
        parts[index + 1] = next.slice(glued.length);
        // A long formula may still wrap after its own "=" or "+", as it does without the comma: the comma is set in its last piece.
        if (part.length > LONG_FORMULA) node = <TeX tex={`${part.slice(1, -1)}\\mathclose{\\${bold ? "textbf" : "text"}{${glued}}}`} />;
        else
          node = (
            <span className="whitespace-nowrap">
              <TeX tex={part.slice(1, -1)} />
              {glued}
            </span>
          );
      } else node = <TeX tex={part.slice(1, -1)} />;
    } else if (image) {
      const figure = source?.figures[Number(image[2])];
      node = figure && source ? <FigureImage figure={figure} url={source.url(figure.id)} overlay={source.overlay?.(figure)} inline /> : <span className="text-alert-red">[brak rysunku {image[2]}]</span>;
    } else node = part;
    out.push(
      <span key={index} className={cn(bold && "font-semibold", italic && "italic", underline && "underline underline-offset-2")}>
        {node}
      </span>,
    );
  });
  return <>{out}</>;
}

/**
 * One line of CKE text for a list row: maths inline at text size (display fractions as text fractions),
 * marks kept, figures and line breaks dropped. Only spans, so it sits in a truncated row.
 */
export function CkeInline({ text }: { text: string }) {
  const line = text
    .replace(ITALIC_LINE, "$1")
    .replace(/!\[[^\]]*\]\(asset:\d+\)/g, "")
    .replace(/\$\$([^$]+)\$\$/g, (_, tex: string) => `$${tex}$`)
    .replace(/\\dfrac/g, "\\tfrac")
    .replace(/\s*\n+\s*/g, " ")
    // A one-line snippet is plain text: Markdown emphasis (*Mistrz i Małgorzata*, **Uwaga**) loses its marks.
    .replace(/(\*\*\*|\*\*|\*|__)(?=[^\s*])([^*$\n]*?[^\s*])\1/g, "$2")
    .trim();
  return <Inline text={line} />;
}

/** A picture's own credit as the arkusz prints it under the picture ("Na podstawie: …", "Źródło: …", "www.pixabay.com"). */
const PRINTED_CREDIT = /^(na podstawie:|źródło:|źródła:|fot\.|rys\.|il\.|www\.|https?:\/\/)|\[w:\]/i;
const isPrintedCredit = (block: string) => block.length <= 300 && !block.startsWith("![") && PRINTED_CREDIT.test(block);

export function CkeMarkdown({ text, source, className }: { text: string; source?: FigureSource; className?: string }) {
  const blocks = text.split(/\n{2,}/).map((block) => block.trim().replace(ITALIC_LINE, "<i>$1</i>")).filter(Boolean);
  // With a source line to set (`credit`), a figure takes the credit lines printed right under it into its own block, so
  // the picture's own credit sits directly under the picture and the source line comes last.
  const taken = new Set<number>();
  const captions = new Map<number, string[]>();
  if (source?.credit)
    blocks.forEach((block, index) => {
      if (!/^!\[[^\]]*\]\(asset:\d+\)$/.test(block)) return;
      const own: string[] = [];
      for (let next = index + 1; next < blocks.length && isPrintedCredit(blocks[next]); next++) {
        own.push(blocks[next]);
        taken.add(next);
      }
      captions.set(index, own);
    });
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {blocks.map((block, index) => {
        if (taken.has(index)) return null;
        if (block.startsWith("$$") && block.endsWith("$$") && block.length > 4) return <TeX key={index} tex={block.slice(2, -2)} display />;
        const lines = block.split("\n");
        const figure = lines.length === 1 ? block.match(/^!\[[^\]]*\]\(asset:(\d+)\)$/) : null;
        if (figure) {
          const found = source?.figures[Number(figure[1])];
          return found && source ? (
            <div key={index} className="flex flex-col items-center gap-1">
              <FigureImage figure={found} url={source.url(found.id)} overlay={source.overlay?.(found)} />
              {captions.get(index)?.map((caption, line) => (
                <p key={line} className="text-center">
                  <Inline text={caption} source={source} />
                </p>
              ))}
              {source.credit}
            </div>
          ) : (
            <p key={index} className="text-alert-red">
              [brak rysunku {figure[1]}]
            </p>
          );
        }
        // A table as CKE prints it: "| a | b |" rows, the second row a "|---|" separator; the first row is the header.
        if (lines.length >= 2 && lines.every((line) => line.startsWith("|") && line.endsWith("|")) && /^\|(\s*:?-{3,}:?\s*\|)+$/.test(lines[1])) {
          const cells = (line: string) => line.slice(1, -1).split("|").map((cell) => cell.trim());
          const [head, , ...rows] = lines;
          return (
            <div key={index} className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[0.85em] leading-snug">
                <thead>
                  <tr>
                    {cells(head).map((cell, column) => (
                      <th key={column} className="border border-ash px-2.5 py-1.5 align-top font-semibold">
                        <Inline text={cell} source={source} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, line) => (
                    <tr key={line}>
                      {cells(row).map((cell, column) => (
                        <td key={column} className="border border-ash px-2.5 py-1.5 align-top tabular-nums">
                          <Inline text={cell} source={source} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        // A list with bullets ("• " or "- " lines), as in CKE's criteria.
        if (lines.every((line) => /^[•-]\s/.test(line))) {
          return (
            <ul key={index} className="flex flex-col gap-2">
              {lines.map((line, item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="shrink-0">
                    •
                  </span>
                  <span className="min-w-0">
                    <Inline text={line.replace(/^[•-]\s/, "")} source={source} />
                  </span>
                </li>
              ))}
            </ul>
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

/**
 * A renderer for the practice Question component's `renderText`: options and prompts as CKE Markdown. The task's
 * own material asks for `cite`, so its figures carry the source's credit; an option's figure does not.
 */
export function renderWith(source?: FigureSource) {
  const plain = source?.credit ? { ...source, credit: undefined } : source;
  return function renderCkeText(text: string, options?: { cite?: boolean }) {
    return <CkeMarkdown text={text} source={options?.cite ? source : plain} />;
  };
}
