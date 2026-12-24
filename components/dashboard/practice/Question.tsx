"use client";

import { ReplyText } from "@/components/dashboard/ai/ReplyText";
import { useEffect, useId, useState } from "react";
import { Check, ChevronDown, CircleDashed, Sparkles, Strikethrough, Undo2, X } from "lucide-react";
import { FunctionGraph } from "@/components/dashboard/practice/FunctionGraph";
import { AiTeaser, Badge, field } from "@/components/dashboard/kit";
import { Tooltip } from "@/components/ui/Tooltip";
import { AccentTile } from "@/components/ui/FeaturePill";
import { Kbd } from "@/components/ui/Kbd";
import { assess, displayAnswer, exampleFor, type Question } from "@/lib/dashboard/bank";
import { isFootnote } from "@/lib/dashboard/bank/cke";
import { Frost, SUBJECT_HUE, SubjectMark } from "@/components/dashboard/pieces";
import type { Answer, SubjectId } from "@/lib/dashboard/types";
import { ListeningPlayer } from "@/components/dashboard/practice/Listening";
import { CkeSource } from "@/components/dashboard/practice/CkeSource";
import { cn } from "@/lib/cn";

/*
 * One question as a practice and a simulation draw it (fullPlatform.md
 * §17–22): its number, its source, the task with any data or graph, the
 * answer field for its kind, and — after submitting, in practice — the
 * feedback, the worked solution with common mistakes, and the AI's other
 * way of saying it.
 */

/**
 * The question's head, as dub's step pages set their context: one muted
 * line — the topic and the points (the number is in the header) — with
 * `extra` (the formulas) and the source across from it ("Zobacz źródło",
 * §17). The task itself is the page's title.
 */
export function QuestionHeader({ question, lead, extra, pointsHidden = false }: { question: Question; /** "Punktacja zadań: Ukryta", until the answer. */ pointsHidden?: boolean; /** Before the line: a practice's way back. */ lead?: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-steel">
      <p className="flex min-w-0 items-center gap-2">
        {lead}
        <SubjectMark subject={question.subject} size="xs" />
        {/* A CKE task: the source alone; its number and points are the title, as the arkusz prints them. */}
        {question.cke ? (
          <span className="truncate">{ckeSourceLine(question)}</span>
        ) : (
          <span className="truncate">
            {question.topicName}
            {pointsHidden ? null : (
              <>
                <span className="text-silver"> · </span>
                <span className="tabular-nums">{question.points} pkt</span>
              </>
            )}
          </span>
        )}
      </p>
      <span className="flex shrink-0 items-center gap-4">
      {extra}
      </span>
    </div>
  );
}

/** A CKE task's source as the header's line: the attribution its source kind takes and the arkusz's code. */
function ckeSourceLine(question: Question) {
  const info = question.cke!;
  const KIND: Record<string, string> = { exam: "Arkusz CKE", probny: "Arkusz próbny CKE", diagnostyczny: "Arkusz diagnostyczny CKE", pokazowy: "Arkusz pokazowy CKE", informator: "Informator CKE", zbior: "Zbiór zadań CKE" };
  return [KIND[info.source?.kind ?? "exam"] ?? "Arkusz CKE", info.source?.ckeCode ?? info.source?.year].filter(Boolean).join(" · ");
}

export { PromptText } from "@/components/dashboard/practice/PromptText";

/** A CKE task's title in CKE's own form: "Zadanie 17. (0–3)". */
export const ckeTitle = (question: Question, pointsHidden = false) => `Zadanie ${question.cke!.number}.${pointsHidden ? "" : ` (0–${question.points})`}`;

/** A source text (Polish, English) on its own sheet: a quiet paper surface on a hairline, at body size. */
const PAPER = "rounded-cards border border-ash bg-white px-5 py-4 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.03)]";
const BODY = "text-pretty text-base leading-7 text-charcoal";
const isBold = (block: string) => /^\*\*[^]*\*\*$/.test(block.trim()) || /^<u>Uwaga:<\/u> \*\*/.test(block.trim());

/**
 * A language task's own text as printed: its opening command or reading instruction, the passage on its sheet,
 * the closing command. A short task, or one with nothing but commands, stays as it is.
 */
function sheetParts(md: string) {
  const blocks = md.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  if (md.replace(/!\[[^\]]*\]\(asset:\d+\)/g, "").length <= 600) return { lead: md, passage: "", trail: "" };
  let start = 0;
  while (start < blocks.length && (isBold(blocks[start]) || (blocks[start].length <= 200 && /^(Przeczytaj|Zapoznaj się|Read)/.test(blocks[start])))) start++;
  let end = blocks.length;
  while (end > start && isBold(blocks[end - 1])) end--;
  if (start === end) return { lead: md, passage: "", trail: "" };
  return { lead: blocks.slice(0, start).join("\n\n"), passage: blocks.slice(start, end).join("\n\n"), trail: blocks.slice(end).join("\n\n") };
}

/**
 * A CKE task in the order the arkusz prints it: the title, the shared material (texts, tables, figures), the
 * task's own text with its bold command, and a long option list. Maths reads as the page's text, with no box;
 * a Polish or English source text sits on its paper. Printed blanks hold the answer when `renderText` draws them.
 */
/** Footnotes as the arkusz sets them: small, under the material they annotate. */
const NOTE = "text-pretty text-[13px] leading-5 text-steel";

/** A text with its footnote blocks drawn at caption size, each where it is printed. */
function WithNotes({ md, render }: { md: string; render: RenderText }) {
  const runs: Array<{ note: boolean; md: string }> = [];
  for (const block of md.split(/\n{2,}/)) {
    const note = isFootnote(block);
    const last = runs.at(-1);
    if (last && last.note === note) last.md += `\n\n${block}`;
    else runs.push({ note, md: block });
  }
  if (runs.length === 1 && !runs[0].note) return <>{render(md)}</>;
  return (
    <div className="flex flex-col gap-3">
      {runs.map((run, index) => (
        <div key={index} className={run.note ? NOTE : undefined}>
          {render(run.md)}
        </div>
      ))}
    </div>
  );
}

/** The footnotes to a task's options (its fragments are the options): printed after them. */
export function CkeOptionNotes({ question, renderText }: { question: Question; renderText?: RenderText }) {
  const notes = question.cke?.sheet.notesMd;
  if (!notes || !renderText) return null;
  return <div className={cn(NOTE, "mt-3")}>{renderText(notes)}</div>;
}

