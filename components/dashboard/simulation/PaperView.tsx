"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { GROUP_OFFSET } from "@/lib/dashboard/bank/cke";
import { Bookmark, Check, X } from "lucide-react";
import { FunctionGraph } from "@/components/dashboard/practice/FunctionGraph";
import { CornerRibbon, FoilSeal, InkStamp, PAPER_INK, SecurityFrame } from "@/components/dashboard/simulation/PaperFinish";
import { AnnotationLayer, AnswerCard, Certificate, SealStrip, TutorNote, type PaperTool } from "@/components/dashboard/simulation/PaperTools";
import { Scratchpad, useScratch } from "@/components/dashboard/simulation/Scratchpad";
import { TaskReport } from "@/components/dashboard/practice/TaskReport";
import { E8Icon } from "@/components/ui/E8Icon";
import { MaturaIcon } from "@/components/ui/MaturaIcon";
import { getQuestion, questionOf, type Question } from "@/lib/dashboard/bank";
import { levelLabel, passMark, paperSession, sampleNumber, type Paper } from "@/lib/dashboard/papers";
import type { Answer, PaperMark, SimulationAttempt } from "@/lib/dashboard/types";
import { ListeningPlayer } from "@/components/dashboard/practice/Listening";
import { ckeRenderText } from "@/components/dashboard/practice/ckeText";
import { CkeSource } from "@/components/dashboard/practice/CkeSource";
import type { RenderText } from "@/components/dashboard/practice/Question";
import { ProtectedContent } from "@/components/dashboard/practice/Protected";
import { PROOF_VALUE, Workings, workPage, workingsOf } from "@/components/dashboard/practice/Workings";
import { MathField } from "@/components/dashboard/practice/MathField";
import { cn } from "@/lib/cn";
import { tasks } from "@/lib/dashboard/content";

/*
 * The paper as CKE prints it, scrolled like a PDF: A4 sheets on a grey
 * canvas. The cover (the paper's title, date and time, the points, the code
 * box, the boxes for the student's code and PESEL, "Instrukcja dla
 * zdającego"), then the task pages — "Zadanie 4. (0–1)" in bold, the task in
 * the paper's one sans face, closed options as "A. … B. …", the squared "Rozwiązanie"
 * field for an open maths task and ruled lines for the rest, the grey
 * "Wypełnia egzaminator" box beside each task — every page with "Strona X z
 * Y" and the paper's code at its foot; last, "BRUDNOPIS (nie podlega
 * ocenie)". The sheet is paper in either theme: its colours are literal.
 *
 * The same sheets serve the sitting (answers written onto them) and the
 * report (`marking`: the examiner's boxes filled, a tick or a cross in the
 * margin — every examiner's mark in red pen, the student's own in blue). The tasks are sample ones; only the layout is CKE's.
 *
 * The cover is Examax's own certificate-like finish (PaperFinish.tsx): the
 * security-print frame, the exam's ribbon, the foil seal and, when it has
 * one, a stamp; every other sheet carries a thin rule in the subject's ink.
 */

const EXM_SUBJECT = { math: "MAT", polish: "POL", english: "ANG" } as const;
const SUBJECT_CODE = { math: "MA", polish: "PO", english: "JA" } as const;
const SUBJECT_NAME = { math: "Matematyka", polish: "Język polski", english: "Język angielski" } as const;
const SUBJECT_TITLE = { math: "MATEMATYKI", polish: "JĘZYKA POLSKIEGO", english: "JĘZYKA ANGIELSKIEGO" } as const;
const LETTERS = ["A", "B", "C", "D"];

/**
 * The paper's code. An original CKE paper keeps CKE's own scheme
 * ("MMAP-P0-100-2505", "OMAP-100-2505"); a sample paper gets Examax's
 * ("EXM-MAT-PP-02"), so it can never pass for a real session.
 */
export function paperCode(paper: Paper) {
  if (paper.source === "sample") return `EXM-${EXM_SUBJECT[paper.subject]}-${paper.exam === "e8" ? "E8" : paper.level === "extended" ? "PR" : "PP"}-${String(sampleNumber(paper)).padStart(2, "0")}`;
  const year = paper.session.split(" ").pop()?.slice(2) ?? "25";
  if (paper.exam === "e8") return `O${SUBJECT_CODE[paper.subject]}P-100-${year}05`;
  return `M${SUBJECT_CODE[paper.subject]}${paper.level === "extended" ? "R" : "P"}-P0-100-${year}05`;
}

/** How much of a page a task takes, in thirds: a short closed task one, an open task or a graph more. */
function weight(question: Question, follower = false) {
  if (question.cke) return ckeWeight(question, follower);
  return (question.kind === "open" ? 2 : question.kind === "choice" ? 1 : 1.5) + (question.graph ? 1 : 0) + (question.data?.length ? 0.5 : 0);
}

/** A page's three units of height, in px of the sheet's text column (about 1000 px between its margins). */
const UNIT_PX = 330;

/**
 * A CKE task's height on the sheet, estimated from its own content: the header and examiner's box, the text by its
 * lines (about 80 characters to a line), each display formula, each figure at its drawn size, the options or parts,
 * and the space to answer. In page units, so a page holds only what fits.
 */
