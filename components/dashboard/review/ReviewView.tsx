"use client";

import { labelOf } from "@/lib/dashboard/bank/cke";
import Link from "next/link";
import { useCallback, useRef, useState, useTransition } from "react";
import { ExternalLink } from "lucide-react";
import { AnswerInput, AnswerTray, ChoiceOption, QuestionBody } from "@/components/dashboard/practice/Question";
import { useDashboardDark } from "@/components/dashboard/DashboardShell";
import { Badge, Callout, Dialog, type BadgeTone } from "@/components/dashboard/kit";
import { Button, Card, PageContent, ToggleGroup } from "@/components/dashboard/ui";
import { renderWith, CkeMarkdown, type FigureSource } from "@/lib/cke/markdown";
import { approvePaperAction, approvePublishedTaskAction, approveTaskAction, publishPaperAction, publishTaskAction, requestChangesAction } from "@/lib/cke/review.actions";
import type { ReviewData, ReviewFigure, ReviewGroup, ReviewTask } from "@/lib/cke/review.server";
import type { Question } from "@/lib/dashboard/bank";
import { DIFFICULTY_LABEL } from "@/lib/dashboard/engine";
import { updateSettings } from "@/lib/dashboard/store";
import type { Difficulty } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * The CKE review tool (dev only, app/dashboard/review/page.dev.tsx): the
 * paper's tasks on the left, the chosen one on the right — its crop from the
 * PDF beside the task as a student will see it (the practice Question
 * component itself), then its key, CKE's criteria and solution, its topic and
 * its difficulty. The buttons are the user's: nothing changes on its own.
 */

type Status = ReviewTask["status"];

const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  draft: { label: "Szkic", tone: "neutral" },
  needs_changes: { label: "Do poprawy", tone: "amber" },
  reviewed: { label: "Sprawdzone", tone: "blue" },
  published: { label: "Opublikowane", tone: "green" },
};

/** A task published in dev at the user's request before they checked it: it says so until they do. */
const unreviewed = (task: Pick<ReviewTask, "status" | "reviewedBy">) => task.status === "published" && !task.reviewedBy;
/** A task pnpm cke:verify published after every automated check passed. */
const autoChecked = (task: Pick<ReviewTask, "status" | "reviewedBy">) => task.status === "published" && task.reviewedBy === "auto-check";
/** A task the user sent back, fixed and put back in their queue: a draft that still carries their note. */
const corrected = (task: Pick<ReviewTask, "status" | "reviewNote" | "reviewedBy">) => task.status === "draft" && !!task.reviewNote && !!task.reviewedBy;
// `short` fits the task list; the task's header line says it in full.
const statusOf = (task: Pick<ReviewTask, "status" | "reviewedBy" | "reviewNote">): { label: string; short?: string; tone: BadgeTone } =>
  unreviewed(task)
    ? { label: "Opublikowane, bez przeglądu", short: "Bez przeglądu", tone: "violet" }
    : autoChecked(task)
      ? { label: "Opublikowane, sprawdzone automatycznie", short: "Auto", tone: "green" }
      : corrected(task)
        ? { label: "Poprawione", tone: "blue" }
        : STATUS[task.status];

const TYPE: Record<ReviewTask["type"], string> = {
  closed_single: "Zamknięte",
  closed_multi: "Wielokrotny wybór",
  true_false: "Prawda / fałsz",
  match: "Dobieranie",
  numeric: "Liczbowe",
  open_short: "Krótka odpowiedź",
  open_long: "Otwarte",
};

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const LEVEL: Record<string, string> = { basic: "poziom podstawowy", extended: "poziom rozszerzony" };

/** A4 in PDF points: source regions are measured on it. */
const PAGE = { width: 595.32, height: 841.92 };
/** Points of page shown around a source region in the crop. */
const CROP_MARGIN = 3;
/** CSS pixels per point in the enlarged crop: CKE's 11 pt text at 18 px, the student view's text size, or larger. */
const READABLE = 18 / 11;

/** The page render a region sits on (its part of the arkusz, when the paper has more than one). */
const pageSrc = (slug: string, region: Region) => `/dashboard/review/page-image/${slug}/${region.page}${region.doc ? `?doc=${region.doc}` : ""}`;

