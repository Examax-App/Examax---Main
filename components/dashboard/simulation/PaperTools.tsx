"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Eraser, MousePointer2, PenLine, PenTool, SquareFunction } from "lucide-react";
import { sittingTaskAttachments, useDiscuss } from "@/components/dashboard/ai/ask";
import { AgentFace } from "@/components/dashboard/ai/faces";
import { FoilSeal, PAPER_INK, SecurityFrame } from "@/components/dashboard/simulation/PaperFinish";
import { paperSections } from "@/components/dashboard/simulation/shared";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { questionOf, type Question } from "@/lib/dashboard/bank";
import { bankIdsOf } from "@/lib/dashboard/bank/cke";
import { formatDateTime } from "@/lib/dashboard/engine";
import { levelLabel, paperSession, passMark, type Paper } from "@/lib/dashboard/papers";
import type { PaperMark, SimulationAttempt } from "@/lib/dashboard/types";
import { inkPath, touches, type InkPoint } from "@/components/dashboard/simulation/ink";
import { cn } from "@/lib/cn";
import { ofTasks, tasks } from "@/lib/dashboard/content";

/*
 * The sheet's working parts, around PaperView.tsx: the student's own
 * highlighter and pen on the pages, the CKE-style answer card, the
 * seal the paper arrives under, the formula sheet as its own document,
 * and — once marked — the Korepetytor's notes in the margin and the
 * Examax "Zaświadczenie". Everything printed on paper keeps literal
 * colours, so a sheet stays paper on the dark theme.
 */

/* ── The annotation tools ────────────────────────────────────────────────── */

/** The sitting's tools. CKE allows black ink only: a ballpoint (Długopis) and a fountain pen (Pióro), and the eraser. */
export type PaperTool = "cursor" | "pen" | "nib" | "eraser";

export const PAPER_TOOLS: Array<{ id: PaperTool; label: string; key: string; icon: typeof MousePointer2 }> = [
  { id: "cursor", label: "Kursor", key: "V", icon: MousePointer2 },
  { id: "pen", label: "Długopis", key: "P", icon: PenLine },
  { id: "nib", label: "Pióro", key: "F", icon: PenTool },
  { id: "eraser", label: "Gumka", key: "E", icon: Eraser },
];

/** The eraser's reach on the sheet, in its px, and its cursor: a small circle the same size. */
const ERASER_RADIUS = 8;
export const ERASER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 18 18'><circle cx='9' cy='9' r='7.5' fill='rgba(255,255,255,0.6)' stroke='#555555' stroke-width='1.2'/></svg>")}") 9 9, cell`;

/** The ink a sheet stroke is drawn in: the two pens as filled outlines in black; an old highlight as before. */
function MarkPath({ mark }: { mark: PaperMark }) {
  if (mark.tool === "highlight") {
    let d = "";
    for (let index = 0; index < mark.points.length; index += 2) d += `${index ? "L" : "M"}${mark.points[index].toFixed(1)} ${mark.points[index + 1].toFixed(1)}`;
    return <path d={d} fill="none" stroke="#fde047" strokeWidth={16} strokeOpacity={0.55} strokeLinecap="round" strokeLinejoin="round" className="mix-blend-multiply" />;
  }
  const points: InkPoint[] = [];
  for (let index = 0; index < mark.points.length; index += 2) points.push([mark.points[index], mark.points[index + 1], mark.p?.[index / 2]]);
  return <path d={inkPath(points, mark.tool)} fill="#111111" />;
}

/**
 * The student's ink over one sheet. With the cursor the layer lets every
 * click through to the sheet. Długopis and Pióro draw (a stylus with its
 * pressure and every coalesced sample; its eraser end or barrel button rubs
 * out while held). Gumka rubs out every stroke it touches along the drag.
 * Once a stylus has been seen, a finger never draws. Points are in the
 * sheet's own px, so the ink stays put at any zoom.
 */
