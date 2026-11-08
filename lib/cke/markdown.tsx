import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/cn";

/*
 * CKE task text as it is stored (docs/database/SCHEMA.md §3): Markdown with
 * inline LaTeX, figures as ![alt](asset:N). Only what transcriptions use is
 * understood: paragraphs (a single newline is a line break), $$display$$
 * math, numbered lists, **bold**, $inline$ math, <u>underline</u> (the one
 * HTML tag allowed) and figures. Text always goes through React, so nothing in
 * it can become markup; only KaTeX's own output is set as HTML.
 *
 * Maths is KaTeX's HTML output, set as TeX sets it, with a MathML copy for
 * screen readers. Its stylesheet and fonts come from the pinned katex package,
 * bundled by this import, so they load only where CKE text renders and are
 * served from our origin (the CSP's font-src 'self' and style-src already
 * allow them).
 */

export type Figure = { id: string; alt: string; width: number; height: number };

/** The figures a text may reference, by position, and where the page fetches them. */
export type FigureSource = { figures: Record<number, Figure>; url: (id: string) => string };

const math = (tex: string, display: boolean) => katex.renderToString(tex, { output: "htmlAndMathml", displayMode: display, throwOnError: false, strict: "ignore" });

/**
 * Words inside a formula (\text{dla każdej liczby…}) are set as CKE prints
 * them: in the page's text face at the text's size, not KaTeX's serif at its
 * 1.21em (which also has no Polish letters). A display formula keeps the
 * block's own spacing (KaTeX adds 1em above and below) and scrolls sideways
 * if it is wider than the column.
 */
const TEXT_IN_MATH = "[&_.katex_.text]:font-sans [&_.katex_.text]:text-[0.8265em]";

function TeX({ tex, display = false }: { tex: string; display?: boolean }) {
  return <span className={cn(TEXT_IN_MATH, display && "block overflow-x-auto overflow-y-hidden py-1 [&_.katex-display]:my-0")} dangerouslySetInnerHTML={{ __html: math(tex, display) }} />;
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