/** "Porównaj": the figure's own region of the arkusz render at 50%, laid exactly over the drawing (same box, same aspect). */
function FigureOverlay({ slug, region }: { slug: string; region: Region }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden opacity-50">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local dev route, cropped by position */}
      <img src={pageSrc(slug, region)} alt="" className="absolute max-w-none" style={{ width: `${(PAGE.width / region.w) * 100}%`, left: `${(-region.x / region.w) * 100}%`, top: `${(-region.y / region.h) * 100}%` }} />
    </span>
  );
}

const figureSource = (figures: ReviewFigure[], compare?: { slug: string }): FigureSource => {
  const byId = new Map(figures.map((figure) => [figure.id, figure]));
  return {
    figures: Object.fromEntries(figures.map((figure) => [figure.position, figure])),
    url: (id) => `/dashboard/review/figure/${id}`,
    overlay: compare
      ? (figure) => {
          const region = byId.get(figure.id)?.region;
          return region ? <FigureOverlay slug={compare.slug} region={region} /> : null;
        }
      : undefined,
  };
};

const decimal = (value: number) => String(value).replace(".", ",");

/** The task as the practice Question component takes it. Hints, steps and AI help are not part of the pilot. */
function asQuestion(task: ReviewTask, data: ReviewData): Question {
  const answer = (task.solution?.answer ?? {}) as { choice?: string; choices?: string[]; values?: number[]; model?: string };
  const primary = task.topics.find((topic) => topic.primary) ?? task.topics[0];
  return {
    id: task.id,
    base: task.id,
    seed: 0,
    subject: "math",
    topicId: primary?.key ?? "",
    topicName: primary?.name ?? "",
    concept: primary?.name ?? "",
    difficulty: (task.difficulty as Difficulty | null) ?? "mixed",
    exams: [data.paper.exam.code as Question["exams"][number]],
    points: task.maxPoints,
    prompt: task.contentMd,
    kind: task.type === "closed_single" || task.type === "closed_multi" ? "choice" : task.type === "numeric" ? "numeric" : "open",
    choices: task.type === "closed_single" || task.type === "closed_multi" ? task.choices?.map((choice) => choice.md) : undefined,
    multi: task.type === "closed_multi" || undefined,
    answer: answer.choice ?? answer.choices?.join("") ?? answer.values?.map(decimal).join("; ") ?? answer.model ?? "",
    hints: ["", "", ""],
    solution: [],
    mistakes: [],
    ai: "",
  };
}

/** "Matura 2025 · maj · poziom podstawowy · zad. 7", linked to the PDF's page. */
function SourceChip({ task, data }: { task: ReviewTask; data: ReviewData }) {
  const { paper } = data;
  const month = paper.heldOn ? MONTHS[Number(paper.heldOn.slice(5, 7)) - 1] : null;
  const exam = paper.exam.code === "e8" ? "Egzamin ósmoklasisty" : "Matura";
  const parts = [`${exam} ${paper.year}`, month, paper.exam.level ? LEVEL[paper.exam.level] : null, `zad. ${task.number}`].filter(Boolean);
  return (
    <a
      href={`${(task.regions[0]?.doc && paper.arkuszUrls[task.regions[0].doc]) || paper.pdfUrl}#page=${task.sourcePage}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-ash bg-white px-2 text-xs text-slate outline-none transition-colors hover:border-smoke hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:bg-transparent"
    >
      <span className="truncate">{parts.join(" · ")}</span>
      <ExternalLink className="size-3 shrink-0 text-fog" strokeWidth={1.75} aria-hidden />
    </a>
  );
}

type Region = ReviewTask["regions"][number];

/** The region of the page render (4×, 288 dpi), cropped by CSS to the width it is given. */
function CropImage({ slug, region, alt }: { slug: string; region: Region; alt: string }) {
  return (
    <div className="relative w-full" style={{ aspectRatio: `${region.w} / ${region.h}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local dev route, cropped by position */}
      <img
        src={pageSrc(slug, region)}
        alt={alt}
        className="absolute max-w-none"
        style={{ width: `${(PAGE.width / region.w) * 100}%`, left: `${(-region.x / region.w) * 100}%`, top: `${(-region.y / region.h) * 100}%` }}
      />
    </div>
  );
}

/**
 * One crop of the arkusz. Beside the student view it fits the column, which
 * is too small to read (CKE sets 11 pt text across a 464 pt column, so this
 * needs about 760 px); a click opens it at READABLE scale in a dialog, and
 * closing returns focus to the crop.
 */