export function AnnotationLayer({ marks, tool = "cursor", onAdd, onRemove }: { marks: PaperMark[]; tool?: PaperTool; onAdd?: (mark: PaperMark) => void; onRemove?: (index: number) => void }) {
  const layer = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState<PaperMark | null>(null);
  const gesture = useRef<{ kind: "draw" | "erase"; last: [number, number] } | null>(null);
  const penSeen = useRef(false);
  const drawing = !!onAdd && (tool === "pen" || tool === "nib");
  const erasing = !!onRemove && tool === "eraser";
  const at = (event: { clientX: number; clientY: number }): [number, number] => {
    const box = layer.current!.getBoundingClientRect();
    const scale = box.width / layer.current!.clientWidth || 1;
    return [(event.clientX - box.left) / scale, (event.clientY - box.top) / scale];
  };
  const rub = (from: [number, number], to: [number, number]) => {
    const hit = marks.map((mark, index) => (touches(mark.points, from, to, ERASER_RADIUS) ? index : -1)).filter((index) => index >= 0);
    // Last first, so each index still points at its own stroke.
    for (const index of hit.reverse()) onRemove?.(index);
  };

  return (
    <svg
      ref={layer}
      aria-hidden
      className={cn("absolute inset-0 z-10 size-full touch-none", !drawing && !erasing && "pointer-events-none")}
      style={{ cursor: erasing ? ERASER_CURSOR : drawing ? "crosshair" : undefined }}
      onPointerDown={(event) => {
        if (event.pointerType === "pen") penSeen.current = true;
        if (event.pointerType === "touch" && penSeen.current) return;
        const barrel = event.pointerType === "pen" && (event.button === 5 || (event.buttons & 32) === 32);
        if (event.button !== 0 && !barrel) return;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // A pointer the browser no longer tracks.
        }
        const point = at(event);
        if (erasing || (barrel && onRemove)) {
          gesture.current = { kind: "erase", last: point };
          rub(point, point);
          return;
        }
        gesture.current = { kind: "draw", last: point };
        setLive({ tool: tool as "pen" | "nib", points: point, ...(event.pointerType === "pen" ? { p: [Math.round(event.pressure * 100) / 100] } : {}) });
      }}
      onPointerMove={(event) => {
        if (event.pointerType === "pen") penSeen.current = true;
        const current = gesture.current;
        if (!current) return;
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
        const events = samples.length ? samples : [event.nativeEvent];
        if (current.kind === "erase") {
          for (const sample of events) {
            const point = at(sample);
            rub(current.last, point);
            current.last = point;
          }
          return;
        }
        setLive((mark) => {
          if (!mark) return mark;
          const points = [...mark.points];
          const pressures = mark.p ? [...mark.p] : undefined;
          for (const sample of events) {
            const [x, y] = at(sample);
            if (Math.hypot(x - points[points.length - 2], y - points[points.length - 1]) < 1.5) continue;
            points.push(x, y);
            pressures?.push(Math.round(sample.pressure * 100) / 100);
          }
          return { ...mark, points, ...(pressures ? { p: pressures } : {}) };
        });
      }}
      onPointerUp={() => {
        const current = gesture.current;
        gesture.current = null;
        if (current?.kind === "draw" && live) onAdd?.({ ...live, points: live.points.map((value) => Math.round(value * 10) / 10) });
        setLive(null);
      }}
      onPointerCancel={() => {
        gesture.current = null;
        setLive(null);
      }}
      onContextMenu={(event) => {
        if (penSeen.current) event.preventDefault();
      }}
    >
      {[...marks, ...(live ? [live] : [])].map((mark, index) => (
        <MarkPath key={index} mark={mark} />
      ))}
    </svg>
  );
}

/* ── Karta odpowiedzi ────────────────────────────────────────────────────── */

const LETTERS = ["A", "B", "C", "D"];

/**
 * The answer card CKE prints after the tasks: each closed task's A–D
 * bubbles, filled in blue as the student circles an answer on its page,
 * and each open task as written or empty. A row takes the student to its
 * task. Once marked, the key's bubble is ringed in the examiner's red.
 */
