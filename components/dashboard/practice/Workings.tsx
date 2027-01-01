"use client";

import { useId, useState } from "react";
import { Check, Maximize2, Undo2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Scratchpad, ScratchTools, useScratch, type EraserSize, type ScratchTool } from "@/components/dashboard/simulation/Scratchpad";
import type { RenderText } from "@/components/dashboard/practice/Question";
import type { Question } from "@/lib/dashboard/bank";
import type { InkKind } from "@/components/dashboard/simulation/ink";
import type { Answer } from "@/lib/dashboard/types";
import { markScheme, sumOfPicks, type MarkNote, type MarkRow } from "@/lib/dashboard/selfMark";
import { cn } from "@/lib/cn";
import { MathAnswer, MathField } from "@/components/dashboard/practice/MathField";

/*
 * "Obliczenia" — a maths open task's written work, as the arkusz gives it:
 * the squared paper to work on (the Brudnopis's drawing core, `fit` layout,
 * smart strokes) and, under it, the one line for the result, as CKE prints
 * "Odpowiedź: ……". A proof ("Wykaż", "Udowodnij", "Uzasadnij") has the paper
 * only. "Pełny ekran" opens the same page large over the screen: the same
 * strokes, drawn on either. Once checked, the key sits beside the student's
 * line and the task's own CKE levels become the marking (SelfMark): the
 * student picks the level they reached — never points for a matching line
 * alone.
 */

export type WorkingsKind = "work" | "proof";

/** A maths open task worked on paper: "work" with an answer line, "proof" without one. Null for any other task. */
export function workingsOf(question: Question): WorkingsKind | null {
  // CKE tasks only: a sample open task is still marked by its keywords, from its written answer.
  if (!question.cke || question.subject !== "math" || question.kind !== "open") return null;
  // Printed blanks or labelled lines take the answer in the task itself.
  if (question.cke?.gaps || question.cke?.fields) return null;
  const text = question.cke?.sheet.contentMd ?? question.prompt;
  return /(Wykaż|Udowodnij|Uzasadnij)/i.test(text) && !/Zapisz obliczenia/i.test(text) ? "proof" : "work";
}

/** What a proof's attempt records: the work is on the paper, the line has nothing in it. */
export const PROOF_VALUE = "Rozwiązanie na kartce";

/** The page a task's Obliczenia keep, within its owner's (a practice's, a sitting's) scratch record. */
export const workPage = (questionId: string) => `${questionId}:work`;