function CropZoom({ slug, region, title }: { slug: string; region: Region; title: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);
  const alt = `Strona ${region.page} arkusza CKE`;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${title}: powiększ fragment arkusza`}
        className="block w-full cursor-zoom-in overflow-hidden rounded-lg border border-ash bg-[#ffffff] outline-none transition-colors hover:border-smoke focus-visible:ring-2 focus-visible:ring-black/50"
      >
        <CropImage slug={slug} region={region} alt={alt} />
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={title}
        size="lg"
        footer={
          <Button variant="secondary" size="sm" autoFocus onClick={close}>
            Zamknij
          </Button>
        }
      >
        <div className="overflow-x-auto overscroll-contain">
          <div className="overflow-hidden rounded-lg border border-ash bg-[#ffffff]" style={{ minWidth: Math.ceil(region.w * READABLE) }}>
            <CropImage slug={slug} region={region} alt={alt} />
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** The task's region of the PDF page, cropped from the cached render: on white in both themes, never inverted. */
function PdfCrop({ slug, regions, title }: { slug: string; regions: ReviewTask["regions"]; title: string }) {
  return (
    <div className="flex flex-col gap-3">
      {regions.map((stored, index) => {
        // Shown with a little of the page around it, so nothing at the region's edge sits under the frame. The stored region stays exact.
        const region = { ...stored, x: stored.x - CROP_MARGIN, y: stored.y - CROP_MARGIN, w: stored.w + 2 * CROP_MARGIN, h: stored.h + 2 * CROP_MARGIN };
        return <CropZoom key={index} slug={slug} region={region} title={title} />;
      })}
    </div>
  );
}

/** P / F per statement, as the arkusz prints it: the practice's own option rows, one pair per statement. */
function TrueFalse({ task, source }: { task: ReviewTask; source: FigureSource }) {
  const [picked, setPicked] = useState<Record<string, "P" | "F">>({});
  return (
    <AnswerTray subject="math" plain>
      <div className="flex flex-col divide-y divide-ash rounded-xl border border-ash">
        {(task.choices ?? []).map((statement) => (
          <div key={statement.key} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1 text-sm text-charcoal">
              <CkeMarkdown text={statement.md} source={source} />
            </div>
            <div role="radiogroup" aria-label={`Stwierdzenie ${statement.key}`} className="grid w-64 shrink-0 grid-cols-2 gap-2">
              {(["P", "F"] as const).map((letter) => (
                <ChoiceOption key={letter} letter={letter} plain state={picked[statement.key] === letter ? "picked" : "idle"} onClick={() => setPicked((all) => ({ ...all, [statement.key]: letter }))}>
                  {letter === "P" ? "Prawda" : "Fałsz"}
                </ChoiceOption>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AnswerTray>
  );
}

/** A match task's printed form: its options once, then a row per gap with that gap's letters (CKE's table or boxes). */
type GapSpec = { label: string | null; options: string[] };
const gapsOf = (task: ReviewTask) => ((task.answerSpec as { gaps?: GapSpec[] } | null)?.gaps ?? []);

function Match({ task, source }: { task: ReviewTask; source: FigureSource }) {
  const [picked, setPicked] = useState<Record<number, string>>({});
  const gaps = gapsOf(task);
  return (
    <AnswerTray subject="math" plain>
      <div className="flex flex-col gap-3">
        <ol className="flex flex-col divide-y divide-ash rounded-xl border border-ash">
          {(task.choices ?? []).map((choice) => (
            <li key={choice.key} className="flex gap-3 px-3.5 py-2.5 text-sm text-charcoal">
              <span className="w-4 shrink-0 font-semibold tabular-nums">{choice.key}</span>
              <div className="min-w-0 flex-1">
                <CkeMarkdown text={choice.md} source={source} />
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-col divide-y divide-ash rounded-xl border border-ash">
          {gaps.map((gap, index) => (
            <div key={index} className="flex items-center gap-3 px-3.5 py-3">
              <span className="w-9 shrink-0 text-sm font-semibold tabular-nums text-charcoal">{labelOf(gap.label) ?? `${index + 1}.`}</span>
              <div role="radiogroup" aria-label={`Luka ${labelOf(gap.label) ?? index + 1}`} className="grid min-w-0 flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${gap.options.length}, minmax(0, 1fr))` }}>
                {gap.options.map((letter) => (
                  <ChoiceOption key={letter} letter={letter} plain state={picked[index] === letter ? "picked" : "idle"} onClick={() => setPicked((all) => ({ ...all, [index]: letter }))}>
                    {null}
                  </ChoiceOption>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AnswerTray>
  );
}

function StudentView({ task, group, data }: { task: ReviewTask; group: ReviewGroup | null; data: ReviewData }) {
  const [value, setValue] = useState("");
  const [comparing, setComparing] = useState(false);
  const dark = useDashboardDark();
  const compare = comparing ? { slug: data.paper.slug } : undefined;
  const source = figureSource(task.figures, compare);
  const question = asQuestion(task, data);
  const comparable = [...task.figures, ...(group?.figures ?? [])].some((figure) => figure.region);
  return (
    <Card className="flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SourceChip task={task} data={data} />
        <div className="flex flex-wrap items-center gap-2">
          {comparable ? (
            <Button variant={comparing ? "primary" : "secondary"} size="sm" aria-pressed={comparing} onClick={() => setComparing((current) => !current)}>
              Porównaj
            </Button>
          ) : null}
          <ToggleGroup
            label="Motyw widoku ucznia"
            value={dark ? "dark" : "light"}
            onChange={(theme) => updateSettings({ appearance: theme })}
            options={[
              { value: "light", label: "Jasny" },
              { value: "dark", label: "Ciemny" },
            ]}
          />
        </div>
      </div>
      {group ? (
        <div className="text-pretty text-base leading-relaxed text-charcoal">
          <CkeMarkdown text={group.introMd} source={figureSource(group.figures, compare)} />
        </div>
      ) : null}
      <QuestionBody question={question} renderText={renderWith(source)} />
      {task.type === "true_false" ? (
        <TrueFalse key={task.id} task={task} source={source} />
      ) : task.type === "match" ? (
        <Match key={task.id} task={task} source={source} />
      ) : (
        <AnswerInput key={task.id} question={question} value={value} onChange={setValue} practice renderText={renderWith(source)} />
      )}
    </Card>
  );
}

function Answer({ task, source }: { task: ReviewTask; source: FigureSource }) {
  const answer = (task.solution?.answer ?? {}) as { choice?: string; choices?: string[]; values?: number[]; statements?: boolean[]; gaps?: string[]; model?: string };
  if (answer.gaps) {
    const gaps = gapsOf(task);
    return <p className="text-sm font-semibold tabular-nums text-charcoal">{answer.gaps.map((letter, index) => `${labelOf(gaps[index]?.label) ?? `${index + 1}.`} ${letter}`).join(" · ")}</p>;
  }
  if (answer.choice ?? answer.choices) return <p className="text-sm font-semibold text-charcoal">{answer.choice ?? answer.choices!.join(", ")}</p>;
  if (answer.statements)
    return (
      <p className="text-sm text-charcoal">
        {answer.statements.map((truth, index) => `${index + 1}. ${truth ? "P" : "F"}`).join("   ")}
      </p>
    );
  if (answer.values) return <p className="text-sm font-semibold tabular-nums text-charcoal">{answer.values.map(decimal).join("; ")}</p>;
  if (answer.model) return <CkeMarkdown text={answer.model} source={source} className="text-sm text-charcoal" />;
  return <p className="text-sm text-steel">Brak klucza.</p>;
}

function KeyAndCriteria({ task }: { task: ReviewTask }) {
  const source = figureSource(task.figures);
  const primary = task.topics.find((topic) => topic.primary);
  return (
    <Card className="flex flex-col divide-y divide-ash">
      <div className="grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <p className="text-xs font-medium text-steel">Klucz</p>
          <div className="mt-1.5">
            <Answer task={task} source={source} />
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-steel">Temat</p>
          <p className="mt-1.5 text-sm text-charcoal">{primary?.name ?? "—"}</p>
          {task.topics.length > 1 ? <p className="mt-0.5 text-xs text-steel">także: {task.topics.filter((topic) => !topic.primary).map((topic) => topic.name).join(", ")}</p> : null}
        </div>
        <div>
          <p className="text-xs font-medium text-steel">Łatwość według CKE</p>
          <p className="mt-1.5 text-sm tabular-nums text-charcoal">
            {task.facility === null ? "—" : `${decimal(task.facility)} → ${task.difficulty ? DIFFICULTY_LABEL[task.difficulty as Difficulty].toLowerCase() : "—"}`}
          </p>
        </div>
      </div>
      <div className="p-5">
        <p className="text-sm font-semibold text-charcoal">Zasady oceniania</p>
        <ul className="mt-3 flex flex-col gap-3">
          {(task.solution?.criteria ?? []).map((criterion, index) => (
            <li key={index} className="flex gap-3 text-sm">
              <span className="w-16 shrink-0 font-medium tabular-nums text-charcoal">{criterion.points === null ? "" : `${criterion.points} pkt`}</span>
              <div className="min-w-0 flex-1 text-slate">
                {criterion.points === null ? <p className="mb-1 font-medium text-charcoal">{criterion.name}</p> : null}
                <CkeMarkdown text={criterion.description} source={source} className="gap-2" />
              </div>
            </li>
          ))}
        </ul>
      </div>
      {task.solution?.officialSolutionMd ? (
        <div className="p-5">
          <p className="text-sm font-semibold text-charcoal">Rozwiązanie CKE</p>
          <CkeMarkdown text={task.solution.officialSolutionMd} source={source} className="mt-3 text-sm text-slate" />
        </div>
      ) : null}
    </Card>
  );
}

function TaskActions({ task }: { task: ReviewTask }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const act = (action: () => Promise<{ error: string | null }>, after?: () => void) =>
    start(async () => {
      const result = await action();
      setError(result.error);
      if (!result.error) after?.();
    });
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {task.status === "draft" || task.status === "reviewed" || task.status === "published" ? (
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => setAsking(true)}>
            Do poprawy
          </Button>
        ) : null}
        {task.status === "draft" || task.status === "needs_changes" ? (
          <Button size="sm" disabled={pending} onClick={() => act(() => approveTaskAction(task.id))}>
            Zatwierdź
          </Button>
        ) : null}
        {task.status === "reviewed" ? (
          <Button size="sm" disabled={pending} onClick={() => act(() => publishTaskAction(task.id))}>
            Opublikuj
          </Button>
        ) : null}
        {unreviewed(task) ? (
          <Button size="sm" disabled={pending} onClick={() => act(() => approvePublishedTaskAction(task.id))}>
            Zatwierdź
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-alert-red">{error}</p> : null}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Zadanie ${task.number} do poprawy`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAsking(false)}>
              Anuluj
            </Button>
            <Button size="sm" disabled={pending || !note.trim()} onClick={() => act(() => requestChangesAction(task.id, note), () => (setAsking(false), setNote("")))}>
              Zapisz
            </Button>
          </>
        }
      >
        <label htmlFor="review-note" className="mb-2 block text-sm font-medium text-charcoal">
          Co poprawić?
        </label>
        <textarea id="review-note" rows={4} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} className="block w-full resize-y rounded-lg border border-ash bg-white px-3 py-2 text-sm text-charcoal outline-none focus:border-graphite [html[data-dashboard-theme=dark]_&]:bg-transparent" />
      </Dialog>
    </div>
  );
}