function CkeSheet({ question, heading, pointsHidden, renderText }: { question: Question; heading: boolean; pointsHidden: boolean; renderText: RenderText }) {
  const info = question.cke!;
  const language = question.subject !== "math";
  const content = info.gaps?.contentMd ?? info.sheet.contentMd;
  const own = language ? sheetParts(content) : { lead: content, passage: "", trail: "" };
  const intro = info.sheet.introMd;
  // The task's own material: its figures carry the source line, and so does a source text on its paper.
  const cite: RenderText = (md) => renderText(md, { cite: true });
  const introSheet = language && intro.length > 400;
  return (
    <div className="flex flex-col gap-4">
      {heading ? <h1 className="text-xl font-semibold leading-8 tabular-nums text-midnight-ink">{ckeTitle(question, pointsHidden)}</h1> : null}
      {intro ? (
        <div className={cn(BODY, introSheet && PAPER)}>
          <WithNotes md={intro} render={cite} />
          {introSheet ? <CkeSource question={question} className="mt-3" /> : null}
        </div>
      ) : null}
      {own.lead ? <div className={BODY}><WithNotes md={own.lead} render={cite} /></div> : null}
      {own.passage ? (
        <div className={cn(BODY, PAPER)}>
          <WithNotes md={own.passage} render={cite} />
          <CkeSource question={question} className="mt-3" />
        </div>
      ) : null}
      {own.trail ? <div className={BODY}><WithNotes md={own.trail} render={cite} /></div> : null}
      {info.sheet.listedMd ? <div className={cn(BODY, PAPER)}>{renderText(info.sheet.listedMd)}</div> : null}
    </div>
  );
}

/** One printed blank as a field in the line, where the dots were; the answer form's own field style. */
export function GapInput({ label, value, onChange, locked = false }: { label: string | null; value: string; onChange: (value: string) => void; locked?: boolean }) {
  return (
    <input
      aria-label={label ? `Luka ${label.replace(/\.$/, "")}` : "Luka"}
      autoComplete="off"
      spellCheck={false}
      disabled={locked}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={field({ size: "h-8 w-44 max-w-full px-2 text-[15px]", className: "mx-1 inline-block align-baseline [html[data-dashboard-theme=dark]_&]:border-smoke [html[data-dashboard-theme=dark]_&]:bg-transparent" })}
    />
  );
}

/**
 * How a task's text is drawn. Plain text by default; a caller with rich
 * content (Markdown, LaTeX and figures, as CKE tasks are stored) passes its
 * own renderer, which then lays the text out in blocks.
 */
export type RenderText = (text: string, options?: { /** The task's own material: its figures carry the source line. */ cite?: boolean }) => React.ReactNode;

/** The task: its text, any data, and the graph. As a practice's `heading`, the text is the step's title (20px semibold ink). */
export function QuestionBody({ question, heading = false, renderText, pointsHidden = false }: { pointsHidden?: boolean; question: Question; heading?: boolean; renderText?: RenderText }) {
  if (question.cke && renderText)
    return (
      <div>
        <CkeSheet pointsHidden={pointsHidden} question={question} heading={heading} renderText={renderText} />
        {question.listening ? <ListeningPlayer key={question.id} transcript={question.listening.transcript} lang={question.listening.lang} src={question.listening.audioUrl} /> : null}
      </div>
    );
  return (
    <div>
      {renderText ? (
        <div className={heading ? "text-pretty text-xl font-semibold leading-8 text-midnight-ink" : "text-pretty text-lg leading-relaxed text-charcoal"}>{renderText(question.prompt)}</div>
      ) : heading ? (
        <h1 className="text-pretty text-xl font-semibold leading-8 text-midnight-ink">{question.prompt}</h1>
      ) : (
        <p className="text-pretty text-lg leading-relaxed text-charcoal">{question.prompt}</p>
      )}
      {question.data?.length ? (
        <div className="mt-4 rounded-cards border border-ash bg-canvas-muted px-4 py-3">
          {question.data.map((line, index) =>
            // A CKE task's texts are Markdown (italics, footnotes, figures): drawn by the task's own renderer.
            question.cke && renderText ? (
              <div key={index} className={cn("text-pretty text-sm leading-relaxed text-slate", index > 0 && "mt-2")}>
                {renderText(line)}
              </div>
            ) : (
              <p key={index} className={cn("text-pretty text-sm leading-relaxed text-slate", index > 0 && "mt-2")}>
                {line}
              </p>
            ),
          )}
        </div>
      ) : null}
      {question.graph ? <FunctionGraph graph={question.graph} className="mt-5" /> : null}
      {question.listening ? <ListeningPlayer key={question.id} transcript={question.listening.transcript} lang={question.listening.lang} src={question.listening.audioUrl} /> : null}
    </div>
  );
}

const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

/** No option crossed out — one shared list, so effects keyed on it stay put. */
const NO_STRIKES: string[] = [];

/**
 * The answer's frosted tray — the dashboard's frost (grid and one colour's
 * light, as the Start overview's board) in the subject's colour, with the
 * options or the field resting on it as panes of glass. `plain` (a
 * practice, whose one frost is the tutor's) drops the tray: the options and
 * the field sit on the page itself.
 */
export function AnswerTray({ subject, label, plain = false, children, className }: { subject: SubjectId; label?: React.ReactNode; plain?: boolean; children: React.ReactNode; className?: string }) {
  if (plain)
    return (
      <div data-arrow-off="" className={className}>
        {label ? <div className="pb-2 text-xs font-medium text-steel">{label}</div> : null}
        {children}
      </div>
    );
  return (
    <div data-arrow-off="" className={cn("relative isolate overflow-hidden rounded-2xl bg-canvas-muted p-2 sm:p-2.5", className)}>
      <Frost tint={SUBJECT_HUE[subject]} from="corners" />
      {label ? <div className="relative px-1.5 pb-2 pt-1 text-xs font-medium text-steel">{label}</div> : null}
      <div className="relative">{children}</div>
    </div>
  );
}

/** How an option stands: resting, chosen, marked right, marked wrong, or set aside once the question is marked. */
export type OptionState = "idle" | "picked" | "right" | "wrong" | "rest";

/**
 * One option as a pane on the tray — dub's selectable card in glass: the
 * letter on its disc, the text; it lifts a step on hover. Chosen, it is
 * ringed in ink with the letter filled — or, `quiet` (a practice), only
 * edged in graphite, the letter springing into its filled disc. Marked, the
 * pane stays as it is and the letter gives way to the verdict, as dub's
 * rewards card marks its pick: a green tick on the right answer, a red
 * cross on a wrong pick, the rest set aside.
 *
 * In a practice it also carries its key (`keyHint`, where there is a
 * keyboard) and the exam's oldest trick, `onStrike`: cross an option out
 * once it is ruled out — struck, it fades and steps out of the way until it
 * is brought back. The strike is a sibling of the option, never inside it.
 */