/** The task's paper with its tools; `sheet` sets it as the arkusz prints it ("Miejsce na obliczenia", white paper, literal colours). */
export function Workings({ ownerId, question, locked = false, sheet = false, tool: forced, ink, scratch: given }: { ownerId: string; question: Question; locked?: boolean; sheet?: boolean; /** The tool from the sheet's own dock (a sitting); the paper's toolbar otherwise. */ tool?: ScratchTool; /** A sitting's pen. */ ink?: InkKind; /** The page's state, when the caller reads it too (a proof's "Sprawdź" waits for ink). */ scratch?: ReturnType<typeof useScratch> }) {
  const local = useScratch(ownerId, workPage(question.id));
  const scratch = given ?? local;
  const [own, setOwn] = useState<ScratchTool>("pen");
  const [size, setSize] = useState<EraserSize>("m");
  const [full, setFull] = useState(false);
  const titleId = useId();
  const tool = forced ?? own;
  const write = locked ? () => {} : scratch.write;
  const paper = (large: boolean) => <Scratchpad strokes={scratch.strokes} write={write} tool={tool} size={size} layout="fit" smart={!ink} ink={ink} light={sheet} label={sheet || large ? "" : "Obliczenia"} className={cn(sheet && "rounded-none border-[#bdbdbd] bg-[#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#ffffff]", large && "rounded-xl")} />;
  const tools = (large: boolean) =>
    sheet ? (
      <>
        <button type="button" onClick={scratch.undo} disabled={!scratch.canUndo || locked} aria-label="Cofnij" title="Cofnij" className="grid size-7 place-items-center rounded-md text-[#555555] outline-none transition-colors hover:bg-[#f2f2f2] focus-visible:ring-2 focus-visible:ring-[#111111]/40 disabled:pointer-events-none disabled:opacity-40">
          <Undo2 className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
        {large ? null : (
          <button type="button" onClick={() => setFull(true)} aria-label="Pełny ekran" title="Pełny ekran" className="grid size-7 place-items-center rounded-md text-[#555555] outline-none transition-colors hover:bg-[#f2f2f2] focus-visible:ring-2 focus-visible:ring-[#111111]/40">
            <Maximize2 className="size-3.5" strokeWidth={2} aria-hidden />
          </button>
        )}
      </>
    ) : (
      <ScratchTools tool={own} onTool={setOwn} size={size} onSize={setSize} scratch={scratch} keys={false} colors={false} clear={!locked} onExpand={large ? undefined : () => setFull(true)} />
    );

  return (
    <div>
      {sheet ? (
        <div className="mb-1 flex items-center justify-between">
          <p className="text-[13px] font-bold">Miejsce na obliczenia</p>
          <span className="flex items-center gap-0.5 print:hidden">{tools(false)}</span>
        </div>
      ) : null}
      <div className="relative">
        {sheet ? null : (
          <span className={cn("absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-lg border border-ash bg-white p-0.5 shadow-sm [html[data-dashboard-theme=dark]_&]:bg-[#1c1c1c]", locked && "hidden")}>{tools(false)}</span>
        )}
        {paper(false)}
      </div>
      <Modal open={full} onClose={() => setFull(false)} labelledBy={titleId} size="lg" className={cn("max-w-[min(1200px,calc(100vw-2rem))]! p-3", sheet && "bg-[#ffffff] [html[data-dashboard-theme=dark]_&]:bg-[#ffffff]")}>
        <div className="mb-2 flex items-center justify-between gap-3 pl-1">
          <h2 id={titleId} className={cn("text-sm font-medium", sheet ? "text-[#111111]" : "text-charcoal")}>
            {sheet ? "Miejsce na obliczenia" : "Obliczenia"}
          </h2>
          <span className="flex items-center gap-0.5">
            {locked ? null : tools(true)}
            <button type="button" onClick={() => setFull(false)} aria-label="Zamknij" className={cn("ml-1 grid size-8 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", sheet ? "text-[#555555] hover:bg-[#f2f2f2]" : "text-steel hover:bg-paper-mist hover:text-charcoal")}>
              <X className="size-4" strokeWidth={2} aria-hidden />
            </button>
          </span>
        </div>
        <div className="max-h-[calc(100dvh-7rem)] overflow-y-auto">{full ? paper(true) : null}</div>
      </Modal>
    </div>
  );
}

/** The one line for the result, in its small hairline box: a maths field, its maths shown set under it. */
export function AnswerLine({ value, onChange, locked = false, onEnter }: { value: string; onChange: (value: string) => void; locked?: boolean; onEnter?: () => void }) {
  const id = useId();
  return (
    <div className="mt-3 rounded-xl border border-ash bg-white px-3 py-2 transition-[border-color,box-shadow] focus-within:border-graphite focus-within:ring-2 focus-within:ring-black/5 [html[data-dashboard-theme=dark]_&]:bg-transparent">
      <label htmlFor={id} className="block text-xs text-steel">
        Odpowiedź
      </label>
      <MathField
        id={id}
        locked={locked}
        value={value}
        onChange={onChange}
        onEnter={onEnter}
        className="mt-0.5 block w-full bg-transparent text-[15px] leading-6 text-charcoal outline-none placeholder:text-silver disabled:cursor-default"
      />
    </div>
  );
}

/** The key's text: CKE's model answer once revealed, else the question's own. */
const keyOf = (question: Question) => {
  const model = question.cke?.reveal?.answer?.model;
  return typeof model === "string" && model.trim() ? model : question.answer;
};

/** A line reduced to what it says: no TeX wrappers, spaces or interval brackets' spelling, fractions as a/b. */
function plain(text: string) {
  return text
    .toLowerCase()
    .replace(/\$/g, "")
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/\\left|\\right|\\,|\\;|\\!|\\ /g, "")
    .replace(/\\in(?![a-z])/g, "∈")
    .replace(/\\le(?![a-z])|\\leq/g, "≤")
    .replace(/\\ge(?![a-z])|\\geq/g, "≥")
    .replace(/\\ne(?![a-z])|\\neq/g, "≠")
    .replace(/\\pi(?![a-z])/g, "π")
    .replace(/\\sqrt/g, "√")
    .replace(/\\cdot|·|×/g, "*")
    .replace(/[{}\s]/g, "")
    .replace(/;/g, ",")
    .replace(/\(([-\d.]+)\)/g, "$1")
    .replace(/^[a-z]\s*(=|∈)/, "")
    .replace(/,/g, ".")
    .replace(/\.$/, "");
}