function PaperActions({ data }: { data: ReviewData }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { paper } = data;
  const act = (action: () => Promise<{ error: string | null }>) =>
    start(async () => {
      setError((await action()).error);
    });
  return (
    <>
      <Badge tone={STATUS[paper.status].tone}>Arkusz: {STATUS[paper.status].label.toLowerCase()}</Badge>
      {paper.status === "draft" || paper.status === "needs_changes" ? (
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => act(() => approvePaperAction(paper.id))}>
          Zatwierdź arkusz
        </Button>
      ) : null}
      {paper.status === "reviewed" ? (
        <Button size="sm" disabled={pending} onClick={() => act(() => publishPaperAction(paper.id))}>
          Opublikuj arkusz
        </Button>
      ) : null}
      {error ? <span className="text-xs text-alert-red">{error}</span> : null}
    </>
  );
}

type PaperLink = { slug: string; tasks: number; audit: number };

export function ReviewView({ data, papers, auditOnly, selectedId }: { data: ReviewData; papers: PaperLink[]; auditOnly: boolean; selectedId: string | null }) {
  const task = data.tasks.find((t) => t.id === selectedId) ?? null;
  const audited = data.tasks.filter((t) => t.auditReason !== null);
  const listed = auditOnly ? audited : data.tasks;
  const href = (query: { paper?: string; audit?: boolean; task?: string }) => {
    const params = new URLSearchParams({ paper: query.paper ?? data.paper.slug });
    if (query.audit ?? auditOnly) params.set("audit", "1");
    if (query.task) params.set("task", query.task);
    return `/dashboard/review?${params}`;
  };
  const row = (active: boolean) =>
    cn("flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", active ? "bg-paper-mist font-medium text-charcoal" : "text-slate hover:bg-black/[0.03]");
  const group = task?.groupId ? (data.groups.find((g) => g.id === task.groupId) ?? null) : null;
  // Checked = the user approved it or every automated check passed: a task published without review isn't counted until then.
  const done = data.tasks.filter((t) => (t.status === "reviewed" || t.status === "published") && !!t.reviewedBy).length;
  return (
    <PageContent title="Przegląd zadań CKE" wide controls={<PaperActions data={data} />}>
      <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Zadania arkusza" className="flex flex-col gap-4 lg:sticky lg:top-5 lg:self-start">
          {papers.length > 1 ? (
            <details className="group">
              <summary className="cursor-pointer list-none px-2 text-xs font-medium text-steel">Arkusz: {data.paper.slug}</summary>
              <ul className="mt-1 flex max-h-60 flex-col gap-0.5 overflow-y-auto">
                {papers.map((p) => (
                  <li key={p.slug}>
                    <Link href={href({ paper: p.slug })} className={row(p.slug === data.paper.slug)}>
                      <span className="min-w-0 truncate">{p.slug}</span>
                      {p.audit ? <Badge tone="amber">{p.audit}</Badge> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="flex flex-col gap-0.5">
            <Link href={href({ audit: false })} className={row(!auditOnly)} aria-current={!auditOnly ? "page" : undefined}>
              <span>Wszystkie</span>
              <span className="text-xs tabular-nums text-fog">{data.tasks.length}</span>
            </Link>
            <Link href={href({ audit: true })} className={row(auditOnly)} aria-current={auditOnly ? "page" : undefined}>
              <span>Audyt</span>
              <span className="text-xs tabular-nums text-fog">{audited.length}</span>
            </Link>
          </div>
          <p className="px-2 text-xs font-medium text-steel">
            Sprawdzone {done} z {data.tasks.length}
          </p>
          <ul className="flex max-h-[calc(100dvh-10rem)] flex-col gap-0.5 overflow-y-auto">
            {listed.length === 0 ? <li className="px-2 text-sm text-steel">Nic do audytu.</li> : null}
            {listed.map((t) => (
              <li key={t.id}>
                <Link href={href({ task: t.number })} scroll={false} aria-current={t.id === selectedId ? "page" : undefined} className={row(t.id === selectedId)}>
                  <span className="min-w-0 truncate">
                    Zad. {t.number} <span className="text-fog">· {TYPE[t.type]}</span>
                  </span>
                  <span title={statusOf(t).label} className="shrink-0">
                    <Badge tone={statusOf(t).tone}>{statusOf(t).short ?? statusOf(t).label}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {task ? (
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-charcoal">Zadanie {task.number}</h2>
                <p className="text-sm text-steel">
                  {TYPE[task.type]} · {task.maxPoints} pkt
                  {unreviewed(task) ? ` · ${statusOf(task).label}` : null}
                </p>
              </div>
              <TaskActions key={task.id} task={task} />
            </div>
            {task.auditReason ? (
              <Callout variant="warn" size={1}>
                Audyt: {task.auditReason}
              </Callout>
            ) : null}
            {task.status === "needs_changes" && task.reviewNote ? (
              <Callout variant="warn" size={1}>
                {task.reviewNote}
              </Callout>
            ) : corrected(task) ? (
              <Callout variant="info" size={1}>
                Poprawione według Twojej uwagi: „{task.reviewNote}”
              </Callout>
            ) : null}
            <div className="grid gap-5 xl:grid-cols-2">
              <Card className="flex flex-col gap-3 p-5">
                <p className="text-sm font-semibold text-charcoal">Arkusz CKE</p>
                {group ? <PdfCrop slug={data.paper.slug} regions={group.regions} title={`Zadanie ${group.label}`} /> : null}
                <PdfCrop slug={data.paper.slug} regions={task.regions} title={`Zadanie ${task.number}`} />
              </Card>
              <StudentView key={task.id} task={task} group={group} data={data} />
            </div>
            <KeyAndCriteria task={task} />
          </div>
        ) : (
          <p className="text-sm text-steel">Ten arkusz nie ma jeszcze zadań.</p>
        )}
      </div>
    </PageContent>
  );
}