export function ChoiceOption({ letter, state, quiet = false, plain = false, disabled, onClick, keyHint, struck = false, onStrike, children }: { letter: string; state: OptionState; quiet?: boolean; /** On the page rather than a tray: a white row on its hairline, lifted on a soft shadow. */ plain?: boolean; disabled?: boolean; onClick: () => void; keyHint?: boolean; struck?: boolean; onStrike?: () => void; children: React.ReactNode }) {
  const open = state === "idle" || state === "picked";
  const pane = plain
    ? {
        idle: "border-ash bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:-translate-y-px hover:border-smoke hover:shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_24px_-16px_rgb(0_0_0/0.3)] active:translate-y-0 active:scale-[0.995] [html[data-dashboard-theme=dark]_&]:bg-transparent [html[data-dashboard-theme=dark]_&]:shadow-none [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.04)]",
        struck: "border-ash bg-white opacity-50 [html[data-dashboard-theme=dark]_&]:bg-transparent",
        rest: "border-ash bg-white opacity-60 [html[data-dashboard-theme=dark]_&]:bg-transparent",
      }
    : {
        idle: "border-white/80 bg-white/70 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_24px_-16px_rgb(0_0_0/0.3)] backdrop-blur-md hover:-translate-y-px hover:border-white hover:bg-white/95 hover:shadow-[0_1px_2px_rgb(0_0_0/0.05),0_14px_28px_-16px_rgb(0_0_0/0.35)] active:translate-y-0 active:scale-[0.995] [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.08)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.05)] [html[data-dashboard-theme=dark]_&]:shadow-none [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.09)]",
        struck: "border-white/50 bg-white/40 opacity-50 [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.04)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.02)]",
        rest: "border-white/60 bg-white/50 opacity-60 [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.05)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.03)]",
      };
  return (
    <div data-arrow-off="" className="group/option relative min-w-0">
      <button
        type="button"
        role="radio"
        aria-checked={state === "picked" || state === "right" || state === "wrong"}
        disabled={disabled || struck}
        onClick={onClick}
        className={cn(
          "group flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm outline-none transition-[transform,background-color,border-color,box-shadow,opacity] duration-150 focus-visible:ring-2 focus-visible:ring-black/50 disabled:cursor-default",
          (keyHint || onStrike) && open && "pr-20",
          state === "idle" && !struck && pane.idle,
          state === "idle" && struck && pane.struck,
          state === "picked" && plain && "z-10 border-charcoal bg-white ring-1 ring-charcoal [html[data-dashboard-theme=dark]_&]:bg-transparent",
          state === "picked" && !plain && (quiet ? "-translate-y-px border-graphite bg-white shadow-[0_1px_2px_rgb(0_0_0/0.05),0_14px_28px_-16px_rgb(0_0_0/0.35)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.08)]" : "border-midnight-ink bg-white shadow-[0_10px_24px_-14px_rgb(0_0_0/0.35)] ring-1 ring-midnight-ink"),
          state === "right" && "border-[#16a34a]/35 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_24px_-16px_rgb(0_0_0/0.3)] [html[data-dashboard-theme=dark]_&]:border-[#4ade80]/30 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]",
          state === "wrong" && "border-smoke bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.04)]",
          state === "rest" && pane.rest,
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid shrink-0 place-items-center text-xs font-semibold transition-colors",
            plain && state !== "right" && state !== "wrong" ? "size-6 rounded-md" : "size-7 rounded-full",
            plain && (state === "idle" || state === "picked" || state === "rest") ? "border border-ash bg-canvas-muted text-steel group-hover:text-charcoal" : state === "picked" ? (quiet ? "bg-charcoal text-white motion-safe:animate-pulse-in [--from-scale:0.7]" : "bg-midnight-ink text-white") : state === "right" || state === "wrong" ? null : "border border-ash bg-white text-steel group-hover:border-smoke group-hover:text-charcoal",
          )}
        >
          {state === "right" ? (
            <span className="grid size-5 place-items-center rounded-full bg-vivid-green text-[#ffffff] motion-safe:animate-pulse-in [html[data-dashboard-theme=dark]_&]:bg-[#22c55e] [html[data-dashboard-theme=dark]_&]:text-[#0a0a0a]">
              <Check className="size-3" strokeWidth={3} />
            </span>
          ) : state === "wrong" ? (
            // A practice reads its outcome in one colour: the miss is the verdict's amber, not red.
            <X className={cn("size-4", plain ? "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : "text-alert-red [html[data-dashboard-theme=dark]_&]:text-[#f87171]")} strokeWidth={2.5} />
          ) : (
            letter
          )}
        </span>
        <span className={cn("min-w-0 flex-1", state === "wrong" ? "text-steel" : "text-charcoal", struck && "text-fog line-through decoration-silver")}>{children}</span>
      </button>
      {plain ? (
        // dub's selected card: a small ink disc with a tick, on the right.
        <span aria-hidden className={cn("pointer-events-none absolute right-3.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded-full bg-charcoal text-white transition-[opacity,transform] duration-150", state === "picked" ? "scale-100 opacity-100" : "scale-75 opacity-0")}>
          <Check className="size-2.5" strokeWidth={3.5} />
        </span>
      ) : null}
      {open && (keyHint || onStrike) && !(plain && state === "picked") ? (
        <span className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
          {onStrike ? (
            <button
              type="button"
              onClick={onStrike}
              aria-label={struck ? `Przywróć odpowiedź ${letter}` : `Skreśl odpowiedź ${letter}`}
              title={struck ? "Przywróć" : "Skreśl"}
              className={cn("grid size-7 place-items-center rounded-md text-silver outline-none transition-[opacity,background-color,color] duration-150 hover:bg-black/5 hover:text-charcoal focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.08)] pointer-fine:opacity-0 pointer-fine:group-hover/option:opacity-100", struck && "text-steel pointer-fine:opacity-100")}
            >
              {struck ? <Undo2 className="size-3.5" strokeWidth={2} aria-hidden /> : <Strikethrough className="size-3.5" strokeWidth={2} aria-hidden />}
            </button>
          ) : null}
          {keyHint && !struck ? <Kbd className="pointer-coarse:hidden">{letter}</Kbd> : null}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The open field's prompt: maths is worked, never written in sentences; a Polish or English task that asks only
 * for a name or a word gets a plain one; an answer in sentences keeps its line.
 */
function openPlaceholder(question: Question) {
  if (question.subject === "math") return "Zapisz obliczenia…";
  const text = question.cke?.sheet.contentMd ?? question.prompt;
  if (/\b(Podaj|Wpisz|Wypisz|Nazwij)\b/.test(text) && !/(uzasadnij|wyjaśnij|wykaż|rozstrzygnij)/i.test(text)) return "Wpisz odpowiedź…";
  return "Napisz odpowiedź pełnymi zdaniami…";
}

/** A marked field's edge: a hint of green when right, a quiet grey when not — the verdict line says the rest. */
const FIELD_RIGHT = "border-[#16a34a]/40 [html[data-dashboard-theme=dark]_&]:border-[#4ade80]/35";
const FIELD_WRONG = "border-smoke";

/**
 * The answer field for the question's kind. `result` is the graded answer
 * once submitted in a practice: options turn green or red and lock.
 */
export function AnswerInput({
  question,
  value,
  onChange,
  onSubmit,
  result,
  locked = false,
  showCorrect = true,
  practice = false,
  renderText,
}: {
  question: Question;
  /** Draws an option's text when it is rich content (see QuestionBody). */
  renderText?: RenderText;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  result?: Answer;
  locked?: boolean;
  /** Mark the right option after a wrong pick (practice, not simulation). */
  showCorrect?: boolean;
  /** A practice's options: stacked rows with their keys and strikes. */
  practice?: boolean;
}) {
  const id = useId();
  // Options crossed out on this question (practice): a working note, kept until the question changes.
  const [strikes, setStrikes] = useState<{ id: string; letters: string[] }>({ id: question.id, letters: [] });
  const struck = strikes.id === question.id ? strikes.letters : NO_STRIKES;
  const setStruck = (next: (current: string[]) => string[]) => setStrikes({ id: question.id, letters: next(struck) });

  // A–D and 1–4 pick an option while the question is open.
  useEffect(() => {
    if (question.kind !== "choice" || question.parts || question.multi || locked) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toUpperCase();
      const index = LETTERS.indexOf(key) >= 0 ? LETTERS.indexOf(key) : ["1", "2", "3", "4"].indexOf(key);
      if (index >= 0 && question.choices?.[index] !== undefined && !struck.includes(LETTERS[index])) {
        event.preventDefault();
        onChange(LETTERS[index]);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [question, locked, onChange, struck]);

  // A CKE true/false or matching task: per part its label and statement, then the same option rows.
  if (question.kind === "choice" && question.parts) {
    const picks = value.split(";");
    const keys = question.answer.split(";");
    const pick = (index: number, letter: string) => {
      const next = question.parts!.map((_, at) => picks[at] ?? "");
      next[index] = letter;
      onChange(next.join(";"));
    };
    return (
      <div className="flex flex-col gap-5">
        {question.parts.map((part, index) => (
          <AnswerTray key={part.label + index} subject={question.subject} plain={practice} label={part.statement ? undefined : part.label}>
            {part.statement ? (
              <div className="mb-2 flex gap-2 text-pretty text-[15px] leading-6 text-charcoal">
                <span className="shrink-0 font-medium tabular-nums">{part.label}</span>
                <span className="min-w-0">{renderText ? renderText(part.statement) : part.statement}</span>
              </div>
            ) : null}
            <div role="radiogroup" aria-label={part.statement ? `Stwierdzenie ${part.label}` : `Luka ${part.label}`} className={cn("grid grid-cols-1 gap-2", !practice && "sm:grid-cols-2")}>
              {part.options.map((option) => {
                const picked = picks[index] === option.letter;
                const right = !!result && option.letter === keys[index] && (showCorrect || picked);
                const wrong = !!result && picked && option.letter !== keys[index];
                return (
                  <ChoiceOption key={option.letter} letter={option.letter} quiet plain={practice} keyHint={false} state={right ? "right" : wrong ? "wrong" : picked ? "picked" : result || locked ? "rest" : "idle"} disabled={locked} onClick={() => pick(index, option.letter)}>
                    {option.text ? (renderText ? renderText(option.text) : option.text) : null}
                  </ChoiceOption>
                );
              })}
            </div>
          </AnswerTray>
        ))}
      </div>
    );
  }

  if (question.kind === "choice") {
    const short = (question.choices ?? []).every((option) => option.length <= 18);
    // In a practice the options stack as full rows, each with its key and its strike; the sitting keeps its grid.
    const rows = practice;
    return (
      <AnswerTray subject={question.subject} plain={practice}>
        <div role="radiogroup" aria-label="Odpowiedzi" className={cn("grid grid-cols-1 gap-2", short && !rows && "sm:grid-cols-2")}>
          {question.choices?.map((choice, index) => {
            const letter = LETTERS[index];
            // closed_multi: the same rows, more than one picked ("AC").
            const picked = question.multi ? value.includes(letter) : value === letter;
            const right = !!result && (question.multi ? question.answer.includes(letter) : letter === question.answer) && (showCorrect || picked);
            const wrong = !!result && picked && (question.multi ? !question.answer.includes(letter) : !result.correct);
            const isStruck = !result && struck.includes(letter);
            return (
              <ChoiceOption
                key={letter}
                letter={letter}
                quiet
                plain={practice}
                keyHint={false}
                struck={isStruck}
                onStrike={rows && !locked ? () => setStruck((current) => (current.includes(letter) ? current.filter((entry) => entry !== letter) : [...current, letter])) : undefined}
                state={right ? "right" : wrong ? "wrong" : picked ? "picked" : result || locked ? "rest" : "idle"}
                disabled={locked}
                onClick={() => onChange(question.multi ? LETTERS.filter((candidate) => (candidate === letter ? !value.includes(letter) : value.includes(candidate))).join("") : letter)}
              >
                {renderText ? renderText(choice) : choice}
              </ChoiceOption>
            );
          })}
        </div>
      </AnswerTray>
    );
  }

  // A CKE answer written into the printed blanks: its fields are in the task's text (CkeSheet), none below it.
  if (practice && question.cke?.gaps) return null;

  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && question.kind !== "open") {
      event.preventDefault();
      onSubmit?.();
    }
  };

  // A CKE open answer waiting for CKE's marking has no verdict, so the field stays neutral.
  const judged = result && !result.pending ? result : undefined;
  const tone = judged ? (judged.correct ? FIELD_RIGHT : FIELD_WRONG) : "";
  // The field's verdict, inside its right edge: the same tick or cross the options get.
  const mark = judged ? (
    <span aria-hidden className="pointer-events-none absolute right-3 top-2.5 grid size-5 place-items-center">
      {judged.correct ? (
        <span className="grid size-5 place-items-center rounded-full bg-vivid-green text-[#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#22c55e] [html[data-dashboard-theme=dark]_&]:text-[#0a0a0a]">
          <Check className="size-3" strokeWidth={3} />
        </span>
      ) : judged.points > 0 ? (
        <CircleDashed className="size-4 text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={2.25} />
      ) : (
        <X className={cn("size-4", practice ? "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : "text-alert-red [html[data-dashboard-theme=dark]_&]:text-[#f87171]")} strokeWidth={2.5} />
      )}
    </span>
  ) : null;
  const placeholder = openPlaceholder(question);
  // Labelled lines as the arkusz prints them ("Rozstrzygnięcie:", "Uzasadnienie:"): one field each, one line per field in the answer.
  const fields = question.cke?.fields;
  if (question.kind === "open" && practice && fields) {
    const lines = value.split("\n");
    const set = (at: number, text: string) => onChange(fields.map((_, index) => (index === at ? text.replace(/\n/g, " ") : (lines[index] ?? ""))).join("\n"));
    return (
      <div className="flex flex-col gap-4">
        {fields.map((label, index) => {
          const long = index === fields.length - 1;
          return (
            <div key={index}>
              <label htmlFor={`${id}-field-${index}`} className="mb-2 block text-sm font-medium text-charcoal">
                {label}
              </label>
              {long ? (
                <textarea id={`${id}-field-${index}`} rows={3} disabled={locked} value={lines[index] ?? ""} onChange={(event) => set(index, event.target.value)} className={field({ size: "w-full px-3.5 py-2.5 text-[15px]", className: "block resize-y leading-6 [html[data-dashboard-theme=dark]_&]:border-smoke [html[data-dashboard-theme=dark]_&]:bg-transparent" })} />
              ) : (
                <input id={`${id}-field-${index}`} autoComplete="off" disabled={locked} value={lines[index] ?? ""} onChange={(event) => set(index, event.target.value)} className={field({ className: "[html[data-dashboard-theme=dark]_&]:border-smoke [html[data-dashboard-theme=dark]_&]:bg-transparent" })} />
              )}
            </div>
          );
        })}
      </div>
    );
  }
  if (question.kind === "open" && practice) {
    // The app's form textarea (dub's field): a hairline box, 12px corners, a grey footer with the length on the right.
    return (
      <div>
        <label htmlFor={`${id}-answer`} className="mb-2 block text-sm font-medium text-charcoal">
          Twoja odpowiedź
        </label>
        <div className={cn("relative overflow-hidden rounded-xl border bg-white transition-[border-color,box-shadow] [html[data-dashboard-theme=dark]_&]:bg-transparent", tone || "border-ash hover:border-smoke focus-within:border-graphite focus-within:ring-2 focus-within:ring-black/5")}>
          <textarea id={`${id}-answer`} rows={6} disabled={locked} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={cn("block w-full resize-y bg-transparent px-3.5 py-3 text-[15px] leading-6 text-charcoal outline-none placeholder:text-silver disabled:cursor-default", result && "pr-10")} />
          {mark}
          <div className="flex items-center justify-end border-t border-ash bg-canvas-muted px-3.5 py-1.5 text-xs tabular-nums text-fog">{value.trim().length} znaków</div>
        </div>
      </div>
    );
  }
  if (question.kind === "open") {
    return (
      <AnswerTray subject={question.subject} plain={practice} label={<label htmlFor={`${id}-answer`}>Twoja odpowiedź</label>}>
        <div className="relative">
          <textarea id={`${id}-answer`} rows={5} disabled={locked} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={field({ size: "w-full px-3 py-2.5 text-sm", tone: tone || undefined, className: cn("resize-y leading-6 shadow-[0_10px_24px_-16px_rgb(0_0_0/0.3)]", result && "pr-10") })} />
          {mark}
        </div>
      </AnswerTray>
    );
  }

  const many = question.kind === "numeric" && question.answer.includes(";");
  return (
    <AnswerTray subject={question.subject} plain={practice} label={<label htmlFor={`${id}-answer`}>{many ? "Rozwiązania" : "Odpowiedź"}</label>}>
      <div className="flex max-w-sm items-center gap-2">
        <span className="relative min-w-0 flex-1">
        <input
          id={`${id}-answer`}
          inputMode={question.kind === "numeric" ? "decimal" : "text"}
          autoComplete="off"
          spellCheck={false}
          disabled={locked}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onEnter}
          placeholder={many ? "np. 2; 5" : question.kind === "numeric" ? "Wpisz liczbę" : "Wpisz odpowiedź"}
          className={field({ tone: tone || undefined, className: cn("tabular-nums shadow-[0_10px_24px_-16px_rgb(0_0_0/0.3)]", result && "pr-10") })}
        />
        {mark}
        </span>
        {question.unit ? <span className="shrink-0 text-sm text-steel">{question.unit}</span> : null}
      </div>
      {many ? <p className={cn("pt-2 text-xs text-steel", !practice && "px-1.5 pb-0.5")}>Rozwiązania oddziel średnikiem.</p> : null}
    </AnswerTray>
  );
}

/**
 * The response right after submitting (§21): one line that leads with the
 * verdict in its colour — "Dobrze." in green, "Nie tym razem." and
 * "Częściowo." in the practice's amber — then, after a miss, the right
 * answer and the points, in the page's grey. One try (2026-11-13): the
 * first check is the answer.
 */
export function Verdict({ question, result }: { question: Question; result: Answer }) {
  // A CKE open answer has no verdict until CKE's marking exists.
  if (result.pending) return null;
  const correct = result.correct;
  const partial = !correct && result.points > 0;
  const tone = correct ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : MISS_TEXT;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-1.5 text-sm text-steel motion-safe:animate-rise [--offset:4px]">
      <span className={cn("inline-flex items-center gap-1.5 font-semibold", tone)}>
        {/* ◐ for part marks, as the Ocena card's partial rows: ✕ would say wrong. */}
        {correct ? <Check className="size-4" strokeWidth={2.5} aria-hidden /> : partial ? <CircleDashed className="size-4" strokeWidth={2.25} aria-hidden /> : <X className="size-4" strokeWidth={2.5} aria-hidden />}
        {correct ? "Dobrze." : partial ? "Częściowo." : "Nie tym razem."}
      </span>
      {!correct && question.kind !== "open" ? (
        <span>
          <span className="hidden sm:inline">Poprawna odpowiedź: </span>
          <span className="font-medium text-charcoal">{displayAnswer(question)}</span>
        </span>
      ) : null}
      <span className="hidden tabular-nums text-fog sm:inline">
        · {result.points} z {question.points} pkt
      </span>
    </p>
  );
}

/** The practice's miss colour: amber, never red. */
const MISS_TEXT = "text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]";

/** A sentence's first letter in lower case, to follow a colon. */
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A section's label. No source mark on it: CKE's material is credited by its "Źródło" caption, Examax's help once in the foot line. */
function SheetHead({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h3 id={id} className="text-xs font-medium text-steel">
      {children}
    </h3>
  );
}

/** Worked steps: each number in a small paper-mist circle, a hairline joining them, the working beside it and its "why" under it. */
function StepTable({ steps, why, render, delay = 0 }: { steps: string[]; why?: string[]; render: RenderText; delay?: number }) {
  return (
    <ol className="mt-3 flex flex-col">
      {steps.map((step, index) => (
        <li key={index} className="relative flex gap-3 pb-4 last:pb-0 motion-safe:animate-rise [--offset:4px]" style={{ animationDelay: `${delay + index * 40}ms` }}>
          {index < steps.length - 1 ? <span aria-hidden className="absolute bottom-0 left-[9.5px] top-6 w-px bg-ash" /> : null}
          <span aria-hidden className="relative mt-[3px] grid size-5 shrink-0 place-items-center rounded-full bg-paper-mist font-geist-mono text-[11px] font-medium tabular-nums text-steel">
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-pretty text-body-lg leading-[1.65] tabular-nums text-charcoal">{render(step)}</span>
            {why?.[index] ? <span className="mt-0.5 block text-pretty text-[13px] leading-5 text-fog">{render(why[index])}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The explanation after a check (2026-11-13, the user's own brief; one sheet since 2026-11-18; one answer and one
 * explanation since 2026-12-01, E7): one white card under the answer. After a miss its head says so, with the points.
 * Then, a hairline between sections: the one answer on its soft-mint row ("Odpowiedź": the key, or CKE's model answer
 * for an open task); where it went wrong; ONE explanation, "Jak to rozwiązać" (Examax's steps, or CKE's own solution
 * when there are none); a similar example; "Następnym razem"; then CKE's reference material, folded: the transcript
 * and "Zasady oceniania CKE" (its criteria, and its solution when the steps explained it), each with its "Źródło"
 * caption linking the paper's document on cke.gov.pl. After a right answer it is the same sheet without the head,
 * folded (SolutionFold).
 */
/** What the explanation card holds for this answer; a section with nothing in it is never drawn. */
function explanationParts(question: Question, result: Answer) {
  // A CKE open answer waits for CKE's marking: no miss, no score, only the explanation.
  const missed = !result.correct && !result.pending;
  const reveal = question.cke?.reveal;
  // A closed single choice knows what the student picked: only that option's line (2026-11-26, director). A task of
  // several parts or picks can't name one option, so it shows none. An open or numeric task can't know the student's
  // own mistake: it shows the common one, headed "Częsty błąd".
  const closed = question.kind === "choice";
  const single = closed && !question.parts && !question.multi;
  const common = closed ? undefined : question.mistakes[0];
  const mistake = single ? question.optionMistakes?.[result.value] : common;
  // Never after a right answer. An open answer waiting for marking may still be wrong: it shows the common mistake.
  const shown = (missed || (!closed && result.pending)) && mistake ? mistake : null;
  // Without Examax's own line, "Następnym razem" warns of the common mistake, unless the sheet already shows it.
  const next = question.nextTime ?? (common && !shown ? `Uważaj na: ${lower(common.replace(/\.$/, ""))}.` : null);
  const model = question.kind === "open" && typeof reveal?.answer?.model === "string" && reveal.answer.model.trim() ? (reveal.answer.model as string) : null;
  const parts = {
    missed,
    reveal,
    mistake: shown,
    mistakeHead: closed ? "Gdzie był błąd" : "Częsty błąd",
    // A CKE task without Examax's steps yet shows only CKE's own solution.
    steps: !(question.cke && !question.solution.length) && question.solution.length > 0,
    criteria: !!reveal?.criteria?.length && (question.kind === "open" || question.points > 1),
    official: !!reveal?.officialSolutionMd?.trim(),
    // The final answer's row: a closed or numeric task's key, or an open task's CKE model answer.
    final: question.kind !== "open" ? (question.answer ? displayAnswer(question) : null) : model,
    transcript: !!reveal?.transcriptMd?.trim(),
    example: exampleFor(question),
    next,
  };
  return { ...parts, body: !!(parts.mistake || parts.steps || parts.criteria || parts.official || parts.final || parts.transcript || parts.example || parts.next) };
}

/** Whether the sheet holds any of Examax's own help (the foot line credits it only then). */
const examaxHelp = (parts: ReturnType<typeof explanationParts>) => !!(parts.mistake || parts.steps || parts.example || parts.next);

/** A formula set in a line of text: display fractions as text fractions, so the line keeps its height. */
const textStyle = (md: string) => md.replace(/\\dfrac/g, "\\tfrac");

/** Rich text inside a line: CKE Markdown's blocks flattened, so maths sits in the sentence at text size. */
const INLINE_TEXT = "[&_div]:inline [&_p]:inline [&_.katex]:text-[1em]";

/** The sheet's body copy. */
const SHEET_BODY = "max-w-[68ch] text-pretty text-body-lg leading-[1.65] text-charcoal";

/** CKE's reference material, folded until asked for: a label on the left, "Pokaż"/"Ukryj" on the right. */
function Fold({ label, show, hide, children }: { label: string; show: string; hide: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <SheetHead>{label}</SheetHead>
        <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-controls={id} className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          {open ? hide : show}
          <ChevronDown className={cn("size-3.5 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} strokeWidth={2} aria-hidden />
        </button>
      </div>
      <div id={id} hidden={!open} className="mt-2">
        {open ? children : null}
      </div>
    </div>
  );
}

/** The transcript, folded until asked for. */
function TranscriptFold({ md, render, caption }: { md: string; render: RenderText; caption?: React.ReactNode }) {
  return (
    <Fold label="Transkrypcja" show="Pokaż transkrypcję" hide="Ukryj transkrypcję">
      <div className={SHEET_BODY}>{render(md)}</div>
      {caption}
    </Fold>
  );
}

/**
 * Where CKE's material comes from, under it: "Źródło: Zasady oceniania CKE · MMAP-P0-100-2505", linked to that
 * document on cke.gov.pl (the reveal carries only such links), or plain when the paper has none.
 */
function SourceCaption({ question, document }: { question: Question; document: "zasady" | "transkrypcja" }) {
  const info = question.cke;
  if (!info) return null;
  const kind = info.source?.kind;
  // An informator or zbiór publishes its own solutions: the publication is the source.
  const publication = document === "zasady" && (kind === "informator" || kind === "zbior");
  const label = document === "transkrypcja" ? "Transkrypcja CKE" : publication ? (kind === "informator" ? "Informator CKE" : "Zbiór zadań CKE") : "Zasady oceniania CKE";
  const url = info.reveal?.documents?.[publication ? "arkusz" : document];
  const text = [label, info.source?.ckeCode ?? info.source?.year].filter(Boolean).join(" · ");
  return (
    <p className="mt-3 text-xs text-steel">
      Źródło:{" "}
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="rounded-sm underline decoration-ash underline-offset-2 outline-none transition-colors hover:text-charcoal hover:decoration-steel focus-visible:ring-2 focus-visible:ring-black/50">
          {text}
        </a>
      ) : (
        text
      )}
    </p>
  );
}

export function Explanation({ question, result, renderText, criteria: showCriteria = true, head = true }: { question: Question; result: Answer; renderText?: RenderText; /** Off where the task's levels are shown as the marking (Obliczenia). */ criteria?: boolean; /** Off where the view already states the result and its points (a report's task, a past practice). */ head?: boolean }) {
  const render = renderText ?? ((text: string) => text);
  const parts = explanationParts(question, result);
  const { missed, reveal, mistake, mistakeHead, steps, official, transcript, example, next } = parts;
  const criteria = parts.criteria && showCriteria;
  // Obliczenia show the key beside the student's line already.
  const final = showCriteria ? parts.final : null;
  // One explanation: Examax's steps, or CKE's own solution when there are none. With the steps, CKE's solution waits in the fold.
  const officialHere = official && !steps;
  const fold = criteria || (official && steps);
  const body = !!(mistake || steps || officialHere || fold || final || transcript || example || next);
  const partial = missed && result.points > 0;
  const right = result.correct && !result.pending;
  if (!missed && !body) return null;
  // The sheet's one frost: the result strip, in the result's own colour (amber for a miss or part, green when right).
  const strip = head && (missed || right);
  let row = 0;
  const rise = () => ({ className: "py-4 first:pt-0 last:pb-0 motion-safe:animate-rise [--offset:4px]", style: { animationDelay: `${row++ * 40}ms` } });
  return (
    <section aria-label="Wyjaśnienie" className="overflow-hidden rounded-2xl border border-ash bg-white motion-safe:animate-rise [--offset:4px] [html[data-dashboard-theme=dark]_&]:bg-transparent">
      {strip ? (
        <div role="status" className={cn("relative flex items-center gap-1.5 overflow-hidden px-6 py-4 text-sm text-steel", body && "border-b border-ash")}>
          <Frost tint={missed ? "#f59e0b" : "#16a34a"} />
          <span aria-hidden className={cn("relative grid size-5 shrink-0 place-items-center rounded-full", missed ? "bg-soft-amber text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" : "bg-soft-mint text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]")}>
            {missed ? partial ? <CircleDashed className="size-3" strokeWidth={2.5} /> : <X className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
          </span>
          <span className="relative font-semibold text-charcoal">{missed ? (partial ? "Częściowo" : "Nie tym razem") : "Dobrze"}</span>
          <span className="relative tabular-nums">
            · {result.points} z {question.points} pkt
          </span>
        </div>
      ) : null}
      {body ? (
        <div className="flex flex-col divide-y divide-ash px-6 py-5">
          {/* The one answer first; then where it went wrong, the one explanation, Examax's extras; CKE's reference material last, folded. */}
          {final ? (
            <div {...rise()}>
              <div className="-mx-3 flex items-baseline gap-3 rounded-xl bg-soft-mint px-3 py-2.5">
                <span className="shrink-0 text-xs font-medium text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]">Odpowiedź</span>
                <span className={cn("min-w-0 text-pretty text-body-lg font-medium leading-[1.65] tabular-nums text-charcoal", INLINE_TEXT)}>{render(textStyle(final))}</span>
              </div>
            </div>
          ) : null}
          {mistake ? (
            <div {...rise()}>
              <SheetHead>{mistakeHead}</SheetHead>
              <div className={cn("mt-2", SHEET_BODY)}>{render(mistake)}</div>
            </div>
          ) : null}
          {steps ? (
            <div {...rise()}>
              <SheetHead>Jak to rozwiązać</SheetHead>
              <StepTable steps={question.solution} why={question.why} render={render} delay={row * 40} />
              {/* A model answer adds something to an essay; for a maths proof it would only repeat the steps. A CKE task has CKE's own. */}
              {question.kind === "open" && question.subject !== "math" && !question.cke ? (
                <p className={cn("mt-3", SHEET_BODY)}>
                  <span className="text-steel">Przykładowa odpowiedź: </span>
                  {question.answer}
                </p>
              ) : null}
            </div>
          ) : officialHere && reveal?.officialSolutionMd ? (
            <div {...rise()}>
              <SheetHead>Jak to rozwiązać</SheetHead>
              <div className={cn("mt-2", SHEET_BODY)}>{render(reveal.officialSolutionMd)}</div>
              <SourceCaption question={question} document="zasady" />
            </div>
          ) : null}
          {example ? (
            <div {...rise()}>
              <SheetHead>Podobny przykład</SheetHead>
              <div className={cn("mt-2", SHEET_BODY)}>{render(example.prompt)}</div>
              <StepTable steps={example.steps} render={render} delay={row * 40} />
            </div>
          ) : null}
          {next ? (
            <div {...rise()}>
              <SheetHead>Następnym razem</SheetHead>
              <div className={cn("mt-2", SHEET_BODY)}>{render(next)}</div>
            </div>
          ) : null}
          {/* A listening task's script: its own part of CKE's transkrypcja, folded. */}
          {transcript && reveal?.transcriptMd ? (
            <div {...rise()}>
              <TranscriptFold md={reveal.transcriptMd} render={render} caption={<SourceCaption question={question} document="transkrypcja" />} />
            </div>
          ) : null}
          {fold ? (
            <div {...rise()}>
              <Fold label="Zasady oceniania CKE" show="Pokaż" hide="Ukryj">
                {criteria && reveal?.criteria ? (
                  <dl className="mt-1 flex flex-col gap-2.5">
                    {reveal.criteria.map((criterion, index) => (
                      <div key={index} className="flex gap-3">
                        <dt className="w-16 shrink-0 text-sm font-medium tabular-nums text-charcoal">{criterion.name}</dt>
                        <dd className={cn("min-w-0 whitespace-pre-line text-sm leading-6 text-slate")}>{render(criterion.description)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {steps && official && reveal?.officialSolutionMd ? (
                  <div className={cn(criteria && "mt-4")}>
                    <SheetHead>Rozwiązanie</SheetHead>
                    <div className={cn("mt-2", SHEET_BODY)}>{render(reveal.officialSolutionMd)}</div>
                  </div>
                ) : null}
                <SourceCaption question={question} document="zasady" />
              </Fold>
            </div>
          ) : null}
        </div>
      ) : null}
      {/* One quiet source line: the task is CKE's, the explanation Examax's, and Examax isn't CKE's. */}
      {body && question.cke ? (
        <p className="border-t border-ash px-6 py-3 text-xs text-steel">
          Zadanie: {ckeSourceLine(question)}
          {examaxHelp(parts) ? " · Wyjaśnienie: Examax" : null} · Examax nie jest powiązany z CKE.
        </p>
      ) : null}
    </section>
  );
}

/** After a right answer: the green line stays, and the same explanation waits behind one quiet text button. */
export function SolutionFold({ question, result, renderText }: { question: Question; result: Answer; renderText?: RenderText }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  // Nothing to show behind the button: no button.
  if (!explanationParts(question, result).body) return null;
  return (
    <div>
      <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-controls={id} className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
        {open ? "Ukryj rozwiązanie" : "Zobacz rozwiązanie"}
        <ChevronDown className={cn("size-4 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} strokeWidth={2} aria-hidden />
      </button>
      <div id={id} className="mt-3" hidden={!open}>
        {open ? <Explanation question={question} result={result} renderText={renderText} /> : null}
      </div>
    </div>
  );
}

/** The AI's other way of saying it, in the student's preferred style (Settings › Preferencje nauki): the gist only, the idea with the worked steps, or the idea with a fresh example to try. */
export function explanationText(question: Question, style: "short" | "steps" | "examples" = "steps") {
  const sentences = question.ai.split(/(?<=[.!?])\s+/);
  return style === "short" ? sentences.slice(0, 2).join(" ") : style === "examples" ? `${question.ai} Spróbuj na innym przykładzie, zanim przejdziesz dalej.` : question.ai;
}

/** `text` as it is "written": nothing for a beat, then three words at a time. */
export function useStream(text: string) {
  const words = text.split(/(\s+)/);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= words.length) return;
    const timer = window.setTimeout(() => setShown((value) => Math.min(words.length, value + 3)), shown === 0 ? 380 : 26);
    return () => window.clearTimeout(timer);
  }, [shown, words.length]);
  return { text: words.slice(0, shown).join(""), started: shown > 0, done: shown >= words.length };
}

/**
 * "Wyjaśnij z AI" (§22): the same idea another way. It is the task's stored explanation, shown at once: no AI call, no
 * study session, so it works on every plan (E6 decision (a)). `onAsk` opens the task's real conversation.
 */
export function AiExplanation({ question, style = "steps", onAsk }: { question: Question; style?: "short" | "steps" | "examples"; onAsk?: () => void }) {
  return (
    <div className="rounded-cards border border-ash bg-white px-4 py-3">
      <div className="flex items-center gap-2">
        <AccentTile icon={Sparkles} accent="yellow" size="xs" />
        <p className="text-sm font-medium text-charcoal">Korepetytor AI</p>
        <Badge className="ml-auto">Inaczej</Badge>
      </div>
      <div className="mt-2 text-sm leading-6 text-slate">
        <ReplyText text={explanationText(question, style)} />
      </div>
      {onAsk ? (
        <button type="button" onClick={onAsk} className="mt-2 rounded-sm text-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          Zapytaj Korepetytora
        </button>
      ) : null}
    </div>
  );
}

/**
 * "Ocena" — an open answer marked against the task's CKE criteria (Pro:
 * "AI-marked essays"), in dub's finalReview rows: a tile with ✓, ◐ or ✕,
 * the criterion, one grey line quoting what earned it or naming what is
 * missing, and the points. The honest note lives in the badge's tooltip.
 * On a plan without it, the one gating pattern (LockedPanel) over the same
 * rows blurred; the answer is still checked and scored as always.
 */
export function Assessment({ question, value, locked = false }: { question: Question; value: string; locked?: boolean }) {
  // Never on a CKE task: its open answers wait for CKE's marking, not keyword matching.
  if (question.cke) return null;
  const marks = assess(question, value);
  if (!marks.length) return null;
  const rows = (blurred: boolean) => (
    <div className="flex flex-col divide-y divide-ash overflow-hidden rounded-lg border border-ash bg-canvas-muted">
      {marks.map((mark) => {
        const full = mark.points >= mark.max;
        const some = !full && mark.points > 0;
        return (
          <div key={mark.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-black/5 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]">
                {full ? <Check className="size-4 text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2.5} aria-label="Spełnione" /> : some ? <CircleDashed className="size-4 text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={2.25} aria-label="Częściowo" /> : <X className="size-4 text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={2.5} aria-label="Niespełnione" />}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-charcoal">{mark.name}</div>
                <p className="truncate text-xs font-medium text-fog">{blurred ? "Twoja odpowiedź: …" : mark.quote ? `Twoja odpowiedź: „${mark.quote}”` : mark.miss.charAt(0).toUpperCase() + mark.miss.slice(1)}</p>
              </div>
            </div>
            <span className="shrink-0 pr-1 text-sm font-medium tabular-nums text-charcoal">
              {mark.points}/{mark.max}
            </span>
          </div>
        );
      })}
    </div>
  );
  if (locked)
    return (
      <AiTeaser label="Ocena Korepetytora" className="rounded-cards border border-ash bg-white motion-safe:animate-rise [--offset:4px]">
        <div className="p-4">{rows(true)}</div>
      </AiTeaser>
    );
  return (
    <section aria-labelledby="assessment" className="flex flex-col gap-3 motion-safe:animate-rise [--offset:4px]">
      <div className="flex items-center gap-2">
        <h2 id="assessment" className="text-sm font-semibold text-charcoal">
          Ocena
        </h2>
        <Tooltip content="Ocena orientacyjna według klucza CKE — egzaminator może ocenić inaczej.">
          <span tabIndex={0} className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-black/50">
            <Badge tone="violet" icon={Sparkles}>
              Ocena AI
            </Badge>
          </span>
        </Tooltip>
      </div>
      {rows(false)}
    </section>
  );
}