/** The key beside the student's line, after the check: the same or not, never points. */
export function KeyLine({ question, value, renderText }: { question: Question; value: string; renderText?: RenderText }) {
  const key = keyOf(question);
  if (!key?.trim()) return null;
  const same = !!value.trim() && plain(value) === plain(key);
  return (
    <div className="mt-3 flex flex-col gap-1.5 rounded-xl border border-ash px-3 py-2.5 text-sm">
      <div className="flex items-baseline gap-3">
        <span className="w-28 shrink-0 text-xs text-steel">Twoja odpowiedź</span>
        <span className="min-w-0 flex-1 text-pretty text-charcoal">{value.trim() ? <MathAnswer value={value} /> : <span className="text-fog">—</span>}</span>
        {value.trim() ? (
          <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", same ? "text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" : "text-steel")}>
            {same ? <Check className="size-3.5" strokeWidth={2.5} aria-hidden /> : null}
            {same ? "Zgadza się z kluczem" : "Inna niż w kluczu"}
          </span>
        ) : null}
      </div>
      <div className="flex items-baseline gap-3">
        <span className="w-28 shrink-0 text-xs text-steel">Klucz CKE</span>
        <span className="min-w-0 flex-1 text-pretty font-medium text-charcoal [&_div]:inline [&_p]:inline">{renderText ? renderText(key) : key}</span>
      </div>
    </div>
  );
}

/** The task's own CKE levels ("2 pkt", "1 pkt", "0 pkt"), lowest first: the marking, verbatim. */
export function markLevels(question: Question) {
  const scheme = markScheme(question);
  return scheme?.kind === "levels" ? scheme.rows[0].options.map((option) => ({ name: `${option.points} pkt`, points: option.points, description: option.description ?? "" })) : [];
}

/** A pick's pill: the points, filled when chosen. */
function PointsPill({ points, on, wide }: { points: number; on: boolean; wide?: boolean }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center justify-center rounded-full border px-2.5 text-xs font-medium tabular-nums transition-colors", wide ? "min-w-14" : "min-w-8", on ? "border-charcoal bg-charcoal text-white [html[data-dashboard-theme=dark]_&]:border-[#ededed] [html[data-dashboard-theme=dark]_&]:bg-[#ededed] [html[data-dashboard-theme=dark]_&]:text-[#0a0a0a]" : "border-ash text-steel group-hover:border-smoke group-hover:text-charcoal")}>
      {wide ? `${points} pkt` : points}
    </span>
  );
}

/**
 * Self-marking against CKE's zasady (lib/dashboard/selfMark.ts). One scale ("2 pkt", "1 pkt", "0 pkt"): each level
 * as a pill with its description, the student picks the one they reached. Several criteria or stages: one quiet row
 * each, a pick from 0 to its maximum, and the task's points are the sum once every row has one. Nothing is scored
 * until then. CKE's remarks stand under the picks, folded (MarkNotes). `onMark` gets the points (null while a row is still open) and the picks per row.
 */