function ckeWeight(question: Question, follower = false) {
  // A group's shared material (its texts, figures and recording) is printed once, with the group's first task.
  const intro = groupIntro(question);
  const data = (question.data ?? []).filter((line) => !(follower && intro && line.trim() === intro));
  const text = [question.prompt, ...data].join("\n\n");
  const words = text.replace(/!\[[^\]]*\]\(asset:\d+\)/g, "").replace(/\$\$[\s\S]*?\$\$/g, "");
  const lines = words.split(/\n+/).reduce((sum, paragraph) => sum + Math.max(1, Math.ceil(paragraph.length / 80)), 0);
  const display = (text.match(/\$\$[\s\S]*?\$\$/g) ?? []).length;
  const figures = (question.cke?.figures ?? []).filter((figure) => !(follower && figure.position >= GROUP_OFFSET)).reduce((sum, figure) => sum + Math.min(520, (figure.height || 150) * Math.min(1, 640 / (figure.width || 640))) + 24, 0);
  const choices = question.choices ?? [];
  const options = question.parts ? question.parts.reduce((sum, part) => sum + 36 + (part.statement ? Math.ceil(part.statement.length / 70) * 24 : 0), 0) : choices.length ? (choices.every((choice) => choice.length <= 14) ? 36 : choices.length * 36) : 0;
  const answer = question.kind === "open" ? (question.subject === "math" ? 260 : 230) : question.kind === "choice" ? 0 : 40;
  const player = question.listening && !follower ? 72 : 0;
  return (120 + lines * 26 + display * 48 + figures + options + answer + player) / UNIT_PX;
}

/** A task group's shared text (CKE prints it once, above the group's tasks); empty when the task stands alone. */
function groupIntro(question: Question) {
  return question.cke?.sheet.introMd.trim() ?? "";
}
/** What ties a group's tasks together on the sheet: its shared text, or else its shared recording. */
function groupKey(question: Question) {
  return groupIntro(question) || question.listening?.audioUrl?.split("?")[0] || null;
}
/** For each task, whether it opens its group (the shared material goes above it) or follows it (its own stem only). */
export function groupRoles(questionIds: string[]) {
  const roles = new Map<string, "lead" | "follow">();
  let last: string | null = null;
  for (const questionId of questionIds) {
    const question = getQuestion(questionId);
    const key = question ? groupKey(question) : null;
    if (key) roles.set(questionId, key === last ? "follow" : "lead");
    last = key;
  }
  return roles;
}

export type PaperPage = { kind: "cover" } | { kind: "tasks"; tasks: Array<{ questionId: string; number: number }> } | { kind: "card" } | { kind: "scratch" };

/** The paper laid out on pages: the cover, tasks a few at a time as they fit, the answer card, the scratch page. */
export function paginate(questionIds: string[]): PaperPage[] {
  const pages: PaperPage[] = [{ kind: "cover" }];
  let page: Array<{ questionId: string; number: number }> = [];
  let used = 0;
  const roles = groupRoles(questionIds);
  questionIds.forEach((questionId, index) => {
    const question = getQuestion(questionId);
    const size = question ? weight(question, roles.get(questionId) === "follow") : 1;
    if (page.length && used + size > 3) {
      pages.push({ kind: "tasks", tasks: page });
      page = [];
      used = 0;
    }
    page.push({ questionId, number: index + 1 });
    used += size;
  });
  if (page.length) pages.push({ kind: "tasks", tasks: page });
  pages.push({ kind: "card" }, { kind: "scratch" });
  return pages;
}

/** Paper's ink and lines: literal, so a sheet stays paper on the dark theme. */
const INK = "text-[#111111]";
const GREY = "text-[#555555]";