export function AnswerCard({ attempt, marking, onGoTask }: { attempt: SimulationAttempt; marking?: boolean; onGoTask?: (number: number) => void }) {
  const answered = attempt.questionIds.filter((questionId) => attempt.answers[questionId]).length;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-end justify-between border-b-2 border-[#111111] pb-2">
        <p className="text-[15px] font-bold uppercase tracking-wide">Karta odpowiedzi</p>
        <p className="text-[12px] tabular-nums text-[#555555]">
          {answered} / {ofTasks(attempt.questionIds.length)}
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-2 gap-x-8">
        {attempt.questionIds.map((questionId, index) => {
          const question = questionOf(attempt, questionId);
          if (!question) return null;
          const value = attempt.answers[questionId]?.value ?? "";
          const row = (
            <>
              <span className="w-9 shrink-0 text-[13px] font-bold tabular-nums">{index + 1}.</span>
              {question.kind === "choice" ? (
                <span className="flex gap-2">
                  {LETTERS.slice(0, question.choices?.length ?? 4).map((letter) => (
                    <span key={letter} className={cn("grid size-[22px] place-items-center rounded-full border text-[10px] font-semibold", value === letter ? "border-[#1d4ed8] bg-[#1d4ed8] text-[#ffffff]" : "border-[#111111]/70 text-[#555555]", marking && question.answer === letter && "ring-2 ring-[#dc2626] ring-offset-1")}>
                      {letter}
                    </span>
                  ))}
                </span>
              ) : (
                <span className={cn("text-[12px]", value.trim() ? "text-[#1d4ed8]" : "text-[#9a9a9a]")}>{value.trim() ? "zapisano" : "puste"}</span>
              )}
            </>
          );
          return (
            <li key={questionId} className="border-b border-[#d9d9d9]">
              {onGoTask ? (
                <button type="button" onClick={() => onGoTask(index + 1)} className="flex h-10 w-full items-center gap-3 rounded-sm px-1 text-left outline-none transition-colors hover:bg-[#f5f5f5] focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/40">
                  {row}
                </button>
              ) : (
                <div className="flex h-10 items-center gap-3 px-1">{row}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ── The seal the paper arrives under ────────────────────────────────────── */

/**
 * A translucent foil band across the cover's right edge, as a paper
 * arrives sealed: "NIE OTWIERAĆ PRZED ROZPOCZĘCIEM · EXAMAX" down its
 * length and a perforation along the middle. `broken` splits it along the
 * perforation, each half falling away to its side.
 */
export function SealStrip({ broken }: { broken: boolean }) {
  const text = "NIE OTWIERAĆ PRZED ROZPOCZĘCIEM · EXAMAX · ".repeat(6);
  const half = (side: "left" | "right") => (
    <div
      className={cn(
        "relative h-full w-7 overflow-hidden bg-[linear-gradient(180deg,rgb(229_231_235/0.92),rgb(255_255_255/0.7)_30%,rgb(209_213_219/0.9)_55%,rgb(255_255_255/0.75)_80%,rgb(229_231_235/0.92))] backdrop-blur-[2px] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-opacity",
        side === "left" ? "shadow-[inset_1px_0_0_rgb(255_255_255/0.9)]" : "shadow-[inset_-1px_0_0_rgb(0_0_0/0.08)]",
        broken && (side === "left" ? "-translate-x-6 -rotate-2 opacity-0 motion-reduce:translate-x-0 motion-reduce:rotate-0" : "translate-x-6 rotate-2 opacity-0 motion-reduce:translate-x-0 motion-reduce:rotate-0"),
      )}
    >
      <span className={cn("absolute top-0 whitespace-nowrap text-[9px] font-semibold tracking-[0.3em] text-[#6b7280] [writing-mode:vertical-rl]", side === "left" ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2")}>{text}</span>
    </div>
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 right-10 z-20 flex drop-shadow-[0_2px_6px_rgb(0_0_0/0.18)]">
      {half("left")}
      <span className={cn("w-px bg-[repeating-linear-gradient(180deg,#9ca3af_0_4px,transparent_4px_8px)] transition-opacity duration-150", broken && "opacity-0")} />
      {half("right")}
    </div>
  );
}

/* ── The annotation dock ─────────────────────────────────────────────────── */

/**
 * The PDF reader's tool pill, standing on the canvas's left edge (clear of
 * the page strip when it is out, and of the corner where the browser's own
 * badges sit): Kursor, Długopis, Pióro, Gumka — and the formula sheet,
 * named, where the paper has one.
 */
export function AnnotationDock({ tool, onTool, onFormulas, formulasOpen, glass, shifted = false }: { tool: PaperTool; onTool: (tool: PaperTool) => void; onFormulas?: () => void; formulasOpen?: boolean; glass: string; shifted?: boolean }) {
  const button = "grid size-9 place-items-center rounded-full text-graphite outline-none transition-colors hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-electric-blue/50 [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.06)]";
  const on = "bg-soft-blue text-electric-blue hover:bg-soft-blue [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/15 [html[data-dashboard-theme=dark]_&]:text-[#93c5fd]";
  return (
    <div role="toolbar" aria-orientation="vertical" aria-label="Narzędzia arkusza" className={cn("fixed left-4 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-0.5 max-sm:inset-x-0 max-sm:top-12 max-sm:translate-y-0 max-sm:flex-row max-sm:justify-center max-sm:rounded-none max-sm:border-x-0 max-sm:border-t-0 max-sm:bg-white max-sm:shadow-none max-sm:[html[data-dashboard-theme=dark]_&]:bg-[#171717] rounded-full bg-white/80 p-1 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.35)] transition-[left] duration-200 [html[data-dashboard-theme=dark]_&]:bg-[rgb(23_23_23/0.8)]", shifted && "lg:left-[176px]", glass)}>
      {PAPER_TOOLS.map((entry) => (
        <button key={entry.id} type="button" onClick={() => onTool(entry.id)} aria-pressed={tool === entry.id} aria-label={`${entry.label} (${entry.key})`} title={`${entry.label} · ${entry.key}`} className={cn(button, tool === entry.id && on)}>
          <entry.icon className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ))}
      {onFormulas ? (
        <>
          <span aria-hidden className="my-1 h-px w-5 bg-ash max-sm:mx-1 max-sm:my-0 max-sm:h-5 max-sm:w-px" />
          <button type="button" onClick={onFormulas} aria-pressed={formulasOpen} className={cn(button, "h-auto w-9 flex-col gap-0.5 rounded-[18px] py-1.5 text-[10px] font-medium max-sm:inline-flex max-sm:h-9 max-sm:w-auto max-sm:flex-row max-sm:items-center max-sm:gap-1.5 max-sm:rounded-full max-sm:px-3 max-sm:py-0 max-sm:text-xs", formulasOpen && on)}>
            <SquareFunction className="size-4" strokeWidth={1.75} aria-hidden />
            Wzory
          </button>
        </>
      ) : null}
    </div>
  );
}

/* ── The Korepetytor's notes on the marked paper ─────────────────────────── */

/**
 * A yellow sticky note beside a task lost points on: the Korepetytor's
 * face, the one thing to look at, and "Omów". On a plan without the
 * mistake analysis the note is folded shut, with the plan that opens it.
 */
export function TutorNote({ attempt, question, number, locked = false }: { attempt: SimulationAttempt; question: Question; number: number; locked?: boolean }) {
  const discuss = useDiscuss();
  const tilt = number % 2 ? "-rotate-[1.5deg]" : "rotate-[1deg]";
  if (locked) {
    return (
      <Link href="/dashboard/settings/upgrade" aria-label="Notatka Korepetytora — w planie Pro" className={cn("relative block h-16 w-52 shrink-0 bg-[#fef3a0] shadow-[0_6px_14px_-8px_rgb(0_0_0/0.4)] outline-none transition-transform [clip-path:polygon(0_0,100%_0,100%_68%,82%_100%,0_100%)] hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/40", tilt)}>
        <span aria-hidden className="absolute bottom-0 right-0 size-[18px] bg-[linear-gradient(135deg,#e9d86a_50%,transparent_50%)]" />
        <span className="flex h-full items-center gap-2 px-3 text-[12px] text-[#6b5d10]">
          <AgentFace size={18} still />
          Notatka Korepetytora
          <span className="ml-auto rounded-full border border-[#6b5d10]/30 px-1.5 text-[10px] font-semibold">Pro</span>
        </span>
      </Link>
    );
  }
  const advice = question.mistakes[0] ?? question.hints[0];
  return (
    <aside aria-label={`Notatka Korepetytora do zadania ${number}`} className={cn("w-56 shrink-0 bg-[#fef3a0] px-3 pb-2.5 pt-2 text-[#3f3a12] shadow-[0_6px_14px_-8px_rgb(0_0_0/0.45)]", tilt)}>
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#6b5d10]">
        <AgentFace size={16} still />
        Korepetytor AI
      </p>
      <p className="mt-1.5 text-pretty text-[12.5px] leading-[1.45]">{advice}</p>
      <button type="button" onClick={() => discuss(`Omów zadanie ${number} z mojej symulacji${bankIdsOf(question.id) ? "" : `: ${question.prompt}`}`, sittingTaskAttachments(attempt, question, number))} className="mt-1.5 inline-block rounded-sm text-[12px] font-semibold text-[#1d4ed8] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#1d4ed8]/40">
        Omów
      </button>
    </aside>
  );
}

/* ── Wynik symulacji ─────────────────────────────────────────────────────── */

const SUBJECT_TITLE = { math: "matematyki", polish: "języka polskiego", english: "języka angielskiego" } as const;

/**
 * The result as a certificate-like summary, before the marked sheets: the
 * cover's frame and seal, the student's name, the paper, the score large on
 * a band of the subject's colour, the pass mark, the points by chapter, and
 * who issued it. Honest about what it is: a simulation's estimated result,
 * issued by Examax — never "Zaświadczenie" (a formal document) and never
 * "zdane"; official results are CKE's. Like the answers and the ink, the
 * name lives in the browser's local store only.
 */
export function Certificate({ attempt, paper, student }: { attempt: SimulationAttempt; paper: Paper; student: string }) {
  const ink = PAPER_INK[paper.subject];
  const sections = paperSections(attempt);
  const given = sections.reduce((sum, section) => sum + section.earned, 0);
  const max = sections.reduce((sum, section) => sum + section.max, 0);
  const share = max ? Math.round((given / max) * 100) : 0;
  const toMark = attempt.questionIds.filter((questionId) => attempt.answers[questionId]?.pending).length;
  const mark = passMark(paper);
  const level = levelLabel(paper);
  const Mark = paper.exam === "e8" ? E8Icon : MaturaIcon;
  return (
    <section aria-label="Wynik symulacji" className="paper-light relative mx-auto flex min-h-[1123px] w-[794px] flex-col bg-[#ffffff] px-[96px] pb-[72px] pt-[96px] text-[#111111] shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_24px_-8px_rgb(0_0_0/0.18)]">
      <SecurityFrame ink={ink} microtext={`EXAMAX · WYNIK SYMULACJI · ${paperSession(paper).toUpperCase()} · `} />
      <div className="relative flex flex-1 flex-col">
        <p className="flex items-center justify-center gap-2.5 text-[13px] font-semibold uppercase tracking-[0.3em]" style={{ color: ink }}>
          <Mark className="size-8" />
          Podsumowanie
        </p>
        <h1 className="mt-6 text-center text-[30px] font-bold tracking-tight">Wynik symulacji</h1>
        <p className="mt-6 text-center text-[24px] font-semibold">
          <span className="mr-2 text-[13px] font-normal uppercase tracking-[0.2em] text-[#555555]">Dla:</span>
          {student}
        </p>
        <p className="mx-auto mt-3 max-w-md text-center text-[14px] leading-6 text-[#333333]">
          {paper.exam === "e8" ? "Egzamin ósmoklasisty" : "Egzamin maturalny"} z {SUBJECT_TITLE[paper.subject]}
          {level ? ` · ${level.toLowerCase()}` : ""} · {paperSession(paper).toLowerCase()}
        </p>

        <div className="relative mx-[-24px] mt-8 overflow-hidden rounded-xl py-6 text-center" style={{ backgroundImage: `linear-gradient(90deg, transparent, ${ink}14 18%, ${ink}1f 50%, ${ink}14 82%, transparent)` }}>
          <p className="text-[52px] font-bold leading-none tabular-nums tracking-tight" style={{ color: ink }}>
            {given} / {max} <span className="text-[24px] font-semibold">pkt</span>
          </p>
          {toMark ? (
            // Open answers still to be self-marked: no percentage or pass mark until they are (B6).
            <p className="mt-2 text-[13px] text-[#555555]">{tasks(toMark)} do oceny</p>
          ) : (
            <>
              <p className="mt-2 text-[20px] font-semibold tabular-nums">{share}%</p>
              <p className="mt-2 text-[13px] text-[#555555]">{mark !== null ? `Próg zdawalności ${mark}% · ${share >= mark ? "powyżej" : "poniżej"} progu` : "Ten egzamin nie ma progu zdawalności"}</p>
            </>
          )}
        </div>

        <table className="mt-8 w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-y-2 border-[#111111] text-left text-[11px] uppercase tracking-wide">
              <th className="py-2 font-semibold">Dział</th>
              <th className="w-40 py-2 font-semibold" />
              <th className="w-20 py-2 text-right font-semibold">Punkty</th>
            </tr>
          </thead>
          <tbody>
            {sections.map((section) => (
              <tr key={section.name} className="border-b border-[#d9d9d9]">
                <td className="py-2 pr-4">{section.name}</td>
                <td className="py-2">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-[#eeeeee]">
                    {section.percent ? <span className="block h-full rounded-full" style={{ width: `${section.percent}%`, backgroundColor: ink }} /> : null}
                  </span>
                </td>
                <td className="py-2 text-right tabular-nums">
                  {section.earned} / {section.max}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-auto flex items-end justify-between gap-6 pt-8">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
            <dt className="text-[#555555]">Data</dt>
            <dd>{formatDateTime(attempt.finishedAt ?? attempt.startedAt)}</dd>
            <dt className="text-[#555555]">Wystawił</dt>
            <dd className="font-semibold">Examax</dd>
          </dl>
          <FoilSeal />
        </div>
        <p className="mt-6 text-[11px] leading-4 text-[#777777]">
          Wynik orientacyjny według klucza CKE. To nie jest dokument urzędowy; oficjalne wyniki ogłasza CKE.
          <br />
          Examax nie jest powiązany z CKE.
        </p>
      </div>
    </section>
  );
}