export function SelfMark({ question, answer, onMark, renderText }: { question: Question; answer: Answer; onMark: (points: number | null, parts?: Array<number | null>) => void; renderText?: RenderText }) {
  const scheme = markScheme(question);
  const labelId = useId();
  if (!scheme) return null;
  const render = (text: string) => (renderText ? renderText(text) : text);
  const box = "rounded-2xl border border-ash bg-white px-5 py-4 motion-safe:animate-rise [--offset:4px] [html[data-dashboard-theme=dark]_&]:bg-transparent";

  if (scheme.kind === "levels") {
    const picked = answer.self ? answer.points : null;
    return (
      <section aria-labelledby={labelId} className={box}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={labelId} className="text-xs font-medium text-steel">
            Oceń się według zasad CKE
          </h2>
          {picked !== null ? <span className="text-xs tabular-nums text-fog">{picked} z {question.points} pkt</span> : null}
        </div>
        <div role="radiogroup" aria-labelledby={labelId} className="mt-3 flex flex-col divide-y divide-ash">
          {scheme.rows[0].options.map((level) => {
            const on = picked === level.points;
            return (
              <button key={level.points} type="button" role="radio" aria-checked={on} onClick={() => onMark(level.points)} className="group flex items-start gap-3 py-2.5 text-left outline-none first:pt-0 last:pb-0 focus-visible:ring-2 focus-visible:ring-black/50">
                <span className="mt-0.5">
                  <PointsPill points={level.points} on={on} wide />
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-line text-pretty text-sm leading-6 text-slate">{render(level.description ?? "")}</span>
              </button>
            );
          })}
        </div>
        <MarkNotes notes={scheme.notes} render={render} />
      </section>
    );
  }

  const picks = scheme.rows.map((_, index) => answer.selfParts?.[index] ?? null);
  const total = answer.self ? answer.points : null;
  const pick = (row: number, points: number) => {
    const next = picks.map((value, index) => (index === row ? points : value));
    onMark(sumOfPicks(scheme, next), next);
  };
  return (
    <section aria-labelledby={labelId} className={box}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={labelId} className="text-xs font-medium text-steel">
          Oceń według kryteriów CKE
        </h2>
        <span className="text-xs tabular-nums text-fog">{total !== null ? `${total} z ${scheme.max} pkt` : `${picks.filter((value) => value !== null).length} z ${scheme.rows.length} ${scheme.kind === "stages" ? "etapów" : "kryteriów"}`}</span>
      </div>
      <div className="mt-3 flex flex-col divide-y divide-ash">
        {scheme.rows.map((row, index) => (
          <CriterionRow key={row.name + index} row={row} picked={picks[index]} onPick={(points) => pick(index, points)} render={render} />
        ))}
      </div>
      <MarkNotes notes={scheme.notes} render={render} />
    </section>
  );
}

/** What the zasady add to the points: Examax's own line (a misprint in them) always open, CKE's "Uwagi" behind one button. */
function MarkNotes({ notes, render }: { notes: MarkNote[]; render: (text: string) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const textId = useId();
  const own = notes.filter((note) => /^uwaga examax$/i.test(note.name));
  const cke = notes.filter((note) => !own.includes(note));
  if (!notes.length) return null;
  return (
    <div className="mt-3 flex flex-col items-start gap-2 border-t border-ash pt-3 text-pretty text-sm leading-6 text-slate">
      {own.map((note, index) => (
        <div key={index} className="w-full whitespace-pre-line">
          {render(note.text)}
        </div>
      ))}
      {cke.length ? (
        <>
          <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-controls={textId} className="rounded-md text-xs font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            {open ? "Ukryj uwagi" : "Uwagi CKE"}
          </button>
          <div id={textId} hidden={!open} className="w-full">
            {open ? (
              <div className="flex flex-col gap-3">
                {cke.map((note, index) => (
                  <div key={index} className="whitespace-pre-line">
                    {cke.length > 1 ? <p className="font-medium text-charcoal">{note.name}</p> : null}
                    {render(note.text)}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** One criterion or stage: its name, its scale as pills, and CKE's wording folded behind "Zasady". */
function CriterionRow({ row, picked, onPick, render }: { row: MarkRow; picked: number | null; onPick: (points: number) => void; render: (text: string) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const nameId = useId();
  const textId = useId();
  // The levels' own wording where CKE gives it per level (E8 Polish), else the criterion's text.
  const wording = row.description || row.options.filter((option) => option.description).map((option) => `${option.points} pkt – ${option.description}`).join("\n");
  return (
    <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <span id={nameId} className="min-w-0 text-pretty text-sm font-medium text-charcoal">
          {row.name}
        </span>
        {wording ? (
          <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-controls={textId} className="shrink-0 rounded-md text-xs font-medium text-steel outline-none transition-colors hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            {open ? "Ukryj zasady" : "Zasady"}
          </button>
        ) : null}
      </div>
      <div role="radiogroup" aria-labelledby={nameId} className="flex flex-wrap gap-1.5">
        {row.options.map((option) => (
          <button key={option.points} type="button" role="radio" aria-checked={picked === option.points} aria-label={`${option.points} pkt`} onClick={() => onPick(option.points)} className="group rounded-full outline-none focus-visible:ring-2 focus-visible:ring-black/50">
            <PointsPill points={option.points} on={picked === option.points} />
          </button>
        ))}
      </div>
      <div id={textId} hidden={!open} className="whitespace-pre-line text-pretty text-sm leading-6 text-slate">
        {open ? render(wording) : null}
      </div>
    </div>
  );
}