/** Paper's grain: a fine noise, multiplied in at a breath of strength. */
const GRAIN = {
  backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`,
};

/**
 * One A4 sheet: white, a fine grain, a soft paper shadow with the
 * bottom-right corner lifted, the page's foot. The cover sits further in,
 * inside its frame (`decor`); the rest carry a running header (`running`)
 * over a rule in the subject's ink (`rule`). At least A4 high: a page whose tasks run longer grows with them, so
 * no text ever leaves the paper.
 */
function Sheet({ number, total, code, children, id, decor, rule, running }: { number: number; total: number; code: string; children: React.ReactNode; id: string; decor?: React.ReactNode; rule?: string; running?: string }) {
  return (
    <section id={id} data-page={number} aria-label={`Strona ${number} z ${total}`} className={cn("paper-light relative mx-auto flex w-[794px] min-h-[1123px] flex-col bg-[#ffffff] shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_24px_-8px_rgb(0_0_0/0.18),inset_0_0_0_1px_rgb(0_0_0/0.04)]", decor ? "px-[92px] pb-[58px] pt-[84px]" : "px-[72px] pb-12 pt-[72px]", INK)}>
      {/* The lifted corner: a shadow tucked under the bottom-right edge. */}
      <span aria-hidden className="absolute bottom-3 right-2 -z-10 h-12 w-2/5 rotate-[2.5deg] shadow-[0_14px_14px_rgb(0_0_0/0.2)]" />
      <span aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.035] mix-blend-multiply" style={GRAIN} />
      {decor}
      {running ? (
        <div aria-hidden className="absolute inset-x-[72px] top-6 flex items-baseline justify-between text-[10px] font-medium tracking-wide" style={{ color: rule ? `${rule}99` : undefined }}>
          <span>{running}</span>
          <span className="tabular-nums">{code}</span>
        </div>
      ) : null}
      {rule ? <span aria-hidden className="absolute inset-x-[72px] top-[42px] h-[2px]" style={{ backgroundColor: rule }} /> : null}
      {/* The text column: long words wrap, and a formula or table wider than the column scrolls inside its own box. */}
      <div className="relative min-w-0 flex-1 [overflow-wrap:anywhere] [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto">{children}</div>
      <span aria-hidden className={decor ? "h-3" : "h-8"} />
      <footer className={cn("relative grid grid-cols-3 items-end text-[11px]", GREY)}>
        <span className="tabular-nums">{code}</span>
        <span className="text-center tabular-nums">
          Strona {number} z {total}
        </span>
        <span />
      </footer>
    </section>
  );
}

/**
 * A row of empty boxes, as the cover's PESEL and the student's code — print
 * only. Never focusable, typeable or stored: a PESEL is personal data, and
 * most students are minors.
 */
function Boxes({ count, label }: { count: number; label: string }) {
  return (
    <div aria-hidden className="pointer-events-none select-none">
      <p className={cn("mb-1 text-[10px] font-semibold uppercase tracking-wide", GREY)}>{label}</p>
      <div className="flex">
        {Array.from({ length: count }, (_, index) => (
          <span key={index} className="-ml-px size-7 border border-[#111111] first:ml-0" />
        ))}
      </div>
    </div>
  );
}

/** The cover's stamp: "ODDANO · 14:32" as the paper is handed in, the examiner's score once it is marked. */
export type CoverStamp = { kind: "handed"; time: string } | { kind: "score"; given: number; max: number; /** Open answers still to be self-marked: no percentage or pass mark until 0 (B6). */ toMark?: number };

function stampLines(paper: Paper, stamp: CoverStamp) {
  if (stamp.kind === "handed") return [`Oddano · ${stamp.time}`];
  if (stamp.toMark) return [`${stamp.given} / ${stamp.max} pkt`, `${tasks(stamp.toMark)} do oceny`];
  const share = stamp.max ? Math.round((stamp.given / stamp.max) * 100) : 0;
  const mark = passMark(paper);
  return [`${stamp.given} / ${stamp.max} pkt · ${share}%`, ...(mark !== null ? [`${share >= mark ? "Powyżej" : "Poniżej"} progu ${mark}%`] : [])];
}

function Cover({ paper, code, points, stamp, startedAt }: { paper: Paper; code: string; points: number; stamp?: CoverStamp; startedAt: string }) {
  const sample = paper.source === "sample";
  const start = new Date(startedAt);
  const level = levelLabel(paper);
  const Mark = paper.exam === "e8" ? E8Icon : MaturaIcon;
  return (
    <div className="relative flex h-full flex-col">
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-3">
          <p className={cn("text-[10px] font-semibold uppercase tracking-wide", GREY)}>Wypełnia zdający</p>
          <Boxes count={3} label="Kod" />
          <Boxes count={11} label="PESEL" />
        </div>
        <div className="grid h-24 w-44 place-items-center border border-dashed border-[#9a9a9a] text-center text-[11px] leading-4">
          {stamp ? null : (
            <span className={GREY}>
              Miejsce
              <br />
              na naklejkę
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 text-center">
        {/* What the paper is, said on its face: Examax's simulation, not a CKE document. */}
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: PAPER_INK[paper.subject] }}>
          Symulacja Examax
        </p>
        <p className="mt-2 flex items-center justify-center gap-2.5 text-[13px] font-semibold uppercase tracking-[0.2em]">
          <Mark className="size-8" />
          {sample ? "Arkusz próbny" : "Arkusz egzaminacyjny"}
        </p>
        <h1 className="mt-6 text-[28px] font-bold uppercase leading-tight tracking-wide">
          {paper.exam === "e8" ? "Egzamin ósmoklasisty" : "Egzamin maturalny"}
          <br />z {SUBJECT_TITLE[paper.subject]}
        </h1>
        {level ? <p className="mt-3 text-[18px] font-bold uppercase tracking-wide">{level}</p> : null}
      </div>

      <dl className="mx-auto mt-7 grid w-full max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-y-2 border-[#111111] py-3 text-[14px]">
        <dt className="font-semibold uppercase">Data:</dt>
        <dd>{sample ? start.toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" }) : `${paper.session.toLowerCase()} r.`}</dd>
        <dt className="font-semibold uppercase">Godzina rozpoczęcia:</dt>
        <dd>{sample ? start.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" }) : "9:00"}</dd>
        <dt className="font-semibold uppercase">Czas pracy:</dt>
        <dd>{paper.minutes} minut</dd>
        <dt className="font-semibold uppercase">Liczba punktów do uzyskania:</dt>
        <dd>{points}</dd>
      </dl>

      <div className="mx-auto mt-5 border-2 border-[#111111] px-5 py-2 text-[18px] font-bold tracking-[0.15em]">{code}</div>

      <div className="mt-7">
        <p className="text-[14px] font-bold uppercase">Instrukcja dla zdającego</p>
        <ol className="mt-2.5 flex list-decimal flex-col gap-1 pl-5 text-[13px] leading-5">
          <li>Sprawdź, czy arkusz egzaminacyjny zawiera wszystkie strony. Ewentualny brak zgłoś przewodniczącemu zespołu nadzorującego.</li>
          <li>Rozwiązania i odpowiedzi zapisz w miejscu na to przeznaczonym przy każdym zadaniu.</li>
          <li>W zadaniach zamkniętych zaznacz jedną poprawną odpowiedź.</li>
          <li>W zadaniach otwartych przedstaw pełny tok rozumowania prowadzący do ostatecznego wyniku.</li>
          {paper.formulaSheet ? <li>Możesz korzystać z „Wybranych wzorów matematycznych”{paper.calculator ? ", cyrkla i linijki oraz kalkulatora prostego" : ""}.</li> : null}
          <li>Zapisy w brudnopisie nie będą oceniane.</li>
        </ol>
      </div>
      {/* The source, said plainly: Examax issues the paper; its layout follows CKE's rules; the tasks are samples. */}
      <div className="mt-auto flex items-end justify-between gap-6 pt-4">
        <p className={cn("text-[11px] leading-4", GREY)}>
          {paper.exam === "matura" ? "Formuła 2023 · zgodnie z wymaganiami CKE" : "Zgodnie z wymaganiami CKE"} · nie jest arkuszem CKE
          <br />
          {sample ? "Zadania przykładowe Examax" : `Zadania: arkusz CKE, ${paper.session.toLowerCase()}`} · Examax nie jest powiązany z CKE
        </p>
        <FoilSeal />
      </div>
      {/* The stamp lands on the label's place, as an examiner's would. */}
      {stamp ? (
        <div className="pointer-events-none absolute right-6 top-0 grid h-24 w-44 place-items-center">
          <InkStamp key={stamp.kind} lines={stampLines(paper, stamp)} press={stamp.kind === "handed"} />
        </div>
      ) : null}
    </div>
  );
}

/** The grey examiner's box beside a task: its number, the most it is worth, and — only once marked — the points given. */
function ExaminerBox({ number, max, given, ai = false }: { number: number; max: number; given?: number; ai?: boolean }) {
  return (
    <table className="ml-auto shrink-0 border-collapse text-center text-[10px] leading-tight">
      <tbody>
        <tr>
          <td rowSpan={2} className="w-16 whitespace-nowrap border border-[#9a9a9a] bg-[#e6e6e6] px-1 py-1 font-semibold">
            Wypełnia
            <br />
            egzaminator
          </td>
          <td className="border border-[#9a9a9a] bg-[#e6e6e6] px-2 py-1">Nr zadania</td>
          <td className="w-10 border border-[#9a9a9a] bg-[#e6e6e6] px-2 py-1 font-semibold">{number}.</td>
        </tr>
        <tr>
          <td className="border border-[#9a9a9a] bg-[#e6e6e6] px-2 py-1">Maks. liczba pkt / Uzyskana liczba pkt</td>
          <td className="border border-[#9a9a9a] bg-[#e6e6e6] px-1 py-1 font-semibold tabular-nums">
            {max} / {given === undefined ? <span className="inline-block w-3" /> : <span className="text-[#dc2626]">{given}</span>}
            {/* Points from the AI marking of an open answer: an estimate against the CKE criteria, and marked as such. */}
            {ai && given !== undefined ? (
              <sup title="Ocena orientacyjna AI według kryteriów CKE" className="ml-0.5 text-[7px] font-bold text-[#7c3aed]">
                AI
              </sup>
            ) : null}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** The squared paper CKE prints for a solution — 5 mm squares in a faint grey. */
const GRID = "bg-[length:19px_19px] [background-image:linear-gradient(to_right,#d9d9d9_1px,transparent_1px),linear-gradient(to_bottom,#d9d9d9_1px,transparent_1px)]";
/** Ruled lines for a written answer. */
const LINES = "bg-[length:100%_30px] [background-image:linear-gradient(to_bottom,transparent_29px,#bdbdbd_29px)]";

/**
 * A CKE task on the sheet: its Markdown, maths and figures (the practice's renderer). The sheet stays white in the dark
 * theme, so its figures keep their light palette here (these selectors outrank the figure frame's dark twin).
 */
const CKE_ON_PAPER =
  "[html[data-dashboard-theme=dark]_&_span]:[--fig-paper:#ffffff] [html[data-dashboard-theme=dark]_&_span]:[--fig-grid:#d4d4d4] [html[data-dashboard-theme=dark]_&_span]:[--fig-muted:#737373] [html[data-dashboard-theme=dark]_&_span]:[--fig-tint2:#e5e5e5] [html[data-dashboard-theme=dark]_&_span]:[--fig-accent:#2563eb] [html[data-dashboard-theme=dark]_&_span]:[--fig-tint:#dbeaff] [html[data-dashboard-theme=dark]_&_span]:[--fig-tint-soft:#eff6ff] [html[data-dashboard-theme=dark]_&_span]:[--fig-tint-mid:#bfdbfe] [html[data-dashboard-theme=dark]_&_span]:[--fig-tint-strong:#93c5fd] [&_.border-ash]:border-[#d4d4d4]";

/** A task as printed: the header, the text in the exam's serif, any data and graph, the answer place, the examiner's box. */
function Task({ question, number, answer, onAnswer, marking, flagged, onFlag, notes, marked, sessionId, tool, grouped = false }: { question: Question; number: number; answer?: Answer; onAnswer?: (value: string) => void; marking?: boolean; flagged?: boolean; onFlag?: () => void; notes?: "open" | "locked"; /** The marked exam the note's "Omów" is about. */ marked?: SimulationAttempt; /** The sitting the task's "Zgłoś" is sent from (one report per task per sitting). */ sessionId: string; tool?: PaperTool; /** In a group: the shared text and recording are the group's (GroupMaterial), printed once above its first task. */ grouped?: boolean }) {
  const value = answer?.value ?? "";
  const renderText = ckeRenderText(question);
  const intro = grouped ? groupIntro(question) : "";
  const data = (question.data ?? []).filter((line) => !(intro && line.trim() === intro));
  // An answer still to be self-marked gets no examiner's mark yet (B6).
  const verdict = marking && !answer?.pending ? (answer ? (answer.points >= question.points ? "right" : answer.points > 0 ? "part" : "wrong") : "wrong") : null;
  return (
    <ProtectedContent as="section" data-question={question.id} className="relative mb-10 last:mb-0">
      {/* The examiner's mark in the margin, once marked; while sitting, the student's own flag. */}
      {verdict ? (
        <span aria-label={verdict === "right" ? "Dobrze" : verdict === "part" ? "Częściowo" : "Źle"} className={cn("absolute -left-12 top-0 grid size-7 place-items-center", "text-[#dc2626]")}>
          {verdict === "right" ? <Check className="size-6" strokeWidth={2.5} /> : <X className="size-6" strokeWidth={2.5} />}
        </span>
      ) : onFlag ? (
        <button type="button" onClick={onFlag} aria-pressed={flagged} aria-label="Oznacz na później" title="Oznacz na później" className={cn("absolute -left-12 top-0 grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#111111]/40", flagged ? "text-[#c2410c]" : "text-[#c4c4c4] hover:text-[#555555]")}>
          {/* A bookmark, so it never reads as "Zgłoś" (its flag sits on the right); filled when marked. */}
          <Bookmark className="size-4" strokeWidth={2} fill={flagged ? "currentColor" : "none"} />
        </button>
      ) : null}

      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-[15px] font-bold">
          Zadanie {question.cke?.number ?? number}. <span className="font-normal">(0–{question.points})</span>
        </h3>
        <TaskReport question={question} sessionId={sessionId} className="shrink-0 text-xs print:hidden" />
      </div>
      {/* An original CKE task is always cited, under its header. */}
      <CkeSource question={question} className="mt-0.5" />
      <div className={cn("mt-2 text-[15px] leading-[1.6]", renderText && CKE_ON_PAPER)}>
        {renderText ? <div className="text-pretty">{renderText(question.prompt, { cite: true })}</div> : <p className="text-pretty">{question.prompt}</p>}
        {data.length ? (
          <div className={cn("mt-3 border-l-2 border-[#9a9a9a] pl-4", !renderText && "italic")}>
            {data.map((line, index) =>
              renderText ? (
                <div key={index} className={cn(index > 0 && "mt-1.5")}>
                  {renderText(line, { cite: true })}
                </div>
              ) : (
                <p key={index} className={cn(index > 0 && "mt-1.5")}>
                  {line}
                </p>
              ),
            )}
          </div>
        ) : null}
        {question.graph ? <FunctionGraph graph={question.graph} className="mt-4 [&_*]:!text-[#111111]" /> : null}
        {question.listening && !marking && !grouped ? <ListeningPlayer key={question.id} transcript={question.listening.transcript} lang={question.listening.lang} src={question.listening.audioUrl} /> : null}
      </div>

      <div className="mt-4">
        <AnswerPlace question={question} number={number} value={value} onAnswer={onAnswer} marking={marking} renderText={renderText} ownerId={sessionId} tool={tool} />
      </div>
      {/* Once marked, the Korepetytor's sticky note sits beside the examiner's box on a task that lost points. */}
      <div className="mt-3 flex items-end justify-between gap-6">
        {notes && marked && verdict && verdict !== "right" ? <TutorNote attempt={marked} question={question} number={number} locked={notes === "locked"} /> : <span />}
        <ExaminerBox number={number} max={question.points} given={marking && !answer?.pending ? (answer?.points ?? 0) : undefined} ai={question.kind === "open" && Boolean(question.criteria?.length) && Boolean(answer)} />
      </div>
    </ProtectedContent>
  );
}

/** A task group's shared material, as CKE prints it: once, above the group's first task: its texts and figures, and its recording. */
function GroupMaterial({ question, marking }: { question: Question; marking?: boolean }) {
  const renderText = ckeRenderText(question);
  const intro = groupIntro(question);
  return (
    <section aria-label="Materiał do zadań" className={cn("mb-6 text-[15px] leading-[1.6]", renderText && CKE_ON_PAPER)}>
      {intro ? (
        <div className="border-l-2 border-[#9a9a9a] pl-4">
          {renderText ? renderText(intro, { cite: true }) : <p>{intro}</p>}
          <CkeSource question={question} className="mt-2" />
        </div>
      ) : null}
      {question.listening && !marking ? <ListeningPlayer key={question.id} transcript={question.listening.transcript} lang={question.listening.lang} src={question.listening.audioUrl} /> : null}
    </section>
  );
}

/** Where the answer goes: the options to circle, a line for a number or a word, squared paper or ruled lines for an open task. */
function AnswerPlace({ question, number, value, onAnswer, marking, renderText, ownerId, tool }: { question: Question; number: number; value: string; onAnswer?: (value: string) => void; marking?: boolean; renderText?: RenderText; ownerId: string; tool?: PaperTool }) {
  const workings = workingsOf(question);
  if (workings) return <SheetWorkings question={question} number={number} kind={workings} value={value} onAnswer={onAnswer} marking={marking} ownerId={ownerId} tool={tool} />;
  // A CKE true/false or matching task: per statement or gap, its letters to circle ("P;F", "A;D").
  if (question.kind === "choice" && question.parts) {
    const picks = value.split(";");
    const keys = question.answer.split(";");
    const pick = (index: number, letter: string) => {
      const next = question.parts!.map((_, at) => picks[at] ?? "");
      next[index] = picks[index] === letter ? "" : letter;
      onAnswer?.(next.some(Boolean) ? next.join(";") : "");
    };
    return (
      <div className={cn("flex flex-col gap-3 text-[15px]", renderText && CKE_ON_PAPER)}>
        {question.parts.map((part, index) => (
          <div key={part.label + index} role="radiogroup" aria-label={`Zadanie ${number}: ${part.statement ? "stwierdzenie" : "luka"} ${part.label}`} className="flex flex-col gap-1.5">
            {part.statement ? (
              <div className="flex gap-2">
                <span className="shrink-0 font-bold tabular-nums">{part.label}</span>
                <span className="min-w-0 flex-1">{renderText ? renderText(part.statement) : part.statement}</span>
              </div>
            ) : (
              <span className="font-bold tabular-nums">{part.label}</span>
            )}
            <div className="flex flex-wrap gap-x-8 gap-y-1.5 pl-6">
              {part.options.map((option) => {
                const picked = picks[index] === option.letter;
                const key = marking && keys[index] === option.letter;
                return (
                  <button key={option.letter} type="button" role="radio" aria-checked={picked} disabled={!onAnswer} onClick={() => pick(index, option.letter)} className="group flex items-baseline gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 disabled:cursor-default">
                    <span className={cn("relative grid size-7 shrink-0 place-items-center font-bold", key && "underline decoration-[#dc2626] decoration-2 underline-offset-4")}>
                      {option.letter}
                      <span aria-hidden className={cn("absolute inset-[-2px] rounded-full border-2 border-[#1d4ed8] transition-[opacity,transform] duration-150", picked ? "scale-100 opacity-100" : "scale-75 opacity-0 group-hover:scale-90 group-hover:opacity-25")} />
                    </span>
                    {option.text ? <span>{renderText ? renderText(option.text) : option.text}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (question.kind === "choice") {
    const short = (question.choices ?? []).every((choice) => choice.length <= 14);
    return (
      <div role="radiogroup" aria-label={`Zadanie ${number}: odpowiedzi`} className={cn("grid gap-x-8 gap-y-2 text-[15px]", short ? "grid-cols-4" : "grid-cols-1")}>
        {question.choices?.map((choice, index) => {
          const letter = LETTERS[index];
          const picked = value === letter;
          const key = marking && letter === question.answer;
          return (
            <button
              key={letter}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={!onAnswer}
              onClick={() => onAnswer?.(picked ? "" : letter)}
              className="group flex items-baseline gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 disabled:cursor-default"
            >
              {/* The pick is circled, as a pen would ring it; the key's letter is underlined in the report. */}
              <span className={cn("relative grid size-7 shrink-0 place-items-center font-bold", key && "underline decoration-[#dc2626] decoration-2 underline-offset-4")}>
                {letter}.
                <span aria-hidden className={cn("absolute inset-[-2px] rounded-full border-2 border-[#1d4ed8] transition-[opacity,transform] duration-150", picked ? "scale-100 opacity-100" : "scale-75 opacity-0 group-hover:scale-90 group-hover:opacity-25")} />
              </span>
              <span>{renderText ? renderText(choice) : choice}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (question.kind === "open") {
    const math = question.subject === "math";
    return (
      <div>
        <p className="mb-1 text-[13px] font-bold">{math ? "Rozwiązanie" : "Odpowiedź"}</p>
        {math ? (
          <MathField
            sheet
            multiline
            rows={12}
            value={value}
            locked={!onAnswer}
            onChange={(next) => onAnswer?.(next)}
            aria-label={`Zadanie ${number}: rozwiązanie`}
            className={cn("block w-full resize-none border border-[#bdbdbd] bg-transparent px-2 text-[15px] text-[#1d4ed8] outline-none focus:border-[#555555]", GRID, "py-[2px] leading-[19px]")}
          />
        ) : (
          <textarea
            aria-label={`Zadanie ${number}: odpowiedź`}
            value={value}
            readOnly={!onAnswer}
            onChange={(event) => onAnswer?.(event.target.value)}
            rows={7}
            className={cn("block w-full resize-none border border-[#bdbdbd] bg-transparent px-2 text-[15px] text-[#1d4ed8] outline-none focus:border-[#555555]", LINES, "py-[3px] leading-[30px]")}
          />
        )}
      </div>
    );
  }
  return (
    <label className="flex items-baseline gap-2 text-[15px]">
      <span className="font-bold">Odpowiedź:</span>
      <input
        value={value}
        readOnly={!onAnswer}
        onChange={(event) => onAnswer?.(event.target.value)}
        inputMode={question.kind === "numeric" ? "decimal" : "text"}
        autoComplete="off"
        spellCheck={false}
        aria-label={`Zadanie ${number}: odpowiedź`}
        className="min-w-0 max-w-xs flex-1 border-0 border-b border-dotted border-[#555555] bg-transparent px-1 text-[#1d4ed8] outline-none focus:border-solid"
      />
      {question.unit ? <span>{question.unit}</span> : null}
    </label>
  );
}

/**
 * A maths open task's place as the arkusz prints it: the squared "Miejsce na obliczenia" (the shared drawing core,
 * on white paper) and, under it, "Odpowiedź: ……". A proof has the squares only; ink on them is its answer.
 */
function SheetWorkings({ question, number, kind, value, onAnswer, marking, ownerId, tool }: { question: Question; number: number; kind: "work" | "proof"; value: string; onAnswer?: (value: string) => void; marking?: boolean; ownerId: string; tool?: PaperTool }) {
  const scratch = useScratch(ownerId, workPage(question.id));
  const inked = scratch.strokes.length > 0;
  // A proof is answered by its ink: written once there is some, cleared when it is all rubbed out.
  useEffect(() => {
    if (kind !== "proof" || !onAnswer) return;
    if (inked && value !== PROOF_VALUE) onAnswer(PROOF_VALUE);
    if (!inked && value) onAnswer("");
  }, [kind, inked, value, onAnswer]);
  return (
    <div className="relative z-20">
      <Workings ownerId={ownerId} question={question} scratch={scratch} sheet locked={marking || !onAnswer} tool={tool === "eraser" ? "eraser" : "pen"} ink={tool === "nib" ? "nib" : "pen"} />
      {kind === "work" ? (
        <div className="mt-3 flex items-baseline gap-2 text-[15px]">
          <span aria-hidden className="font-bold">
            Odpowiedź:
          </span>
          <div className="min-w-0 flex-1">
            <MathField
              sheet
              value={value}
              locked={!onAnswer}
              onChange={(next) => onAnswer?.(next)}
              aria-label={`Zadanie ${number}: odpowiedź`}
              className="block w-full min-w-0 border-0 border-b border-dotted border-[#555555] bg-transparent px-1 text-[#111111] outline-none focus:border-solid"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** "BRUDNOPIS (nie podlega ocenie)" — the shared squared Brudnopis, one page for the whole paper. */
function ScratchPage({ ownerId, readOnly, tool }: { ownerId: string; readOnly?: boolean; tool?: PaperTool }) {
  const { strokes, write } = useScratch(ownerId, "brudnopis");
  return (
    <div className="flex h-full flex-col">
      <p className="text-center text-[15px] font-bold uppercase tracking-wide">
        Brudnopis <span className="font-normal normal-case">(nie podlega ocenie)</span>
      </p>
      <p className={cn("mt-1 text-center text-[12px]", GREY)}>Zapisy w brudnopisie nie będą oceniane.</p>
      <div className="mt-4 flex-1">
        <Scratchpad strokes={strokes} write={readOnly ? () => {} : write} tool={tool === "eraser" ? "eraser" : "pen"} ink={tool === "nib" ? "nib" : "pen"} height={856} print label="" className="rounded-none border-[#bdbdbd] [html[data-dashboard-theme=dark]_&]:bg-[#ffffff]" />
      </div>
    </div>
  );
}

/**
 * The whole paper as sheets. While sitting, answers go straight onto the
 * sheet (`onAnswer`); in the report the sheets are read-only and marked.
 * `onPage` reports the page in view, for the viewer's counter and the
 * task clock.
 */
export function PaperSheets({
  attempt,
  paper,
  zoom,
  marking = false,
  handedAt,
  onAnswer,
  onFlag,
  onPage,
  tool,
  onMark,
  onUnmark,
  sealed = false,
  breaking = false,
  stacking = false,
  onGoTask,
  notes,
  student,
}: {
  attempt: SimulationAttempt;
  paper: Paper;
  zoom: number;
  marking?: boolean;
  handedAt?: string;
  onAnswer?: (questionId: string, value: string) => void;
  onFlag?: (questionId: string) => void;
  onPage?: (page: number) => void;
  /** The annotation tool in hand, and where its strokes go. */
  tool?: PaperTool;
  onMark?: (page: number, mark: PaperMark) => void;
  onUnmark?: (page: number, index: number) => void;
  /** The paper still sealed: only its cover, under the seal strip; `breaking` splits the strip. */
  sealed?: boolean;
  breaking?: boolean;
  /** Handing in: the sheets slide up into one stack under the cover. */
  stacking?: boolean;
  onGoTask?: (number: number) => void;
  /** The Korepetytor's notes on the marked paper: open, or folded on a plan without them. */
  notes?: "open" | "locked";
  /** The student's name, for the Zaświadczenie that opens the marked paper. */
  student?: string;
}) {
  const pages = useMemo(() => paginate(attempt.questionIds), [attempt.questionIds]);
  const roles = useMemo(() => groupRoles(attempt.questionIds), [attempt.questionIds]);
  const code = paperCode(paper);
  // A sealed bank paper has no tasks yet (they come with the session at "Rozpocznij egzamin"): its cover takes the bank's points.
  const points = useMemo(() => (attempt.questionIds.length ? attempt.questionIds.reduce((sum, questionId) => sum + (getQuestion(questionId)?.points ?? 0), 0) : (paper.bank?.points ?? 0)), [attempt.questionIds, paper.bank]);
  const root = useRef<HTMLDivElement>(null);
  const ink = PAPER_INK[paper.subject];
  const year = paper.session.split(" ").pop();
  const sample = paper.source === "sample";
  const exam = sample ? "Arkusz próbny" : paper.exam === "e8" ? "Egzamin ósmoklasisty" : `Matura ${year}`;
  const given = marking ? attempt.questionIds.reduce((sum, questionId) => sum + (attempt.answers[questionId]?.points ?? 0), 0) : 0;
  const toMark = attempt.questionIds.filter((questionId) => attempt.answers[questionId]?.pending).length;
  const stamp: CoverStamp | undefined = marking ? { kind: "score", given, max: points, toMark } : handedAt ? { kind: "handed", time: handedAt } : undefined;
  const running = [sample ? paperSession(paper) : paper.exam === "e8" ? `Egzamin ósmoklasisty ${year}` : `Matura ${year}`, SUBJECT_NAME[paper.subject], levelLabel(paper)].filter(Boolean).join(" · ");
  const shown = sealed ? pages.slice(0, 1) : pages;

  // Handing in, each sheet slides up under the one before it, into a neat stack beneath the cover.
  useEffect(() => {
    const node = root.current;
    if (!node || !stacking || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sheets = [...node.querySelectorAll<HTMLElement>("[data-page]")];
    const top = sheets[0]?.offsetTop ?? 0;
    const animations = sheets.slice(1).map((sheet, index) => {
      sheet.style.zIndex = String(sheets.length - index - 1);
      const lift = top - sheet.offsetTop + Math.min(index + 1, 3) * 5;
      return sheet.animate([{ transform: "none" }, { transform: `translateY(${lift}px)`, opacity: index < 3 ? 1 : 0 }], { duration: 400, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" });
    });
    if (sheets[0]) sheets[0].style.zIndex = String(sheets.length + 1);
    return () => animations.forEach((animation) => animation.cancel());
  }, [stacking]);

  // The page most in view is "the" page: the counter's, and the one whose first task is being timed.
  useEffect(() => {
    const node = root.current;
    if (!node || !onPage) return;
    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) ratios.set(Number((entry.target as HTMLElement).dataset.page), entry.intersectionRatio);
        const best = [...ratios.entries()].sort((a, b) => b[1] - a[1])[0];
        if (best) onPage(best[0]);
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    node.querySelectorAll("[data-page]").forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [onPage, pages]);

  return (
    <div ref={root} className="flex flex-col items-center gap-6 max-sm:w-max max-sm:min-w-full" style={{ zoom }}>
      {marking && student ? <Certificate attempt={attempt} paper={paper} student={student} /> : null}
      {shown.map((page, index) => (
        <Sheet
          key={index}
          id={`page-${index + 1}`}
          number={index + 1}
          total={pages.length}
          code={code}
          rule={page.kind === "cover" ? undefined : ink}
          running={page.kind === "cover" ? undefined : running}
          decor={
            page.kind === "cover" ? (
              <>
                <SecurityFrame ink={ink} microtext={`EXAMAX · SYMULACJA EGZAMINU · ${exam.toUpperCase()} · `} />
                <CornerRibbon ink={ink} label={sample ? `${paper.exam === "e8" ? "E8" : "Matura"} · symulacja` : paper.exam === "e8" ? "Egzamin ósmoklasisty" : `Matura ${year}`} />
                {sealed ? <SealStrip broken={breaking} /> : null}
              </>
            ) : page.kind === "tasks" ? (
              <AnnotationLayer marks={attempt.marks?.[index + 1] ?? []} tool={tool} onAdd={onMark ? (mark) => onMark(index + 1, mark) : undefined} onRemove={onUnmark ? (at) => onUnmark(index + 1, at) : undefined} />
            ) : undefined
          }
        >
          {page.kind === "cover" ? (
            <Cover paper={paper} code={code} points={points} stamp={stamp} startedAt={attempt.startedAt} />
          ) : page.kind === "scratch" ? (
            <ScratchPage ownerId={attempt.id} readOnly={marking} tool={tool} />
          ) : page.kind === "card" ? (
            <AnswerCard attempt={attempt} marking={marking} onGoTask={onGoTask} />
          ) : (
            page.tasks.map(({ questionId, number }) => {
              const question = questionOf(attempt, questionId);
              const role = roles.get(questionId);
              return question ? (
                <Fragment key={questionId}>
                {role === "lead" ? <GroupMaterial question={question} marking={marking} /> : null}
                <Task
                  grouped={!!role}
                  question={question}
                  number={number}
                  answer={attempt.answers[questionId]}
                  marking={marking}
                  onAnswer={onAnswer ? (value) => onAnswer(questionId, value) : undefined}
                  flagged={attempt.flagged.includes(questionId)}
                  onFlag={onFlag ? () => onFlag(questionId) : undefined}
                  notes={marking ? notes : undefined}
                  marked={marking ? attempt : undefined}
                  sessionId={attempt.id}
                  tool={tool}
                />
                </Fragment>
              ) : null;
            })
          )}
        </Sheet>
      ))}
    </div>
  );
}

/** The viewer's zoom: fit to width by default, or a fixed share — what a PDF viewer offers. */
export function useZoom(container: React.RefObject<HTMLElement | null>, remember?: string) {
  // The student's zoom is kept for the browser session, per paper view.
  const [mode, setModeState] = useState<"fit" | number>(() => {
    if (!remember || typeof window === "undefined") return "fit";
    try {
      const saved = window.sessionStorage.getItem(`examax:zoom:${remember}`);
      return saved ? (saved === "fit" ? "fit" : Number(saved)) : "fit";
    } catch {
      return "fit";
    }
  });
  const setMode = (next: "fit" | number) => {
    setModeState(next);
    if (!remember) return;
    try {
      window.sessionStorage.setItem(`examax:zoom:${remember}`, String(next));
    } catch {
      // Storage blocked: the zoom holds for this visit.
    }
  };
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    // On a phone the sitting's sheet takes the whole width, its padding the only margin.
    const margin = remember === "sitting" && window.innerWidth < 640 ? 0 : 48;
    const observer = new ResizeObserver(([entry]) => setFit(Math.min(1, Math.max(0.4, (entry.contentRect.width - margin) / 794))));
    observer.observe(node);
    return () => observer.disconnect();
  }, [container, remember]);
  const zoom = mode === "fit" ? fit : mode;
  const step = (delta: number) => setMode(Math.min(2, Math.max(0.5, Math.round((zoom + delta) * 4) / 4)));
  return { zoom, fitting: mode === "fit", zoomIn: () => step(0.25), zoomOut: () => step(-0.25), toFit: () => setMode("fit") };
}

/** The tasks on a page, for the page counter's link back to a task. */
export function tasksOn(pages: PaperPage[], page: number) {
  const entry = pages[page - 1];
  return entry?.kind === "tasks" ? entry.tasks : [];
}
